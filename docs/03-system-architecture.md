# 3. System architecture

> **Revision 3** — stack is an all-TypeScript pnpm/Turborepo monorepo with **NestJS** on the backend, at the developer's direction. Testing is promoted from a section-8 concern to a build constraint (3.10). Revision 1 (Python/FastAPI) and Revision 2 (Hono) are preserved in git history.

## 3.1 The constraint that decides everything

One part-time developer, low-hundreds-of-USD monthly budget, and an output used as legal evidence. That combination has a specific consequence: **every piece of infrastructure you add is a thing that can wake you up at 3am and a thing you must still understand in 2029 when someone audits a dossier you generated in 2026.**

So the architecture is deliberately, almost aggressively boring:

- **One language.** TypeScript, everywhere, in one monorepo.
- **One database.** Postgres with PostGIS. It is also the queue, the cache, and the audit log.
- **One object store.** Cloudflare R2.
- **Two native dependencies.** GDAL and tippecanoe, invoked as CLI subprocesses. Nothing else compiled.
- **No Kubernetes, no Redis, no Elasticsearch, no message broker, no microservices.**

The brief mentions Kubernetes and RabbitMQ in your background. Both are the wrong tool here and their presence on a CV is not a reason to use them. Section 3.7 lists exactly when each earns its place.

## 3.2 Language and runtime

### The decision

**TypeScript on Node 24 LTS for the entire backend.** No Python. No Go in v0.

### Where the CPU actually goes

The stated reason for avoiding Python was CPU-bound performance. That reasoning does not apply to this workload, and it is worth being precise about why, because it changes what you should optimise.

| Work | Where it executes | Language |
|---|---|---|
| Geometry validation, repair, subdivision | Postgres (GEOS) | C++ |
| Spatial joins, intersection, area, Hausdorff | Postgres (GEOS/PROJ) | C++ |
| Shapefile / GPKG / KML parsing and reprojection | `ogr2ogr` (GDAL) | C++ |
| Windowed COG reads for satellite chips | `gdal_translate` via `/vsicurl/` | C++ |
| Vector tile generation | `tippecanoe` | C++ |
| Everything else | Application code | **TypeScript** |

Application code is orchestration: parse a request, open a transaction, call PostGIS, aggregate rows, enqueue a job. None of it is CPU-bound. Python would not have been slow here and Go would not have been fast here — the choice was always free on performance grounds.

**Where the runtime choice does bite:** Node is single-threaded for CPU-bound work, so the small amount that *does* land in application code — candidate scoring loops over hundreds of rows, JCS canonicalisation of a large manifest, PDF assembly — must run in worker processes and never on the request path. That is already the design in 3.3, and it is now a hard rule rather than a preference. If a single job ever pins the event loop for more than ~200 ms, it moves to `worker_threads`.

### What TypeScript actually buys here (these are the real reasons)

1. **`packages/geo` is shared verbatim between server, web, and the v1 mobile app.** The original brief identified a specific problem: on-device geometry validation must run before the field agent leaves the property, which means duplicating validation logic in JS with turf.js and keeping two implementations in agreement forever. With a TypeScript backend that duplication **does not exist** — the same module runs in Node, in the browser, and in React Native. This is a genuine architectural win and it is worth more than any performance difference.
2. **End-to-end types with zero codegen.** Revision 1 needed an OpenAPI → TypeScript generation step in CI to keep the frontend honest. With **ts-rest** contracts (3.2, "Framework") the frontend imports the same Zod-derived types the backend implements. One less build step, one less thing to drift.
3. **One toolchain.** One `pnpm install`, one lint config, one test runner, one CI pipeline, one mental model. For a solo developer this compounds daily.
4. **It is your strongest language.** Under a 10–12 week deadline, fluency is a first-order engineering concern.

### What it costs, honestly

| Cost | Mitigation |
|---|---|
| The geospatial library ecosystem in JS is far thinner than Python's (no rasterio, no geopandas, no shapely) | **Push everything into PostGIS and GDAL.** This is the correct architecture regardless of language — doing geometry in application code when the database does it better in C++ is a mistake in any stack. See the table above: the JS ecosystem gap only matters for work we weren't going to do in app code anyway. |
| No `rio-tiler` equivalent for satellite chips | `gdal_translate` with `/vsicurl/` does windowed COG reads from a URL natively. Pure-JS fallback: `geotiff.js` supports HTTP range requests. Both verified viable; v0 barely needs this. See deferred register D-07. |
| No scientific/statistical ecosystem for v2 change detection | v2 is where a separate service becomes justified. Trigger documented in 3.7. |
| Node single-threading | Worker processes; `worker_threads` if ever needed. |

### Why not Go

Go is a genuinely good fit for concurrent batch work and would produce smaller, cheaper containers. It is still the wrong choice for v0:

- **It is not on your resume.** Learning a language while shipping a compliance product against a fixed regulatory deadline is a risk with no compensating benefit, given the CPU analysis above.
- **It breaks the shared-`geo`-package win**, which is the single strongest argument for the TypeScript stack. You would be back to two implementations of on-device validation.
- **The geospatial ecosystem is thinner still** than JS — you would be shelling out to GDAL anyway, plus writing cgo bindings or accepting subprocess overhead.

**Trigger for adding Go** (documented, not vague): if v2 custom Sentinel-2 change detection lands and profiling shows a genuine CPU-bound hotspot in application code, that becomes a single-purpose Go worker consuming from the same Postgres queue, with no shared state beyond the database. One clean seam, added when evidence demands it. Register entry D-14.

