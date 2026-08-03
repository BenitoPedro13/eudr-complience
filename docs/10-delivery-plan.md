# 10. Delivery plan

**Context (V-02 corrected 2026-08-03):** The EUDR application deadline for large/medium operators is **30 December 2026** — 5 months away. Micro/small operators have until 30 June 2027. This is the correct date under Regulation (EU) 2025/2650 (adopted 18 December 2025, OJ published 23 December 2025), which added a second one-year delay on top of the 2024/3234 extension. An earlier version of this document incorrectly stated that deadlines had already passed (that note reflected only 2024/3234). The market is approaching a live legal obligation with a hard cutoff; the delivery question is "can we get a first cooperative in production before December 2026?"

---

## 10.0 Ordering constraints

These are hard sequencing rules, not scheduling preferences:

1. **C-02 (LGPD) before any real producer CPF is loaded.** ROPA, lawful-basis documentation, and member-agreement clause must exist first.
2. **I11 (`data_source.commercial_use_ok`) gates dossier generation.** Only sources with `commercial_use_ok = true` may contribute to a dossier. Currently confirmed: `mapbiomas_brasil`, `mapbiomas_alerta`, `hansen_gfc` (bulk-download path). Everything else stays `NULL` until the corresponding V-xx item closes.
3. **Auth and role model before any cooperative-facing UI.** A login screen that does not enforce `org_id` scoping is worse than no login screen.
4. **F2 fixtures before reconciliation development.** Real CAR geometry, clipped and anonymised, is required to calibrate IOU thresholds (§8.3). Do not write matching logic against hand-authored F0 only.
5. **D-31 (manifest + DB client) before AC-5.10 CI gate goes live.** The replay job currently `continue-on-error: true`. Do not remove that flag until the manifest schema and `packages/db` client exist.

---

## 10.1 Phase 0 — Foundation (weeks 1–4, now in progress)

Work already done or underway:

- [x] Monorepo scaffold: `apps/api`, `apps/worker`, `packages/contracts`, `packages/config`
- [x] Toolchain pinned: GDAL 3.6.2, tippecanoe v2.79.0, digest-pinned base images
- [x] Turbo cache, Zod env schema, shutdown hooks, health/ready endpoints
- [x] `packages/db` and `packages/core` shells with boundary enforcement
- [x] `packages/geo`: versioned verdict rules + decimal mass-balance allocator (AC-4.5–AC-4.7 plus AC-4.8/AC-4.9 validation primitives)
- [x] CI: build, test, lint, Docker build+smoke, PostGIS integration, AC-5.10 placeholder
- [x] Spec sections 1–9, deferred register, CLAUDE.md

Remaining Phase 0 items:

- [ ] **Auth spike** (D-10): evaluate Clerk/WorkOS/Stack Auth on LGPD residency; decision recorded in deferred register; implement chosen solution
- [x] **`packages/db` schema v1**: all 27 app/ref tables, PostGIS migrations, and real testcontainers harness
- [ ] **LGPD documentation** (C-02): ROPA, lawful-basis memo, cooperative member agreement clause. Not a software task — assign to counsel or draft and get reviewed.
- [ ] **Discovery calls**: five cooperatives, three questions each (§6.3). Schedule before Phase 1 begins.
- [x] **V-23 dataset-level check**: MMA CKAN dataset entry confirmed CC-BY; `icmbio_cnuc` cleared in §5
- [ ] **V-28 legal consult**: cheap Brazilian IP-law question on the PRODES CC-BY-SA scope. Best-value legal spend in the register — this unblocks three sources at once.

---

## 10.2 Phase 1 — Ingest and reconciliation (weeks 5–10)

Goal: a cooperative administrator can upload a CAR extract, see their member plots on a map, and confirm a reconciliation between a delivery record and a CAR polygon.

Deliverables:

