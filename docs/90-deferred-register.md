# 90. Deferred register — compliance, verification, and technical debt

**This is a living document.** Every time the spec or the code says "not now", "we'll accept this for v0", or "[VERIFY]", it gets an entry here. Nothing is allowed to be deferred silently.

Three registers, three different kinds of danger:

- **C-xx — Compliance obligations.** Things the regulation, LGPD, or a customer contract requires that v0 does not do. These can end the business. Every one has a hard deadline, not a trigger.
- **V-xx — Verification queue.** Factual claims in this spec that I could not confirm. Some are load-bearing for legal correctness. Unverified claims must never reach a customer-facing artefact.
- **D-xx — Deferred technical items and accepted debt.** Things we chose not to build or chose to do cheaply. These have triggers, not deadlines.

Status values: `open` · `in progress` · `resolved` · `accepted` (deliberately living with it) · `blocked`.

---

## C — Compliance obligations

| ID | Obligation | Why it matters | Current state | Must resolve by | Status |
|---|---|---|---|---|---|
| **C-01** | **Five-year retention** of due diligence documentation and evidence | EUDR requires operators to retain records for 5 years from placing on the market. Our customer's buyer will contractually push this onto them, and onto us as their system of record. | Retention policy is designed (§2 evidence model, R2 lifecycle) but not implemented or contractually stated. | Before first paying customer | open |
| **C-02** | **LGPD compliance for producer personal data** | `producer.doc_number` is a CPF — personal data under Lei 13.709/2018. We process it, store it, and put producer names into dossiers shared with EU entities (an international transfer). | Not addressed. No DPA template, no retention schedule, no subject-rights process, no lawful-basis analysis, no record of processing. | **Before first real member data is loaded** — this is the earliest hard deadline in the register | open |
| **C-03** | **Forest degradation** assessment, as distinct from deforestation | EUDR covers degradation, not only clearing. v0 detects deforestation only. | Not built. Methodologically contested even among specialists. | Before selling into timber; **disclose the gap explicitly in every dossier** from day one | open |
| **C-04** | **Legality leg is incomplete** | "Relevant legislation of the country of production" covers land use rights, environmental, forest, third-party rights, labour, human rights, FPIC, tax and trade rules. v0 checks: protected-area overlap, indigenous-land overlap, IBAMA embargo, CAR status, and a *lista suja* name/CPF match. | Partial by design. Land tenure and FPIC are not assessed at all. | Dossier must state precisely which legality checks were and were not performed. **No later than first dossier.** | open |
| **C-05** | **Cattle establishments** not covered | Cattle is in scope of EUDR with different geolocation rules (establishments, not plots) and backward tracing through GTA. | Explicitly out of v0 and v1. | Only if a cattle customer appears. Do not sell to one before this exists. | accepted |
| **C-06** | **Dataset licence clearance before any commercial dossier** | Shipping a paid dossier built on a non-commercial or share-alike dataset is business-ending. MapBiomas is CC-BY-SA — a copyleft licence whose implications for derived commercial products need a real answer. | Enforced structurally by invariant I11 (`data_source.commercial_use_ok`), but every source currently sits at `NULL`. | **Before the first dossier leaves the building.** Section 5 is where this gets resolved. | open |
| **C-07** | **No compliance guarantee in any customer-facing copy** | The determination is the competent authority's, not ours. "Guaranteed EUDR compliance" is a claim we cannot support and cannot insure. | Not yet a written rule anywhere. | Section 7 copy guidelines; enforce before any marketing site exists | open |
| **C-08** | **Mass balance must be labelled as mass balance** | Coffee and cocoa cooperatives blend. Presenting mass-balance allocation as physical segregation would be a false traceability claim. | Designed correctly in §2; not yet reflected in dossier wording. | First dossier template | open |
| **C-09** | **Risk mitigation workflow** (EUDR Art. 11) not modelled | The regulation requires mitigation until risk is negligible, not merely assessment. v0 produces an assessment and stops. | Not built. `needs_review` is a queue, not a documented mitigation process. | v1. Dossier must not imply mitigation was performed. | open |
| **C-10** | **DDS reference-number chaining** not supported | Downstream operators may rely on upstream DDS reference and verification numbers. Our customers will eventually receive and pass these on. | Not modelled. No field for it on `shipment`. | v1, or sooner if a customer asks | open |
| **C-11** | **Data residency for producer PII** | Brazilian producer personal data hosted outside Brazil, shared with EU entities. LGPD permits international transfer under conditions that need naming. | Unexamined. Railway region not yet chosen with this in mind. | With C-02 | open |
| **C-12** | **Accessibility** | Field users include low-literacy users; EU buyers may have procurement accessibility requirements. | Not addressed. | Section 7 covers design; WCAG conformance deferred to v1 | accepted |