### Framework: NestJS, with ts-rest for the contract

**`apps/api` and `apps/worker` are NestJS applications**, running on Fastify rather than Express (`@nestjs/platform-fastify` — measurably faster, and the tile endpoint is the one hot path where it matters).

Nest earns its place here for reasons beyond familiarity, and it is worth stating them because a solo developer is normally told to avoid it:

1. **Its module system enforces the domain boundaries this design depends on.** Revision 2 needed `eslint-plugin-boundaries` to stop `match` from reaching into `risk`'s internals. Nest's `@Module({ providers, exports })` makes the public surface of a module a *declaration* rather than a convention — an unexported provider is not injectable elsewhere, full stop. That is a stronger guarantee than a lint rule.
2. **DI makes the testing discipline in 3.10 cheap.** Swapping a real `SicarClient` for a fixture-backed one, or a real clock for a fixed one, is a one-line override in `Test.createTestingModule`. Given "tests all the time", this compounds every single day.
3. **Transaction and request context propagation** — RLS requires every query to run with the session's `org_id` GUC set. A request-scoped provider that holds the tenant context and hands out a scoped transaction is exactly the shape Nest is good at, and it removes an entire class of "forgot to scope the query" bug.
4. **You have shipped it.** Under a fixed deadline that is a first-order engineering concern.

The cost is boilerplate — modules, providers, decorators — and a slower cold start. Both are acceptable for an always-on backend.

**The contract layer: `ts-rest`.** Nest does not give the RPC-style type inference that made Hono attractive, so we recover it explicitly rather than losing it:

```ts
// packages/contracts/src/plots.ts — the single source of truth for the API surface
export const plotsContract = c.router({
  uploadGeometry: {
    method: 'POST',
    path: '/plots/:plotId/geometry',
    pathParams: z.object({ plotId: z.string().uuid() }),
    body: UploadGeometrySchema,
    responses: { 202: JobAcceptedSchema, 422: GeometryRejectedSchema },
  },
});
```

- `apps/api` implements it with `@ts-rest/nest` — the controller is type-checked *against* the contract, so a handler returning the wrong shape fails compilation.
- `apps/web` consumes it with `@ts-rest/core` — fully typed, **no codegen step, no OpenAPI round-trip.**
- `@ts-rest/open-api` still emits an OpenAPI document for the EU-buyer-facing endpoints, because external integrators will want one.

This keeps the type-safety win from Revision 2 while getting Nest's structure. Rejected: `@nestjs/swagger` + `orval`/`openapi-fetch` codegen — works, but reintroduces a generation step that drifts.

Validation is **Zod** at every boundary — HTTP bodies (via ts-rest), job payloads, parsed external files, and environment variables. Types are always *inferred* from schemas, never declared alongside them.

### Domain modules are Nest modules, not services

`IngestModule`, `GeometryModule`, `MatchModule`, `RiskModule`, `CustodyModule`, `DossierModule`, `SourcesModule` live in `packages/core` and are imported by both `apps/api` and `apps/worker`. They run in the same process as their host.

```ts
// packages/core/src/risk/risk.module.ts
@Module({
  imports: [DbModule, SourcesModule],
  providers: [RiskService, OverlayRepository, VerdictRuleEngine],
  exports: [RiskService],          // ← the ONLY thing other modules can inject
})
export class RiskModule {}

// packages/core/src/risk/risk.service.ts — the public surface
@Injectable()
export class RiskService {
  evaluateGeometry(tx: Tx, geometryId: GeometryId, run: AnalysisRunContext): Promise<AnalysisResult>;
  evaluatePortfolio(tx: Tx, orgId: OrgId, run: AnalysisRunContext): Promise<AnalysisRunSummary>;
}
```

`OverlayRepository` and `VerdictRuleEngine` are not exported, therefore not injectable from `MatchModule`, therefore the boundary holds without anyone remembering it. `eslint-plugin-boundaries` still runs, but now only to police *package*-level imports (`apps/web` must never reach `packages/db`).

The only service-extraction candidate is `RiskModule`, and only at v2 (3.7). Because it is already a Nest module with a single injectable surface, extraction is mechanical rather than a rewrite — which is the entire point of drawing the boundary now.

## 3.3 Synchronous vs asynchronous

The rule: **anything touching an external system, or any geometry operation over more than a handful of features, is asynchronous.** Users get a job with progress, not a spinner that dies at the gateway timeout.

| Operation | Path | Budget | Rationale |
|---|---|---|---|
| Login, CRUD on producers/properties/plots/deliveries/lots | Sync | p95 < 200 ms | Ordinary OLTP |
| Map tile request (`ST_AsMVT` over tenant geometry) | Sync | p95 < 300 ms | Cached; bounded by viewport |
| Single geometry validate + repair on upload | Sync | p95 < 2 s | User is watching; needs immediate feedback |
| **Bulk file ingest** (shapefile with N features) | **Async** | minutes | Unbounded N |
| **CAR candidate matching** for a plot | **Async** | seconds–minutes | Fan-out over reference data |
| **Risk overlay** for a plot or portfolio | **Async** | minutes | Heavy spatial joins |
| **Satellite chip generation** | **Async** | seconds–minutes | Network-bound on external COGs |
| **Dossier render** | **Async** | 10–60 s | Memory-heavy |
| **Reference dataset ingest** (PRODES, MapBiomas, CAR) | **Async, scheduled** | hours | Multi-GB downloads |

### Job queue: Postgres, via `graphile-worker`