1. **Stage 1 (ingest)**: `ogr2ogr`-based vector file import, partial success handling, CRS detection, `ST_MakeValid` repair pipeline, F2 fixture suite passing
2. **Stage 2 (reconciliation)**: scorer with IOU + centroid distance + containment metrics; `needs_review` queue; human confirmation UI; AC-3.5 test passing
3. **Cooperative dashboard** (§7.2): status table, member roster, plot map (MapLibre GL + PMTiles from R2)
4. **Auth in production**: login, `cooperative_admin` role guard, `org_id` scoping on all API routes
5. **`packages/db` migrations** all running in CI via testcontainers

Phase 1 ends when a real cooperative's CAR file can be ingested end-to-end on the production instance.

---

## 10.3 Phase 2 — Analysis and dossier (weeks 11–16)

Goal: a cooperative can request an analysis run on a confirmed lot and download a dossier PDF.

Deliverables:

1. **Stage 3 (overlay analysis)**: PostGIS `ST_Intersects` + `ST_Area` against pinned `dataset_version` rows for all sources with `commercial_use_ok = true`; wire the already-implemented `@lastro/geo` verdict rule table from §4.4.3; F2 deforestation detection suite passing
2. **Stage 4 (dossier generation)**: manifest hash computation; dossier PDF (§7.5); shareable buyer link (`/comprador/`)
3. **AC-5.10 CI gate live**: D-31 closes, `continue-on-error` removed, replay test passes
4. **Audit log** with hash chain; `audit_log` append-only constraint enforced
5. **Stage 5 (verdict display)**: verdict detail panel per §7.3; mandatory disclosures per §7.6
6. **F4 corpus begins**: first cooperative's review queue decisions logged as adjudicated pairs in `packages/fixtures/matches/`

Phase 2 ends when the first dossier is generated for a real shipment.

---

## 10.4 Phase 3 — First paying customer (week 17+)

Goal: one cooperative pays for a subscription and uses the system for a real EU shipment.

Deliverables:

1. **Billing**: Stripe integration, subscription model (pricing in §11)
2. **`needs_review` queue management**: escalation, reviewer notes, audit trail
3. **F4 calibration**: with ≥ 100 adjudicated pairs, run §8.3 benchmarks; precision/recall figures are now customer-shareable
4. **C-02 final check**: ROPA complete, DPA with any EU data processors signed, subject-rights process tested
5. **V-28 resolution**: if legal consult confirms overlay-and-summarise is not a ShareAlike-triggering adaptation, set `prodes_amazonia`, `prodes_outros_biomas`, and `deter` to `commercial_use_ok = true`; regenerate any dossiers that previously excluded those layers

---

## 10.5 What is explicitly not in Phase 0–3

- Mobile field app (D-01, v1)
- Custom Sentinel-2 change detection (D-02, v2)
- Cattle chain (D-03, v2)
- Degradation detection (D-04, v2)
- TRACES NT direct submission (D-09, v2)
- GEE compute (D-23, never on production path)

---

## 10.6 Risk register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| V-28 legal consult concludes ShareAlike applies to overlay use | Medium | High — PRODES/DETER unusable commercially; fall back to MapBiomas + Hansen only | Fallback layers already confirmed CC-BY; dossier is weaker but still legally supported |
| CONAB Plataforma Parque Cafeeiro attracts cooperatives away from paying | Medium | High — compresses addressable market for coffee | Double down on the wedge (§1 Ch.4): CAR reconciliation + mass balance are not provided by CONAB's platform |
| First cooperative's CAR extract is too broken to ingest in a reasonable pass rate | Medium | Medium — delays Phase 1 milestone | Build partial-success handling first (§4.1.1 explicitly requires it); one broken cooperative does not block others |
| LGPD counsel finds an issue with the cooperative member agreement approach | Low | High — blocks loading any real data | Engage counsel in Phase 0, not at Phase 1 kickoff |
| Railway platform outage during an analysis run | Low | Medium — job retried by graphile-worker | graphile-worker retry policy covers this; no user-facing data loss |
| A GDAL or PostGIS version bump in Dependabot silently changes ST_Intersection results | Low | High — AC-5.10 replay breaks without notice | D-29 mitigation: the Dependabot PR triggers a CI run that will fail the replay test, making the change visible before merge |