---

## V — Verification queue

Ranked by consequence of being wrong. **The top five are load-bearing for legal correctness — none may reach a customer artefact unverified.**

| ID | Claim to verify | Where it's used | Consequence if wrong | Status |
|---|---|---|---|---|
| **V-01** | **The 4-hectare polygon threshold** — Art. 9(1)(d): polygons required above 4 ha, single point permitted at or below. Verify in the consolidated text as amended, including any 2025/2026 simplification package. | §1 Challenge 2; the entire v0 scope decision to defer mobile polygon capture; `plot_geometry.representation` | If wrong, every sub-4 ha plot in the system has legally insufficient geolocation and v0's scope cut was a mistake | **open — highest priority** |
| **V-02** | **Application dates** — 30 Dec 2026 (large/medium) and 30 Jun 2027 (micro/small). Delayed twice already; verify the currently in-force text. | §1; the entire commercial timeline | Wrong deadline destroys the sales urgency argument or, worse, misses it | open |
| **V-03** | **Who the "operator" is** — Art. 2(15) and Art. 4. Confirm the EU importer is the duty-holder and a Brazilian exporter is not, *and* whether a Brazilian exporter with an EU subsidiary acting as importer of record becomes one. | §1 Challenge 1; product positioning; who we sell to | Wrong understanding of the buyer means the wrong product | open |
| **V-04** | **Dataset licences and commercial-use terms** for every source: MapBiomas (CC-BY-SA implications for derived commercial output), PRODES/DETER (INPE terms), Hansen GFC, SICAR/CAR redistribution, IBAMA, FUNAI, ICMBio | C-06, invariant I11, §5 | Business-ending; also blocks dossier generation by design | open |
| **V-05** | **Google Earth Engine commercial licensing** — the Flora project used GEE; commercial use now requires a paid Google Cloud licence. Confirm terms and cost. | Any future use of GEE; currently avoided entirely in v0 | Unbudgeted cost, or accidental licence breach if reused out of habit | open |
| **V-06** | **Retention period** — 5 years from placing on the market (Art. 11(2)/Art. 12) | C-01, §9 retention policy | Under-retention is a compliance failure; over-retention is an LGPD problem | open |
| **V-07** | **Minimum mapping units** — PRODES Amazônia ~6.25 ha, DETER ~3 ha, MapBiomas 30 m resolution | §1 Challenge 3; the smallholder detection-gap caveat that must appear in dossiers | Overstating detection capability on smallholder plots is the most likely way to mislead a customer | open |
| **V-08** | **PROJ transformation EPSG:4674 → EPSG:4326** — is it a real shift or a null transform in your PostGIS/PROJ version? | §2 D1; sub-metre error budget | A silent null transform is fine if documented, dangerous if assumed exact | open |
| **V-09** | **ESRI:102033 (South America Albers) presence in `spatial_ref_sys`** | §2 D2 area cross-check | Query failure; must be inserted by migration if absent | open |
| **V-10** | **SICAR access** — public download structure, per-município extracts, whether an API exists, CAPTCHA, rate limits, status code domain (`AT`/`PE`/`SU`/`CA`) | §2 `car_record`; the entire ingest stage | Ingest design depends on it | open |
| **V-11** | **`ST_Subdivide` vertex threshold** — benchmark 256 / 512 / 1024 against real CAR data | §2, §3.6.2 | Performance only; 512 is a safe default | open |
| **V-12** | **Coffee yield factors** — cereja → beneficiado by processing method (natural / despolpado / lavado) and moisture. Source: Embrapa Café or Conab. | §2 `lot_input.yield_factor`; mass balance | Users will read a mass-balance failure as a software bug | open |
| **V-13** | **`graphile-worker`** current version, Node 24 support, transactional `addJob` | §3.3 | Low; pg-boss is an equivalent fallback | open |
| **V-14** | **`tippecanoe` availability** in Debian bookworm / the deploy image | §3.5 Dockerfile | Blocks PMTiles generation; may need source build | open |
| **V-15** | **Cloudflare R2 pricing** — storage, Class A/B ops, egress still free | §3.4, §3.5 cost table | The zero-egress assumption is load-bearing for the cost model | open |
| **V-16** | **Satellite basemap licence** — Esri World Imagery / Mapbox / MapTiler terms, specifically offline caching | D-05; v1 mobile | v1 feature may be contractually impossible | open |
| **V-17** | **TRACES NT API** — availability, access model, whether a non-EU entity can hold credentials | C-10, D-09 | Determines whether direct submission is ever possible | open |
| **V-18** | **Brazil's EUDR country risk classification** under Art. 29 benchmarking | §1; whether simplified due diligence applies | Changes the depth of assessment required | open |
| **V-19** | **Which trader supplier portals are live and free** for Brazilian coffee/cocoa cooperatives | §1 Challenge 4; the entire GTM thesis | This is a discovery-call question, not desk research. Answer it before writing ingest code. | open |
| **V-20** | **National CAR registration count and total geometry size** | §3.6.1 storage forecast | Determines the storage bill at 10× | open |
| **V-21** | **PRODES year convention** — the Amazon PRODES year runs August–July, so "PRODES 2021" is not calendar 2021. Confirm per biome, since Cerrado/Caatinga may differ. | §4.4.1 cut-off comparison | **Shifts every verdict near the 31 Dec 2020 cut-off.** Highest-consequence item outside the top five. | open |
| **V-22** | **`ST_MakeValid(g, 'method=structure')`** availability and behaviour in PostGIS 3.4 | §4.2.1 repair algorithm | Fallback is the default `linework` method, which produces GeometryCollections far more often on GPS bowties | open |

