# TASK-reproducible-toolchain — Pin and expose the geometry-producing toolchain

> One of three task documents from the post-scaffold architecture audit. Siblings:
> `TASK-config-consolidation.md`, `TASK-runtime-and-ci-hardening.md`.

## Cenário actual

`infra/Dockerfile.worker` and `infra/Dockerfile.api` build and run — D-06 is resolved, proven
with a real `docker run` of the real Nest app. But the images are **not reproducible**, and the
inconsistency is visible inside a single file:

- `tippecanoe` **is** pinned: `git clone --branch 2.79.0 --depth 1 https://github.com/felt/tippecanoe.git`.
- `gdal-bin` is **not**: `apt-get install -y --no-install-recommends gdal-bin ca-certificates`
  resolves to whatever Debian bookworm serves the day the image is built.
- Both Dockerfiles float on the mutable tag `node:24-bookworm-slim` (three separate `FROM`
  stages in each). Debian point releases move under that tag.
- `infra/docker-compose.yml` floats on `postgis/postgis:16-3.4` and `minio/minio:latest`.

Why this is the highest-priority item and not housekeeping: **AC-5.10** — "replaying an archived
analysis run from its pinned dataset versions reproduces an identical manifest hash" — is one of
the two things CLAUDE.md says must not break. The register enforces pinning on the *data* side
(`dataset_version_id`, §5's whole purpose) but nothing pins the *code* that turns that data into
geometry. GDAL bundles GEOS and PROJ; PostGIS links them too. `ST_Intersection`, `ST_MakeValid`
and any reprojection can legitimately change output across versions — that is a bug-fix release
doing its job, not misbehaviour. An unpinned `gdal-bin` therefore means a 2029 replay can produce
a different manifest hash from the same inputs, and the failure is silent: no error, just a
different number. That is the register's own "plausible wrong answer" failure mode, applied to the
invariant designed to catch it.

Three open register items are downstream of the exact GEOS/PROJ versions in play and cannot be
answered against a floating image: **V-08** (is EPSG:4674 → EPSG:4326 a real shift or a null
transform in *your* PROJ version), **V-09** (is ESRI:102033 present in `spatial_ref_sys`),
**V-22** (`ST_MakeValid(g, 'method=structure')` availability and behaviour in PostGIS 3.4).

Separately, `apps/worker/src/gdal/gdal-spike.service.ts` already shells out to `ogr2ogr --version`
and `tippecanoe --version`, but only **logs** the strings (`this.logger.log(...)`) and returns
`void` from `run()`. The versions are proven-at-build-time and then thrown away. Nothing can
record them into a run manifest later without rewriting the service.

## Mudanças planeadas

Scope: pinning plus a version-capture primitive. **Not** in scope: the analysis-run manifest
schema itself, or hashing anything — that belongs to the future analysis-run task. This task only
makes the toolchain version *pinned* and *retrievable as data*.

### 1. `infra/Dockerfile.worker` — edit

- Pin all three `FROM node:24-bookworm-slim` stages to `node:24-bookworm-slim@sha256:<digest>`,
  keeping the readable tag in a trailing comment so a human can still see what it is.
- Pin `gdal-bin` to an explicit apt version, read from the actual image
  (`apt-cache policy gdal-bin` inside the pinned base), never guessed. If it cannot be read for
  any reason, write `[VERIFY: ...]` rather than inventing a version string — CLAUDE.md §2.2.
- Keep the existing tippecanoe source build and its `2.79.0` pin exactly as they are. They are
  already correct and are the model the rest of the file should follow.
- Comment stating *why* the pins exist (AC-5.10), so a future reader does not "tidy" them away.

### 2. `infra/Dockerfile.api` — edit

Same digest pinning for its three stages. `apps/api` carries no GDAL, so there is no apt pin
here — but a floating base still means a floating Node and OpenSSL, and the API is the process
that will eventually serve the dossier. Cheap to pin, no downside.

### 3. `infra/docker-compose.yml` — edit

Pin `postgis/postgis:16-3.4` by digest. This is the one that matters most after `gdal-bin`:
§3.10 mandates tests run against **real PostGIS**, so the container that backs every test is part
of the reproducibility story, and V-08/V-09/V-22 are all questions about *this* image's PROJ/GEOS.
Pin `minio/minio:latest` too — `:latest` in a committed file is indefensible regardless; MinIO
only stores objects, so it is lower-consequence, but the fix is one line.

### 4. `apps/worker/src/gdal/gdal-spike.service.ts` → `toolchain-version.service.ts` — rename + edit

Generalise the D-06 spike into the primitive the manifest will consume:

- Rename the service to `ToolchainVersionService` and the file accordingly. The D-06 spike's
  behaviour is preserved, not deleted — the register entry cites this code as its evidence.
- Return a **structured record**, not log lines:
  `{ ogr2ogr: string; tippecanoe: string; capturedAt: string }`, with the raw version strings kept
  verbatim (do not parse into semver — the raw string is what is defensible to an auditor, and
  `ogr2ogr` prints `GDAL 3.6.2, released 2023/01/02`, which carries a build date worth keeping).
- Keep `run()` as the D-06 demonstration path, now logging the structured record.
- PostGIS/PROJ/GEOS versions come from `PostGIS_Full_Version()` and need a DB connection, which
  does not exist yet (`packages/db` is created in the sibling task as an empty shell). Leave a
  named `[VERIFY]`-style TODO tied to a register entry rather than a half-built DB call.

### 5. `apps/worker/src/gdal/gdal.module.ts`, `apps/worker/src/main.ts` — edit

Follow the rename. `main.ts` currently calls `gdalSpike.run()`; it now resolves
`ToolchainVersionService` and logs the record.

### 6. `apps/worker/src/gdal/toolchain-version.service.spec.ts` — edit (renamed from spike spec)

Keep the existing DI-resolution assertion (it is D-18's evidence). Add an assertion on the shape
of the returned record. The spec must not shell out to a real `ogr2ogr` — it runs on a laptop
without GDAL, so version-string capture is exercised in the image, per D-06's own standard, not in
the unit test.

### 7. Documentation — edit

`docs/03-system-architecture.md` §3.4/§3.5, `docs/90-deferred-register.md` (D-06's entry gains the
pinning outcome; a new `D-29` records digest-pin maintenance burden and its renewal mechanism).

## Porquê

**Business:** the product's entire value is an evidence pack an EU buyer attaches to a legally
consequential Due Diligence Statement, and the 2029 audit is a replay. If the toolchain that
produced the geometry cannot be reconstructed, the replay proves nothing — the archived
`dataset_version_id`s pin the inputs while the code that consumed them silently moved. Pinning the
data but not the toolchain is a half-built guarantee that looks complete, which is worse than an
obviously missing one.

**Technical:** this is the cheapest moment in the project's life to do it. Two Dockerfiles and a
compose file today; a fleet of images, a migration history and archived runs later. The
version-capture change is likewise cheapest now, while the only consumer is a spike.

**Cost:** digest pins do not update themselves and will rot into unpatched CVEs if nothing renews
them. That is a real cost, accepted deliberately and mitigated by the Dependabot config added in
the sibling task, and recorded as `D-29` rather than left implicit.

**Rejected alternative:** pinning only `gdal-bin` and leaving base images floating. Rejected
because Debian point releases can move GEOS/PROJ underneath a pinned `gdal-bin` — the apt version
string alone does not identify the transitive geometry libraries.

## Ficheiros afectados

| File | Change type | Notes |
|------|-------------|-------|
| `infra/Dockerfile.worker` | edit | digest-pin 3 stages; pin `gdal-bin` version; keep tippecanoe `2.79.0` |
| `infra/Dockerfile.api` | edit | digest-pin 3 stages |
| `infra/docker-compose.yml` | edit | digest-pin `postgis/postgis:16-3.4` and `minio/minio` |
| `apps/worker/src/gdal/gdal-spike.service.ts` | removal | superseded by `toolchain-version.service.ts` |
| `apps/worker/src/gdal/toolchain-version.service.ts` | new | structured version record; preserves D-06 behaviour |
| `apps/worker/src/gdal/gdal-spike.service.spec.ts` | removal | superseded |
| `apps/worker/src/gdal/toolchain-version.service.spec.ts` | new | keeps D-18 DI assertion, adds record-shape assertion |
| `apps/worker/src/gdal/gdal.module.ts` | edit | provider rename |
| `apps/worker/src/main.ts` | edit | resolve and log the record |
| `docs/03-system-architecture.md` | edit | §3.4/§3.5 reflect pins |
| `docs/90-deferred-register.md` | edit | D-06 outcome; new D-29 (digest-pin renewal) |

## Validation

- `docker build` both images **twice from a clean builder cache**; `docker run` each and assert
  the reported `ogr2ogr` and `tippecanoe` versions are byte-identical between the two builds.
  This is the actual claim being made, tested directly.
- The D-06 standard is preserved: verification is the real compiled Nest app running inside the
  real built image, not an `apt-get` probe.
- `pnpm turbo run build test lint` stays green; the D-18 DI test must not regress.