`graphile-worker` is a Postgres-backed job queue using `LISTEN`/`NOTIFY` and `SELECT … FOR UPDATE SKIP LOCKED`. [VERIFY current major version, its Node 24 support, and that `addJob` inside a caller-supplied transaction is still first-class — check the changelog, not the README.]

Why: **jobs are enqueued in the same transaction as the data they act on.** Enqueue-after-commit races — where a worker picks up a job before the row it references is visible — cannot happen. In a system where a dropped job means a shipment silently has no dossier, that property is worth more than throughput.

Rejected: **pg-boss** (equally good; graphile-worker's transactional enqueue ergonomics are slightly cleaner — revisit freely, this is a low-stakes call). **BullMQ + Redis** (a second datastore, a second failure mode, and the enqueue/commit race becomes yours to solve; justified above ~10k jobs/min, and you will be at single-digit jobs/min). **SQS** (vendor coupling, no transactional enqueue, debugging a stuck job needs a console rather than a SQL query). **RabbitMQ** (a broker for inter-service messaging; there are no services here).

| Queue | Concurrency | Timeout | Retries | Notes |
|---|---|---|---|---|
| `interactive` | 4 | 60 s | 3, exp backoff | User is waiting: single-geometry ops, chips |
| `batch` | 2 | 30 min | 2 | Ingest, matching, risk overlay |
| `render` | 1 | 5 min | 2 | Memory-bound, never parallel |
| `sources` | 1 | 6 h | 1 + manual | Reference ingest; alerts on failure, no silent retry |

Separate queues so a six-hour MapBiomas download cannot starve a user waiting two seconds for a polygon to validate.

**The worker is a NestJS standalone application**, not a bare script — `NestFactory.createApplicationContext(WorkerModule)` boots the same DI container as the API without an HTTP listener. Job handlers resolve services from it:

```ts
// apps/worker/src/tasks/evaluate-portfolio.task.ts
export const evaluatePortfolio = defineTask(EvaluatePortfolioPayload, async (payload, ctx) => {
  const risk = ctx.app.get(RiskService);            // same provider the API uses
  return ctx.withTenant(payload.orgId, (tx) =>      // sets the RLS GUC on the transaction
    risk.evaluatePortfolio(tx, payload.orgId, payload.run),
  );
});
```

Two properties fall out of this that are worth naming. First, **a job handler and an HTTP handler cannot diverge**, because they call the same service — there is no second implementation of a business rule living in a worker script. Second, **jobs are tenant-scoped by construction**: `withTenant` is the only way to obtain a transaction, and it always sets the RLS GUC, so a job cannot accidentally read across tenants. `defineTask` wraps the payload in its Zod schema, so a malformed or stale job payload fails loudly at the boundary rather than deep inside domain code.

## 3.4 Storage

### Relational — PostgreSQL 16 + PostGIS 3.4

One instance, three logical concerns in separate schemas:

| Schema | Contents | Backup criticality | Growth driver |
|---|---|---|---|
| `app` | Tenant data — producers, plots, geometries, lots, dossiers, audit | **Irreplaceable.** PITR required. | Number of customers |
| `ref` | CAR records, risk features, dataset versions | Rebuildable from source, slowly and painfully | Geographic coverage |
| `jobs` | graphile-worker tables | Disposable | Throughput |

`ref` will be **an order of magnitude larger than `app`** and grows with geography rather than revenue. That asymmetry drives 3.6.

**Schema ownership: `packages/db`, via Drizzle + drizzle-kit.** One migration history, one place where a table is defined.

PostGIS types are not fully covered by Drizzle. Define them once as custom types and never think about it again:

```ts
// packages/db/src/types/postgis.ts
export const multiPolygon4326 = customType<{ data: string; driverData: string }>({
  dataType: () => 'geometry(MultiPolygon, 4326)',
  toDriver: (v) => v,        // WKT/EWKB in, transformed by ST_GeomFromText at call site
  fromDriver: (v) => v,
});
```

Spatial queries are written as raw SQL through Drizzle's `sql` template — which is what you would do in any language, because no ORM expresses `ST_Subdivide` usefully. Drizzle earns its place for migrations, typed CRUD, and transaction handling, not for spatial work.

Critical Postgres settings for spatial batch work — set these explicitly, the defaults are wrong for this workload:

```
shared_buffers            = 25% of RAM
work_mem                  = 64MB      -- spatial joins spill to disk fast; watch per-connection multiplication
maintenance_work_mem      = 512MB     -- GiST index builds on millions of polygons
max_parallel_workers_per_gather = 2
random_page_cost          = 1.1       -- SSD
default_statistics_target = 200       -- spatial selectivity estimates are poor by default
```

[VERIFY: whether your managed host allows setting these. Some do not expose `work_mem`. If it cannot be set, that is a reason to choose a different host, not to accept the default.]

**Rejected: storing rasters.** No raster is stored anywhere in v0 — Sentinel-2 chips are read windowed from remote COGs and the resulting PNG goes to R2. Postgres never sees a raster. This removes the largest potential storage cost in the system.

### Object storage — Cloudflare R2

| Prefix | Contents | Lifecycle |
|---|---|---|
| `evidence/<sha[0:2]>/<sha256>` | Source files, chips, PDFs, screenshots | Retain ≥ 5 years + 1 (§9) |
| `tiles/<source_key>/<version>.pmtiles` | Static reference layers for map display | Superseded versions retained 12 months |
| `archive/<source_key>/<version>/…` | Raw downloaded dataset artefacts | Retain with the dossiers that cite them |

**R2 over S3 for one reason: zero egress fees.** This system serves map tiles, satellite chips, and PDFs — all egress-heavy, all served repeatedly to EU buyers over share links. On S3, egress is the line item that grows fastest and least predictably. [VERIFY current R2 pricing: storage per GB-month, Class A/B operations, and that egress is still free.]

R2 is S3-API-compatible; `@aws-sdk/client-s3` works unchanged, so switching later is a config change.

### Map tiles — a deliberate split

| Layer type | Volume | Mutability | Delivery |
|---|---|---|---|
| Tenant geometry (plots, properties, matches) | Small, thousands of features | Changes constantly | **`ST_AsMVT` from PostGIS**, served by Nest/Fastify, `Cache-Control: private, max-age=60` |
| Reference layers (PRODES, MapBiomas, CAR, TIs, UCs) | Enormous, millions of features | Changes monthly–annually | **PMTiles on R2**, generated once per dataset version with `tippecanoe`, served as static range requests |

This is the highest-leverage infrastructure decision in the document. A PMTiles archive is one file served by a CDN over HTTP range requests, requiring **zero running tile-server infrastructure**. Rendering millions of PRODES polygons through a live tile server would be the largest compute cost in the system and the most likely thing to fall over during a customer demo.

Client: **MapLibre GL JS** with the `pmtiles` protocol. Rejected: Mapbox GL JS (licensing); Leaflet (your Flora project used React Leaflet, but raster-tile Leaflet cannot render millions of vector features interactively — a genuine upgrade, not a preference).

**Component library: `shadcn/ui`.** Added into `apps/web` via its own CLI (never hand-authored — components are copied into the repo by the tool, not installed as an opaque dependency), which also means the exact commands and available components should be pulled from shadcn's own current docs at scaffold time rather than assumed from memory (CLAUDE.md §2.0).

Satellite basemap: [VERIFY licence terms before choosing. Esri World Imagery has attribution and usage restrictions that may not permit this use; Mapbox and MapTiler satellite are paid per tile load and **offline caching is usually prohibited by their terms**. That makes "the field app caches basemaps" potentially contractually impossible with the obvious providers — a v1 blocker to resolve during v0. Register entry D-05.]

### PDF rendering — `@react-pdf/renderer`, not headless Chromium

Revision 1 planned Chromium (or WeasyPrint). In TypeScript there is a better option, and it is better on the merits rather than merely more convenient:

- **No browser.** Memory footprint drops from ~500 MB per render to tens of MB, which was ranked #4 in "what breaks first at 10×".
- **Deterministic output.** The dossier's PDF is hashed and forms part of an evidence chain. A headless browser's output can shift with a Chromium version bump, silently breaking hash verification for previously issued dossiers. React-PDF's output is a function of its inputs.
- **It forces static maps.** Maps must be pre-rendered PNGs embedded as images — which was the recommended mitigation anyway, now enforced by the tool.
- **You write it in React.**

[VERIFY: `@react-pdf/renderer` version stability, font embedding for Portuguese diacritics, and whether output is byte-identical across runs for identical input — test this explicitly, because the hashing guarantee depends on it. If it is not deterministic, hash the **manifest** rather than the PDF and treat the PDF as a rendering of the manifest. Register entry D-08.]

### Caching

There is no cache tier. Postgres plus HTTP caching headers plus CDN is sufficient at this scale, and a cache is a second source of truth that can silently serve a stale compliance verdict. If profiling shows a real hotspot, the first move is a materialised view in Postgres, not Redis.

## 3.5 Deployment topology

```mermaid
flowchart LR
    U["Users<br/>(BR + EU)"] --> CF["Cloudflare"]
    CF --> V["Vercel<br/>apps/web (Next.js)"]
    CF --> R2["R2 bucket"]
    V --> API["Railway: apps/api<br/>NestJS + Fastify, always-on"]
    API --> PGH[("Railway: Postgres 16<br/>+ PostGIS")]
    W["Railway: apps/worker<br/>NestJS standalone + graphile-worker + GDAL"] --> PGH
    W --> R2
    W --> EXT["External data sources<br/>SICAR · INPE · MapBiomas<br/>IBAMA · FUNAI · ICMBio · STAC"]
    API --> R2
    S["Sentry"] -.-> API
    S -.-> W
    S -.-> V
```

**Vercel** for Next.js, **Railway** for Postgres + api + worker, **Cloudflare R2** for objects, **Sentry** for errors.

Why Railway for the backend: persistent processes with real CPU and disk, a managed Postgres you can actually configure, trivial deploys, cheap. The workload is long-running batch geospatial work with large temporary files — not a serverless shape.

**The worker image carries GDAL and tippecanoe.** This is the one place the container is not a plain Node image:

```dockerfile
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      gdal-bin tippecanoe ca-certificates \
 && rm -rf /var/lib/apt/lists/*
# [VERIFY: tippecanoe is not in Debian bookworm main — it may need to be built
#  from source or pulled from a third-party image. Confirm before relying on this line.]
```

`apps/api` does **not** need GDAL and should stay a plain Node image — keep the API's cold-start and image size small. Any operation requiring GDAL is by definition asynchronous and therefore belongs to the worker.

[VERIFY every price below against current published rates. Order-of-magnitude planning figures, not quotes.]

| Item | Monthly, v0 (5 orgs, ~2k plots) | Monthly, 10× |
|---|---|---|
| Railway Postgres (2 vCPU / 4 GB / 50 GB) | ~$25–40 | ~$100–200 (storage-driven) |
| Railway api | ~$10–20 | ~$30–50 |
| Railway worker (bursty CPU) | ~$10–30 | ~$60–150 |
| Vercel | $0–20 | ~$20–40 |
| Cloudflare R2 | ~$5 | ~$20–40 |
| Sentry | $0 | ~$26 |
| **Total** | **~$50–115** | **~$260–500** |

Inside budget at v0. At 10× the reference-data storage dominates, which 3.6 addresses.

**Documented escape hatch:** if compute cost binds before revenue does, the whole backend collapses onto a single Hetzner VPS running `docker compose` — Postgres, api, worker, Caddy — for roughly €50/month with far more CPU and disk than the managed equivalents. Cost: backups, upgrades, and monitoring become yours. Build so this is a deploy-target change, not a rewrite: no managed-service-specific APIs in application code, everything configured by environment variable, Postgres reached only through a connection string.

**Rejected: Kubernetes.** Three processes and one database. More YAML than application code, plus a class of failure you would debug instead of building the product. Revisit at a team of five.

**Rejected: fully serverless.** A six-hour reference ingest streaming a multi-GB shapefile to local disk does not fit the execution model even at a 300 s timeout, and GDAL as a native dependency is fiddly in serverless images. Long-running batch geospatial work wants a machine.

### Environments

| Env | Purpose | Data |
|---|---|---|
| `local` | Development | `docker compose`: PostGIS, MinIO. One município of real CAR data plus synthetic fixtures. |
| `preview` | Per-PR frontend | Points at `staging` API |
| `staging` | Integration, demos | Anonymised tenant data; **full real reference data** — reference-layer bugs only appear at real scale |
| `production` | — | PITR backups, quarterly restore drill (§9) |

## 3.6 What breaks first at 10×

10× v0 means roughly 50 organisations, 50,000 plots, national rather than three-state CAR coverage. Ranked by which hurts first.

### 1. Reference data volume — breaks first, and it is not close

The national CAR contains on the order of millions of registrations. [VERIFY the current national count and total geometry size from SICAR's public statistics — this number decides your storage bill.] Loaded nationally with subdivisions and GiST indexes, `ref` plausibly reaches tens of GB, dwarfing all tenant data, and it grows with *coverage* rather than *revenue*.

**Mitigations, in order of preference:**
1. **Ingest only the municípios where customers actually have members.** A cooperative in Sul de Minas needs perhaps 5–20 municípios. This is the whole answer at v0 and most of it at 10×. Build ingest município-scoped from day one — retrofitting scoping onto a national loader is painful.
2. Keep only the *current* CAR version plus versions cited by an existing dossier. Archive the rest to R2 as raw artefacts, restorable on demand.
3. Separate display geometry from analysis geometry — PMTiles for the map, Postgres only for what is actually intersected.
4. Simplify reference polygons **for display only, never for analysis**. This distinction must be structural, not a convention someone remembers.

### 2. Candidate matching fan-out

Matching one plot means a bbox query against CAR subdivisions, then expensive exact predicates per candidate. A plot in a dense município can retrieve hundreds; a portfolio run for 400 members is 400× that.

**Mitigations:** tiered bbox expansion (exact → +100 m → +500 m, stopping at the first tier with ≥1 candidate); hard cap at 50 candidates, emitting an `ambiguous_car_match` finding rather than scoring 500; compute cheap metrics (centroid distance, area ratio) before expensive ones (`ST_Intersection`, Hausdorff) and prune between stages. Staged in section 4.

### 3. Postgres serving OLTP and heavy spatial batch from one instance

A portfolio risk run will saturate the instance and users will see the CRUD app get slow. This is the classic single-database failure and it will happen during a demo.

**Mitigations, in order:** `batch` concurrency 2 with a statement timeout → schedule portfolio runs off-hours → add a **read replica** and point read-only analysis queries at it (analysis is read-heavy and write-light, so this works well) → only then consider separating `ref` onto its own instance. That last step is the one genuine service-extraction candidate in the architecture.

### 4. Dossier rendering memory

Largely mitigated by choosing `@react-pdf/renderer` over Chromium (3.4). Remaining exposure is document size: 400 plots with embedded map PNGs is a large in-memory buffer. **Mitigations:** `render` concurrency permanently 1; stream to R2 rather than buffering the whole PDF; paginate plot detail into an appendix; hard cap plots per dossier and split above it.

### 5. Satellite chip generation

Network-bound against external COG endpoints, with rate limits you do not control. 50,000 plots × before/after is 100,000 remote reads.

**Mitigations:** generate lazily — only for plots with findings, only when a dossier is generated; cache in R2 keyed by content hash of `(geometryId, dateWindow, datasetVersion)`; batch plots sharing a Sentinel-2 tile into one scene read.

### 6. Things that will *not* break — do not pre-optimise

Job queue throughput (Postgres `SKIP LOCKED` handles thousands/second; you will run tens per hour). Tenant row counts (50,000 plots is a small table). API request rate (dozens of concurrent users). Next.js rendering.

## 3.7 When to add the infrastructure I just rejected

Written down so the decision is a trigger, not a mood.

| Add | Trigger |
|---|---|
| Redis | A measured cache hit would remove a p95 > 1 s that a materialised view cannot fix. Not before. |
| Read replica | Batch runs degrade interactive p95 beyond 500 ms during business hours and off-hours scheduling no longer suffices. |
| Separate `ref` database | `ref` exceeds ~100 GB, or its ingest cycle conflicts with production availability. |
| A message broker | More than one deployable needs to talk to another asynchronously. Not currently true. |
| Kubernetes | More than five engineers, or a customer contractually requires on-prem deployment. |
| **A Go worker** | v2 change detection profiles as CPU-bound in application code. Single-purpose, consumes the same Postgres queue, shares nothing but the database. |
| Extracting `risk` into a service | It needs CPU or memory scaling independent of the API and profiling proves it — realistically only alongside the Go trigger above. |

## 3.8 Observability

Minimum viable, because a compliance system that fails silently is worse than one that fails loudly.

- **Errors:** Sentry across web, api, and worker. Every job failure raises.
- **Logs:** structured JSON (`pino`), always carrying `orgId`, `analysisRunId`, `jobId`. Railway's log search is adequate at this scale; do not buy a log platform.
- **Job visibility:** an internal `/admin/jobs` page reading graphile-worker's tables directly. Queue depth, failures, retries, oldest pending. The page you will actually look at daily.
- **Data freshness dashboard:** last successful ingest per `data_source`, with a **hard alert if any source is stale beyond its expected cadence**. A dossier built on an eight-month-old PRODES version because a scraper broke silently is the failure mode that loses a customer.
- **Health checks:** `/healthz` (process), `/readyz` (DB reachable, migrations current).
- **No APM, no metrics stack, no tracing** at v0. Add OpenTelemetry when there is a performance problem you cannot locate by reading logs.

## 3.9 Monorepo layout

```
/
├── docs/                          # this specification + deferred register
├── apps/
│   ├── web/                       # Next.js App Router (latest stable — CLAUDE.md §2.0).
│   │                              #   shadcn/ui components. Never opens a DB connection.
│   │   ├── app/  components/
│   │   ├── lib/api.ts             # @ts-rest/core client — typed from packages/contracts
│   │   └── messages/              # pt-BR primary, en secondary
│   ├── api/                       # NestJS + Fastify. Thin controllers, no domain logic.
│   │   ├── src/app.module.ts
│   │   ├── src/http/              # ts-rest controllers: auth · orgs · producers · plots
│   │   │                          #   · matches · tiles · dossiers · share
│   │   ├── src/auth/              # guards, tenant-context interceptor (sets RLS GUC)
│   │   └── test/                  # e2e — real Nest app, real PostGIS (§3.10)
│   └── worker/                    # NestJS standalone context + graphile-worker.
│       ├── src/worker.module.ts   #   Carries GDAL + tippecanoe.
│       └── src/tasks/             # one file per job type, Zod-validated payloads
├── packages/
│   ├── db/                        # Drizzle schema + migrations. SINGLE schema owner.
│   │   ├── src/schema/            # app.*, ref.*
│   │   ├── src/queries/           # raw-SQL spatial queries, typed
│   │   ├── src/testing/           # testcontainers harness + fixture loaders (§3.10)
│   │   └── drizzle/               # generated migrations — committed
│   ├── core/                      # domain, as Nest modules
│   │   └── src/{ingest,geometry,match,risk,custody,dossier,sources}/
│   │        └── <name>.{module,service,spec}.ts
│   ├── geo/                       # PURE portable rules + allocation; future geometry helpers.
│   │                              # No I/O/DB/Nest. Runs in Node, browser, React Native. See 3.2.
│   ├── contracts/                 # ts-rest routers + Zod schemas. api ↔ web ↔ worker.
│   ├── fixtures/                  # golden geospatial test data (§3.10, §8). Versioned, committed.
│   └── config/                    # tsconfig bases, vitest base, env parsing (Zod)
├── infra/
│   ├── docker-compose.yml         # local: postgis + minio (both digest-pinned)
│   ├── Dockerfile.api             # plain node:24-slim, digest-pinned, non-root
│   └── Dockerfile.worker          # node:24 + gdal-bin + tippecanoe, all pinned
├── .env.example                   # every var the code reads (travels with it)
├── eslint.config.mjs              # ONLY eslint-plugin-boundaries (rules above)
├── pnpm-workspace.yaml
├── turbo.json                     # globalEnv/env declared — see caching note
└── .github/
    ├── dependabot.yml             # renews the digest pins (D-29)
    └── workflows/
```

**Dependency rules** (enforced in CI by `eslint-plugin-boundaries`):

```
apps/web     → packages/{contracts, geo}                     # NEVER packages/db, NEVER packages/core
apps/api     → packages/{core, db, contracts, geo}
apps/worker  → packages/{core, db, contracts, geo}
packages/core→ packages/{db, contracts, geo}
packages/geo → no @lastro/* runtime imports                  # pure, portable, no I/O
```

`packages/geo` now exists as `@lastro/geo`. Its first implemented surface is the
pure §4.4 verdict engine and custody DAG/mass-balance allocator; both use no I/O,
Nest, Drizzle, or other `@lastro/*` package. Future portable geometry helpers remain
in this same boundary, but geospatial overlay/reprojection still belongs in PostGIS
and GDAL rather than hand-written TypeScript.

`apps/web` importing `packages/db` fails the build. That single rule is what keeps a business rule from quietly appearing in a React component.

Note the layering: Nest modules police boundaries *within* `packages/core`; eslint polices boundaries *between* packages. Neither alone is sufficient.

**Toolchain:** `pnpm` workspaces + `turborepo` (caching, task graph) · `tsx` for dev · `tsup` for library builds, `nest build` (SWC) for apps · **`eslint` + `prettier` per app for format and style, plus a root `eslint.config.mjs` whose only job is `eslint-plugin-boundaries`** · TypeScript `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` · testing per 3.10.

> **Amended from "biome for format + most lint rules".** The week-1 scaffold shipped `nest new`'s eslint+prettier defaults, and migrating to biome was deliberately declined: eslint is required regardless as the only thing that can enforce the dependency rules above, and a formatter swap buys no correctness. See **D-30**. The boundary rules themselves are live in the root `eslint.config.mjs` and verified by a rejected-import probe, not merely configured.

**Shared configuration** lives in `packages/config` and is actually consumed, not merely offered: `tsconfig.base.json` (strictness flags), `tsconfig.nest.json` (the NestJS-app fragment both apps extend), `vitest.base.ts` (merged into each app's config, which keeps only its own `unplugin-swc` plugin), and `src/env.ts` (the Zod env schema below).

**Environment variables are parsed and validated by Zod at process start** (`packages/config/src/env.ts`), before `NestFactory`, so invalid configuration fails at boot rather than mid-analysis-run. Every variable the code reads is listed in `.env.example` and declared in `turbo.json`'s task `env` — a variable Turbo does not know about is invisible to its cache hash, which means a cached task can replay across a changed environment.

Turborepo task graph matters more than usual here because of 3.10's "tests all the time" requirement: `turbo run test --filter=...[origin/main]` runs only the packages affected by a change, which is the difference between a 20-second and a 6-minute feedback loop.

## 3.10 Testing as a build constraint

Section 8 covers test *strategy* — accuracy metrics, ground truth, how you decide the system is good enough to sell. This section covers the *engineering*: how tests are structured so that writing them is the path of least resistance rather than a tax.

### The principle this domain forces

In an ordinary CRUD app, the worst bug is a crash. Here, **the worst bug is a plausible wrong answer** — a plot marked `compliant` because a spatial join silently missed an intersection, or a mass balance that reconciles because a yield factor was applied twice. Nobody notices until an auditor does, three years later, holding a dossier with your hash on it.

That inverts two normal instincts:

1. **The test pyramid is squat, not tall.** Most of this system's logic lives in SQL executing inside PostGIS. A unit test with a mocked repository proves nothing about whether `ST_Intersects` found the overlap. Integration tests against a real database are the *primary* tier here, not a thin layer at the top.
2. **Mocking the database is forbidden in `packages/core` and `packages/db`.** No exceptions, no `jest.mock('drizzle')`. If a test needs a database, it gets a real PostGIS.

### Runner and harness

**Vitest across the entire monorepo**, one config base in `packages/config`. NestJS needs `unplugin-swc` for decorator metadata under Vitest — a well-trodden setup, but prove it in week 1 before writing test-heavy code. Documented fallback if it fights you: Jest + `@swc/jest` for `apps/*` and `packages/core`, Vitest for `packages/geo` and `apps/web`. Two runners is a smell worth one day of effort to avoid. Register entry **D-18**.

**Real PostGIS via `testcontainers`**, one container per worker process, reused across files:

```ts
// packages/db/src/testing/harness.ts
export async function withTestDb(): Promise<TestDb> {
  const container = await new PostgreSqlContainer('postgis/postgis:16-3.4').start();
  await migrate(db);                       // the real migration history, never a hand-rolled schema
  return { db, reset: () => truncateAllTenantTables(db) };
}
```

Two rules that matter more than they look:

- **Tests run the real migration history.** A test schema built by a separate helper diverges from production and hides migration bugs — which, for a system whose reproducibility guarantee rests on stable schemas, is exactly the bug you cannot afford.
- **Isolation by transaction rollback**, not by truncation, wherever possible. Each test opens a transaction, runs, and rolls back. Fast, and it exercises the same transactional path production uses. Truncate only for tests that must commit (job queue behaviour, audit hash chaining).

### The tiers

| Tier | Scope | Runs against | When | Target |
|---|---|---|---|---|
| **Pure unit** | `packages/geo`, verdict rule engine, mass-balance arithmetic, JCS canonicalisation | Nothing — pure functions | On save, <1 s | Exhaustive. These are the cheapest tests in the system and cover the logic most likely to be subtly wrong. |
| **Property-based** | Geometry invariants, mass-balance conservation | Pure fns + real PostGIS | On save / CI | See below |
| **Golden geospatial** | Ingest → repair → subdivide → match → overlay | Real PostGIS + `packages/fixtures` | CI, and on demand | The regression net. See below. |
| **Module integration** | One Nest module + real DB, other modules stubbed via DI overrides | Real PostGIS | CI | Every service method that writes |
| **API e2e** | Full Nest app, real DB, real auth, ts-rest client | Real PostGIS + MinIO | CI | Every contract route, happy path + auth failure + tenant isolation |
| **Contract** | `packages/contracts` is the shared source of truth | Types only — compile-time | Every build | Free. A handler returning the wrong shape fails `tsc`. |

### Property-based testing — `fast-check`

Geometry operations have invariants that example-based tests miss, and the failures are exactly the "plausible wrong answer" class:

```ts
test.prop([arbitraryWalkedPolygon()])('repair never changes area by more than tolerance', async (raw) => {
  const repaired = await geometry.repair(raw);
  expect(relativeAreaDelta(raw, repaired)).toBeLessThan(0.01);
});

test.prop([arbitraryPolygon()])('subdivision partitions area exactly', async (poly) => {
  const parts = await geometry.subdivide(poly, 512);
  expect(sumGeodesicArea(parts)).toBeCloseTo(geodesicArea(poly), 6);
});

test.prop([arbitraryLotGraph()])('mass balance never creates volume', (graph) => {
  expect(() => custody.validate(graph)).not.toCreateMass();
});
```

`arbitraryWalkedPolygon()` is the important one: a generator that produces *realistically bad* input — GPS jitter, self-intersecting bowties near the closing point, duplicate consecutive vertices, spikes. It belongs in `packages/fixtures` and it is worth a full day of work. Every real-world geometry that breaks production gets added to it as a regression seed.

### Golden geospatial fixtures — `packages/fixtures`

Committed, versioned, real-derived test data. This is the asset that makes the system trustworthy and it accrues value permanently.

```
packages/fixtures/
├── geometries/
│   ├── walked/            # real GPS traces: clean, bowtie, drifted, partial
│   ├── car/               # anonymised real CAR polygons: shifted, overlapping,
│   │                      #   nested, multipart, 50k-vertex monster
│   └── edge/              # antimeridian-adjacent, sub-hectare, self-touching ring
├── matches/               # hand-adjudicated plot↔CAR pairs WITH the expected verdict
├── risk/                  # clipped PRODES/MapBiomas extracts for one município
└── custody/               # delivery→lot→shipment graphs incl. deliberately unbalanced ones
```

`matches/` is the crown jewel: **human-adjudicated ground truth for the hardest problem in the system.** Every time you or a customer resolves an ambiguous match by hand, that case gets added with its expected outcome. Scoring changes are then evaluated against precision/recall on this set rather than on vibes — and section 8 sets the thresholds.

Anonymisation is mandatory: strip CAR codes, CPFs, and owner names; keep geometry. Real geometry, fake identity.

### Determinism tests

The evidence chain depends on reproducibility, so it gets tested directly:

- **Manifest canonicalisation** — the same analysis run serialised twice produces byte-identical JCS output and therefore the same `content_sha256`.
- **Pinned-input replay** — re-running an `analysis_run` against its pinned `dataset_version_id`s reproduces the identical verdict and finding set. This is the 2029 audit, tested in CI today.
- **PDF byte-identity** (D-08) — if `@react-pdf/renderer` proves non-deterministic, this test is what tells you, and the fallback is to hash the manifest and treat the PDF as a view of it.

### Coverage and gates

Global coverage percentages are theatre. Two gates instead, both meaningful:

1. **Differential coverage**: lines changed in a PR must be covered. Uncovered new logic fails CI.
2. **Absolute floors on the modules that produce verdicts** — `geometry`, `match`, `risk`, `custody` at 90% branch coverage. These are where a wrong answer is silent. `apps/web` and controllers have no floor.

### CI pipeline

```
lint (biome) ─┐
typecheck ────┼─→ unit + property ─→ integration + golden ─→ e2e ─→ build images
boundaries ───┘        (~30s)            (needs PostGIS)      (+MinIO)
```

Turborepo remote caching so unchanged packages are skipped. Target: **full pipeline under 6 minutes**, unit tier under 30 seconds. If the suite gets slow enough that you start skipping it locally, that is a P1 bug in the test setup, not a reason to write fewer tests.

### Working rhythm

Given the deadline, the discipline that actually holds is narrow:

- **Every acceptance criterion in section 4 becomes a test before its implementation.** Section 4 is deliberately written so its criteria are executable — "≥95% of golden walked polygons repair to a valid MultiPolygon with area delta <1%" is a test, not a sentiment.
- **Every bug gets a failing test first**, added to the golden fixtures if it is data-shaped.
- **No test for framework wiring.** Do not test that Nest injects a provider or that Drizzle emits SQL. Test behaviour you own.
- **No snapshot tests on rendered UI.** They rot and get blindly updated. Snapshot the *manifest*, not the pixels.

## 3.11 Architectural risks

| Risk | Impact | Early warning | Mitigation |
|---|---|---|---|
| Reference data outgrows the budget | Cost blowout or forced migration | `ref` crosses 20 GB | Município-scoped ingest from day one (3.6.1) |
| Managed host blocks a needed Postgres setting | Bad query plans, unfixable | Cannot set `work_mem` | VPS escape hatch is a config change |
| GDAL/tippecanoe unavailable or awkward in the deploy image | Ingest and tiling blocked | Build failure at week 1 | Prove the worker Dockerfile in week 1, before writing ingest logic. Register D-06. |
| `@react-pdf/renderer` output is non-deterministic | Hash-verification guarantee breaks | Two renders of identical input differ | Hash the manifest, treat PDF as a view. Register D-08. |
| Satellite basemap terms prohibit offline caching | v1 mobile feature dies | — | Resolve in v0, before mobile design. Register D-05. |
| JS geospatial ecosystem gap bites somewhere unanticipated | Unplanned subprocess or rewrite | A task needs shapely-class geometry ops in app code | Push it into PostGIS. If PostGIS genuinely cannot, that is the trigger to reconsider — register D-13. |
| Domain logic leaks into `apps/web` | Slow erosion of the seam this design exists to protect | A `web/` file contains a business rule | Lint rule above + review rule: `web/` may format and display, never decide |
| Test suite becomes slow enough to skip | The verdict-correctness safety net silently stops running | Local `turbo test` exceeds ~2 min on an affected-package run | Treat as P1. Transaction-rollback isolation, container reuse, Turbo filtering (3.10) |
| Vitest + NestJS decorator metadata fights back | A day lost, or two test runners forever | Week-1 spike fails | Documented Jest + `@swc/jest` fallback. Register D-18. |
| Single Postgres is a single point of failure | Total outage | — | Accepted at v0. PITR + documented restore drill (§9). |