---

## D — Deferred technical items and accepted debt

| ID | Item | Reason deferred | Trigger to revisit | Status |
|---|---|---|---|---|
| **D-01** | **Offline-first mobile field app** | Largest single v0 scope cut. Bulk CAR ingest delivers most of the value; native offline is the one thing on the stack not previously shipped. | v1, after first paying customer. Build against real field feedback, not imagined. | deferred to v1 |
| **D-02** | **Custom Sentinel-2 change detection** | Published INPE/MapBiomas layers are more defensible to an auditor and ~100× cheaper to build. | v2, and only with ground truth in hand | deferred to v2 |
| **D-03** | **Cattle chain (GTA backward tracing)** | Different domain, different data availability, state-level fragmentation | A cattle customer with budget | deferred to v2 |
| **D-04** | **Degradation detection** | Methodologically unsettled | Timber customers, or regulatory clarification | deferred to v2 |
| **D-05** | **Offline basemap caching for mobile** | Licence terms of the obvious providers likely prohibit it | Resolve V-16 **during v0**, before mobile design starts — a "no" changes the mobile architecture | open |
| **D-06** | **GDAL + tippecanoe in the worker image** | Native dependencies in a deploy image are the classic week-6 surprise | **Prove the worker Dockerfile in week 1**, before writing any ingest logic. Non-negotiable ordering. | open |
| **D-07** | **Windowed COG reads without a rio-tiler equivalent** | JS lacks the Python raster tooling | Two viable paths: `gdal_translate` with `/vsicurl/` (subprocess, proven) or `geotiff.js` (pure JS, HTTP range requests). Spike both when satellite chips are built; v0 barely needs them. | open |
| **D-08** | **`@react-pdf/renderer` determinism** | The PDF hash is part of the evidence chain; non-deterministic output silently breaks verification of previously issued dossiers | Test byte-identity across runs before relying on it. **Fallback: hash the manifest, treat the PDF as a rendering of it** — this is arguably the correct design regardless. | open |
| **D-09** | **Direct TRACES NT submission** | Our customer cannot legally file a DDS (V-03) | Only if we acquire EU-established customers | deferred to v2 |
| **D-10** | **Hosted IdP instead of hand-rolled auth** | Auth in `apps/api` is ~a week of work; WorkOS/Clerk/Stack Auth may be free at 50–200 users | Spike in week 1. If free at our scale, take it — a week is 8% of the runway. | open |
| **D-11** | **`risk_feature` partitioning by `dataset_version_id`** | Partitioning is operationally noisy for a solo dev; a composite GiST index may suffice | Benchmark the unpartitioned alternative first. Partition only when query plans demand it. | open |
| **D-12** | **External timestamping of the audit-log head hash** | Hash chaining gives tamper-evidence; a DB superuser can still rewrite the chain | Only if a customer or their auditor asks. Expectation: nobody will. **Do not build a blockchain.** | accepted |
| **D-13** | **JS geospatial ecosystem gap** | No shapely/geopandas equivalent | Push the operation into PostGIS. If PostGIS genuinely cannot do it, that is the trigger to reconsider a polyglot worker — not before. | accepted |
| **D-14** | **Go worker for CPU-bound work** | No CPU-bound work exists in application code today (§3.2) | v2 change detection profiles as CPU-bound in app code. Single-purpose, same Postgres queue, shares nothing but the DB. | accepted |
| **D-15** | **Read replica for analysis queries** | Single Postgres is sufficient at v0 scale | Batch runs degrade interactive p95 beyond 500 ms during business hours | accepted |
| **D-16** | **Sliver-polygon tolerance is a guess until calibrated** | Grid-snapping tolerance determines whether real narrow features (riparian buffers, APPs) survive | Calibrate against the golden set in §8 before the first customer-facing risk run | open |
| **D-17** | **Simplification tolerance is a legal parameter** | Moving a boundary can move it across a deforestation front | Default: **do not simplify analysis geometry at all.** Simplify only for display. If analysis simplification ever becomes necessary for performance, it requires an explicit decision recorded here and disclosed in the dossier. | accepted |
| **D-18** | **Vitest + NestJS decorator metadata** | Nest needs `unplugin-swc` under Vitest; well-trodden but not free | **Spike in week 1**, before test-heavy code exists. Fallback: Jest + `@swc/jest` for `apps/*` and `packages/core`, Vitest elsewhere. Two runners is a smell worth one day to avoid. | open |
| **D-19** | **`ts-rest` version stability and Nest integration** | It is the mechanism recovering end-to-end types that Nest does not give natively | Verify `@ts-rest/nest` + `@ts-rest/core` current majors and Nest 11 compatibility during week-1 scaffold. Fallback: `@nestjs/swagger` + `orval` codegen — works, but reintroduces drift. | open |
| **D-20** | **Golden fixture corpus starts nearly empty** | `packages/fixtures/matches/` is the ground truth for the hardest problem in the system, and it only accrues through real adjudication | Seed from the first customer's review-queue decisions. Until it has ~100 adjudicated pairs, matching accuracy claims in §8 are unsupported — **do not quote precision/recall numbers to a customer before then.** | open |
| **D-21** | **`packages/fixtures` anonymisation** | Real CAR polygons carry CAR codes, CPFs and owner names; the repo may not stay private forever | Strip identity, keep geometry, before the first fixture is committed. Retrofitting this means rewriting git history. | open |

---

## Ordering rules

Three things must happen before much else is worth building:

1. **C-02 (LGPD)** before any real producer data is loaded. Loading a cooperative's member CPFs without a lawful basis and a retention schedule is not a thing to fix later.
2. **D-06 (GDAL in the deploy image)** in week 1, before ingest logic. If the container cannot run `ogr2ogr`, everything downstream is built on sand.
3. **V-01 (the 4 ha threshold)** and **V-19 (what trader portals already exist)** before week 4. One decides the product's scope; the other decides whether there is a market. Both are answerable in an afternoon and neither requires code.
4. **D-18 and D-19** in the week-1 scaffold. The testing discipline in §3.10 and the type-safety story both rest on them, and both have documented fallbacks — but choosing the fallback in week 1 is cheap and choosing it in week 6 is not.
