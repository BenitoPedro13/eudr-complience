# 5. Data source register

Discharges **C-06** (dataset licence clearance before any commercial dossier) and **V-04** (dataset licences and commercial-use terms), and is the thing that populates `data_source.commercial_use_ok` — which invariant **I11** gates all dossier generation on (§2.5). Every source currently sits at `NULL` in the schema. This section is where each one leaves `NULL`, in one direction or the other.

**Method and its limits.** Findings below come from web research against primary sources (`.gov.br`, INPE TerraBrasilis, official terms-of-use pages) wherever one exists, cross-checked against secondary sources (legal commentary, academic papers) where primary text was unreachable. **This is not legal advice and does not close C-06 on its own.** Where a source's own terms page states a licence unambiguously and explicitly names commercial use, I have set `commercial_use_ok = true` with a citation. Everywhere else it stays `NULL`, with the specific blocking question named as a `V-xx` item — because the project rule is that nothing with legal consequence rests on an unverified claim, and "a research agent read a government website" is not the same bar as "counsel confirmed this."

Cattle transit documents (GTA) are **excluded from this register**. Cattle is deferred to v2 and the register rule (C-05/D-03) is explicit: do not sell to a cattle customer before the cattle chain exists. Researching GTA's licence terms now is work v0 does not need.

---

## 5.1 Summary

| Key | Display name | Authority | `commercial_use_ok` | Confidence | Blocking question |
|---|---|---|---|---|---|
| `mapbiomas_brasil` | MapBiomas Brasil (Collection, national LULC) | MapBiomas | **`true`** | High | None — CC-BY 4.0, commercial use named explicitly |
| `mapbiomas_alerta` | MapBiomas Alerta | MapBiomas | **`true`** | High | None — CC-BY, own terms page |
| `hansen_gfc` | Hansen Global Forest Change (UMD) | UMD/Google/USGS/NASA | **`true`**, *conditional* | High | Only if accessed by **bulk tile download**, never GEE compute — see §5.4.1 |
| `ibge_municipios` | IBGE município codes and malha municipal | IBGE | **`true`**, *provisional* | Medium | Reference/join data, not a legality layer — lower stakes; see V-27 |
| `jrc_gfc2020` | JRC/EU Forest Observatory GFC2020 | European Commission JRC | `NULL` | Medium — promising | V-31: primary licence text unreadable this pass |
| `jrc_tmf` | JRC Tropical Moist Forest | European Commission JRC | `NULL` | Medium — deprioritised | Same as above; also not the Commission's EUDR-specific layer (GFC2020 is) — see §5.4.2 |
| `sicar` | SICAR / CAR | Serviço Florestal Brasileiro | `NULL` | Low | V-27: no dataset-specific licence found, only general federal decree |
| `prodes_amazonia` | PRODES Amazônia | INPE | `NULL` | Medium | V-28: CC-BY-SA claimed site-wide; scope over raw geodata unconfirmed |
| `prodes_outros_biomas` | PRODES Cerrado / Pantanal / Pampa / Mata Atlântica / Caatinga ("PRODES Brasil") | INPE | `NULL` | Low | Same as above, plus V-30 (year convention unconfirmed) |
| `deter` | DETER-B | INPE | `NULL` | Low | Same licence question; V-29 (MMU contested) |
| `ibama_embargos` | IBAMA áreas embargadas | IBAMA | **`true`** | Medium | V-24 resolved: use Dataset A (`fiscalizacao-termo-de-embargo`, `other-open`, isopen:true). V-25 open: publication-lag SLA after embargo lift unconfirmed. |
| `funai_terras_indigenas` | FUNAI terras indígenas | FUNAI | `NULL` | Low | V-26: attribution-only clause, ambiguous on commercial derivatives |
| `icmbio_cnuc` | ICMBio/CNUC conservation units | ICMBio / MMA | `NULL` | **Lowest — direct conflict** | V-23: institutional site says CC-BY-**ND** (blocks outright); data host says CC-BY |
| `mte_lista_suja` | MTE Cadastro de Empregadores ("lista suja") | Ministério do Trabalho e Emprego | `NULL` | Medium | V-34: no dataset-specific licence; also see D-22 on verdict-rule design |

Three sources cross the line on this pass. Everything else stays `NULL` with a named, specific blocker rather than a vague "pending" — that specificity is the point of doing this research now instead of later.

---

## 5.2 Ingest source

### 5.2.1 `sicar` — SICAR / CAR

| | |
|---|---|
| **Access method** | Web portal only — `https://www.car.gov.br/` → `https://consultapublica.car.gov.br/publico/`. Per-município shapefile/CSV downloads; **no bulk national download, no documented WFS/WMS** for property polygons. A separate CKAN portal (`https://dados.florestal.gov.br/`) exists but only confirmed to host a dashboard product, not raw CAR geometry. |
| **Auth** | Email registration + CAPTCHA required per download, specifically to deter mass scraping. |
| **Licence / redistribution** | **No SICAR-specific licence text found.** The only applicable framework is the general federal open-data decree (Decreto 8.777/2016), whose full text could not be fetched this pass (connection errors). Owner CPF/name data is withheld from the public extract by design; only geometry + basic attributes are public. |
| **Rate limits** | None documented; CAPTCHA + per-município UX is the de facto throttle. |
| **Update frequency** | Continuous/rolling — a live cadastre, not a versioned periodic release. No confirmed "data as of" snapshot cadence for the downloadable extracts. |
| **Spatial/temporal resolution** | Not remote-sensing-derived — self-drawn vector polygons. No official minimum parcel size (registration is mandatory regardless of size). |
| **Known reliability problems** | **Explicitly self-declaratory** — SFB does not field-verify at intake. SFB's own `AnalisaCAR` cross-check system exists because self-declared features routinely mismatch reference basemaps. An academic study of Santa Catarina's public CAR extract found ~9% of polygons (range 0.04–23.6% across datasets) had geometric/topological defects (empty geometry, self-intersection, short segments). New registrations overlapping protected/indigenous land grew 56% over two years per one cited study. **Treat CAR polygons as the input to be reconciled, never as ground truth** — this matches the reconciliation design already in §4, not a new finding. |
| **Fallback** | None — SICAR is the only national CAR source. If access friction (CAPTCHA, no bulk API) makes automated per-município ingest impractical, the fallback is manual per-cooperative upload of shapefiles the cooperative already has (§4.1's generic upload path), not an alternative CAR source. |

`[VERIFY: read car.gov.br/leis/IN_CAR.pdf and car.gov.br/leis/DECRETO7830.pdf in full, and/or get written confirmation from SFB, before setting commercial_use_ok. V-27.]`

---

## 5.3 Deforestation and forest-cover layers

### 5.3.1 `prodes_amazonia` — PRODES Amazônia

| | |
|---|---|
| **Access method** | INPE TerraBrasilis — bulk shapefile download (`https://terrabrasilis.dpi.inpe.br/downloads/`) and OGC WMS/WFS/WCS/CSW services (exact WFS endpoint not directly confirmed this pass — check `https://terrabrasilis.dpi.inpe.br/en/service-channels/`). |
| **Auth** | None — open download. |
| **Licence / redistribution** | TerraBrasilis's own FAQ states: *"This work is licensed with a Creative Commons Attribution-ShareAlike 4.0 International License"* (`https://terrabrasilis.dpi.inpe.br/en/faq/`, fetched directly — the strongest primary-source licence statement found in this whole register). **Unconfirmed whether this covers the raw PRODES vector geodata or only the TerraBrasilis site/report content.** If it does cover the geodata, CC-BY-SA explicitly permits commercial use but imposes ShareAlike on *adaptations* — see the narrower legal question in V-28 about whether an overlay-and-summarise use pattern (report "2.3 ha overlap with PRODES 2024, dataset version X" — not redistributing the polygon) even counts as a ShareAlike-triggering adaptation. |
| **Rate limits** | None documented. |
| **Update frequency** | Annual. Preliminary/estimated data ~December; consolidated/final data in H1 of the following year. |
| **Spatial/temporal resolution** | **Minimum mapping unit 6.25 ha**, ~30 m (Landsat-class) pixel, confirmed via TerraBrasilis GeoNetwork metadata. Time series to 1988. |
| **Known reliability problems** | Generally treated as the reference-grade product other layers (DETER, CAR) are checked against, not the reverse. No INPE-published omission/commission error rate was located this pass — worth a follow-up before stating a confidence figure in any dossier. |
| **Fallback** | `deter` for near-real-time signal pending PRODES's annual consolidation; `hansen_gfc` as an independent cross-check. |

**The year convention (V-21), now partially resolved:** the Amazônia PRODES year runs **1 August to 31 July**, confirmed from an INPE technical-note paraphrase — "PRODES year 2018" means clearing detected 01/08/2017–31/07/2018, **not calendar 2018**. This is not a calendar year, and the existing §4.4.1 ambiguity handling (year-only + `event_year = 2020` → `warning`, never silently cleared) is the correct response to it. **Still open:** whether Cerrado and the other biomes use the same Aug–Jul window — see `prodes_outros_biomas` below and V-30.

### 5.3.2 `prodes_outros_biomas` — PRODES Cerrado / Pantanal / Pampa / Mata Atlântica / Caatinga ("PRODES Brasil")

Same platform, same licence question as `prodes_amazonia`. Modelled as a separate `data_source` row because its year convention is a **distinct open question**, not an assumed match to Amazônia's.

| | |
|---|---|
| **Update frequency** | Cerrado monitored since 2018; the other four biomes ("PRODES Brasil") since 2022. Annual cadence, exact release timing not separately confirmed. |
| **Spatial/temporal resolution** | Not separately confirmed this pass — do not assume the 6.25 ha Amazônia MMU applies uniformly; check the specific biome's technical note. |
| **Known reliability problems** | Same self-declared caveats as Amazônia PRODES do not apply here (this is remote-sensing-derived, not self-declared) — no specific issues found this pass beyond the shared licence-scope question. |

`[VERIFY: whether Cerrado/Caatinga/Pantanal/Pampa/Mata Atlântica PRODES uses the same Aug–Jul window as Amazônia, or a calendar-year window. V-30. Given this project's coffee/cocoa focus likely touches Mata Atlântica and Cerrado as much as or more than Amazônia, this is not a low-priority item — resolve before writing any cut-off comparison logic that assumes Amazônia's convention generalises.]`

### 5.3.3 `deter` — DETER-B

| | |
|---|---|
| **Access method** | Same TerraBrasilis platform; WFS explicitly confirmed to exist for DETER. Program page mirrored at `https://www.gov.br/inpe/pt-br/area-conhecimento/unidade-amazonia/projetos-e-pesquisas/deter`. |
| **Auth** | None. |
| **Licence / redistribution** | Same TerraBrasilis-wide CC-BY-SA statement, same scope caveat as PRODES — V-28 covers both. |
| **Rate limits** | None documented. |
| **Update frequency** | Near-daily, sent to IBAMA daily. **Confirmed 5-day lag** between detection and public availability, per INPE's own DETER page — a materially important operational detail for anything treating DETER as "current." |
| **Spatial/temporal resolution** | **Contested — do not hardcode.** Multiple secondary sources state ~3 ha minimum mapping area (using CBERS-4/4A WFI and AWiFS/IRS, 56–64 m pixel, 5-day repeat). The one page fetched directly states public alerts are distributed at a 6.25 ha minimum — identical to PRODES's figure, which may reflect deliberate harmonisation of the *publicly distributed* threshold with PRODES rather than the system's actual detection floor (stated elsewhere as closer to 1 ha for the internal, IBAMA-facing feed). |
| **Known reliability problems** | **INPE's own stated caveat, not third-party criticism**: DETER-B is "an expedited alert system developed methodologically to support inspection," and its figures "should not be understood as [a] monthly deforestation rate" — only PRODES is the rate-of-record. **Design implication for §4.4**: DETER alerts should be treated as a signal requiring investigation, not as standalone proof of deforestation — which is already how the existing verdict table treats "any `warning` finding" (rule 8, → `needs_review`), so no change needed there, just confirmation the existing design was right for the right reason. |
| **Fallback** | `prodes_amazonia` / `prodes_outros_biomas` as the adjudicating annual layer; DETER is supplementary signal only. |

`[VERIFY: DETER's actual minimum mapping unit from INPE's DETER-B nota técnica directly — do not write an acceptance criterion against either the 3 ha or 6.25 ha figure until this resolves. V-29.]`

### 5.3.4 `mapbiomas_brasil` — MapBiomas Brasil (national land use/land cover collection)

| | |
|---|---|
| **Access method** | Bulk GeoTIFF download + territory-clipping tool at `https://brasil.mapbiomas.org/en/downloads/` (upload an AOI shapefile, receive a clipped raster + area statistics). Also published as public Google Earth Engine assets (`projects/mapbiomas-public/...`). **No shapefile output** — MapBiomas states vectorisation is "extremely costly and impractical" at national scale. No documented REST/bulk API beyond the portal and GEE. |
| **Auth** | Direct download: none apparent. GEE asset access: Google/GEE account required. |
| **Licence / redistribution** | **CC-BY 4.0, confirmed directly, commercial use named explicitly.** `https://brasil.mapbiomas.org/en/termos-de-uso/`: *"The MapBiomas data are public, open and free under Creative Commons CC-BY 4.0 license."* Independently confirmed at `https://brasil.mapbiomas.org/en/perguntas-frequentes/`: *"MapBiomas data is public, open and free, including for commercial use, under a Creative Commons license CC-BY."* Mandated attribution string: "MapBiomas – Collection [version] … accessed on [date] through the link: [LINK]." Brand/logo use is restricted to non-commercial reference only — the data licence and the trademark are separate. |
| **Rate limits** | None documented. |
| **Update frequency** | Annual. Collection 10 (1985–2024) released 13 August 2025, roughly 8 months after the covered year closes. Collection 11 not yet confirmed released as of this research. |
| **Spatial/temporal resolution** | 30 m (Landsat-based). Coverage 1985–2024 (Collection 10). No stated minimum mapping unit — constrained by pixel size, not a separate MMU threshold. |
| **Known reliability problems** | Collection 9 accuracy assessment: Level 1 classes 93.1% mean global accuracy (6.1% allocation, 0.8% area disagreement); Level 2 classes 89.8% (7.2% allocation, 2.9% area disagreement). Documented class confusion: pasture↔savanna transitions overestimated; wetland/grassland spectral confusion with pasture/agriculture/water; **coffee and silviculture are collapsed into a single "perennial crops" class** — the product cannot distinguish them from each other. A 2025 peer-reviewed reassessment reports spurious temporal class-flip noise ~4.6× more frequent than in reference data. |
| **Fallback** | None for national LULC at this licence clarity and price point; `hansen_gfc` covers tree-cover-loss specifically as a cross-check. |

**Design decision, not just a research finding:** do **not** ingest the separate `MapBiomas Amazonia` sub-product (amazonia.mapbiomas.org). It is licensed **CC-BY-SA**, not CC-BY, and whether ShareAlike propagates to a paid derivative is unconfirmed. Since `mapbiomas_brasil` already covers the Amazon biome nationally under an unambiguous CC-BY licence, there is no reason to take on a murkier licence for the same ground. This is the kind of avoidable landmine the register exists to catch — logged as D-25.

### 5.3.5 `mapbiomas_alerta` — MapBiomas Alerta

| | |
|---|---|
| **Access method** | Web platform `https://plataforma.alerta.mapbiomas.org/` plus a documented API (`https://plataforma.alerta.mapbiomas.org/api`) — query by alert code, date, size, territory, class, bbox, and bulk report download. |
| **Auth** | Email/password login required for API bearer token. |
| **Licence / redistribution** | **CC-BY, confirmed directly**: `https://alerta.mapbiomas.org/en/termos-de-uso` — *"MapBiomas data is public, open, and free to use under a Creative Commons license CC-BY."* |
| **Rate limits** | Not found in what was retrievable without an authenticated session — `[VERIFY: check plataforma.alerta.mapbiomas.org/api docs directly, logged in]`. |
| **Update frequency** | New validated alerts weekly; underlying ingestion monthly, except DETER-sourced alerts at 15-day cadence. |
| **Spatial/temporal resolution** | Source resolution 10–60 m depending on the feeder detection system. **Minimum polygon size for publication is 0.3 ha, but this is a best case, not a floor** — it varies by which underlying system fed the alert: DETER Amazon (6.25 ha MMU) vs. DETER Cerrado (~1 ha) vs. Sentinel-2-fed systems like SAD Cerrado (10 m, finer). Effective smallholder-plot detection is materially worse in the Amazon than the 0.3 ha headline figure implies. |
| **Known reliability problems** | See above — the published MMU is a function of the weakest link in the feeder chain, not a uniform sensor floor. Relevant to the smallholder-detection caveat that must appear in dossiers (V-07). |
| **Fallback** | `deter` directly, at coarser latency but the same underlying feed for the Amazon case. |

### 5.3.6 `hansen_gfc` — Hansen Global Forest Change (UMD)

| | |
|---|---|
| **Access method** | Bulk GeoTIFF tile download (10°×10° tiles), `https://earthenginepartners.appspot.com/science-2013-global-forest/download_v1.7.html` and versioned successors, **and** as a public Google Earth Engine asset (current: `UMD/hansen/global_forest_change_2025_v1_13`, 2000–2025). |
| **Auth** | Direct tile download: none (static file host). GEE asset access: Google/GEE account + registered project. |
| **Licence / redistribution** | **CC-BY 4.0, confirmed on both the download page and the GEE catalog entry.** No ShareAlike. Explicitly permits commercial use, subject to attribution and required citation (Hansen et al. 2013, *Science* 342:850–53; display credit "Source: Hansen/UMD/Google/USGS/NASA"). |
| **Rate limits** | None on direct tile download. GEE compute quotas apply only if accessed via GEE — see below. |
| **Update frequency** | Annual. v1.12 (2000–2024) ~June 2025; v1.13 (2000–2025) is current in the GEE catalog, v1.12 deprecated. |
| **Spatial/temporal resolution** | 30.92 m/pixel (stated precisely by Google's catalog, not a round 30 m). Coverage 2000–2025 (v1.13). |
| **Known reliability problems** | Documented weakness at smallholder scale: commission/omission error rises sharply under ~2 ha disturbance size; one independent Sub-Saharan Africa validation found ~48% false-negative rate attributed to smallholder-scale patterns. Does not detect sparse/scattered agroforestry trees, not tuned to degradation. One industry source (nadar.earth) argues Hansen/GFW-based products specifically are not suited to EUDR compliance at smallholder cocoa/coffee/rubber scale — directly relevant to this platform's target users and worth reading in full before writing any acceptance criterion that leans on Hansen for smallholder-scale detection. |
| **Fallback** | `mapbiomas_brasil` for the same ground, cross-validate rather than pick one. |

**Architecture note, not a licence finding, but load-bearing for how this source gets used:** Hansen's own licence is clean (CC-BY 4.0, no ShareAlike). The complication is a *separate* obligation layered on top **only if accessed via Google Earth Engine's compute service**:

- GEE's ToS (`https://earthengine.google.com/terms/`) restrict the free tier to "Non-Commercial Activities," explicitly excluding "using the Services to sell a product or service" or "charging or receiving a fee for … data created by use of the Services." No carve-out applies to this business.
- "Unpaid commercial use of Earth Engine is not allowed by our terms of service" (`developers.google.com/earth-engine/guides/transition_to_commercial`) — commercial use requires a paid GCP billing account and a registered commercial Earth Engine project.
- Commercial pricing (Limited/Basic/Professional/Premium tiers, `cloud.google.com/earth-engine/pricing`) could not be fully rendered from the primary source this pass; a secondary estimate (unconfirmed, treat as directional only) put a Professional plan around $2,000/month flat plus metered EECU-hour and storage charges.

**Since the raw Hansen tiles are separately downloadable with zero GEE dependency, and this project's stack already commits to pushing geospatial work into PostGIS/GDAL rather than a third-party compute service (D-13), the default and only-for-v0 path is bulk tile download.** GEE compute is not required and should not be used for production ingestion. If GEE is ever used for prototyping/exploration, that triggers the commercial-licensing question above and should stay off the production path — logged as D-23.

### 5.3.7 `jrc_gfc2020` — JRC / EU Forest Observatory, Global Forest Cover 2020

**Not on the original research list — surfaced during research and worth adding, because it turned out to be more relevant than the source that was on the list.** This is the European Commission's own EUDR-facing reference layer, distinct from JRC TMF below.

| | |
|---|---|
| **Access method** | 10°×10° GeoTIFF tiles, WMS, and Google Earth Engine asset (`JRC_GFC2020_V2`/`V3` in the GEE catalog). Portal `https://forobs.jrc.ec.europa.eu/GFC/v1` (v1 now deprecated in favour of v2/v3). |
| **Auth** | None apparent for tile download. |
| **Licence / redistribution** | Copernicus Regulation boilerplate — "provided free of charge, without restriction of use" — but this citation is **not confirmed against the GFC2020-specific page directly** (the data-user's-guide PDF was binary-encoded and unreadable by the fetch tool this pass). No explicit commercial-use restriction found. |
| **Rate limits** | None documented. |
| **Update frequency** | Single snapshot pinned to **31 December 2020** — not a time series. This is exactly the EUDR cut-off date, which is precisely why it exists. |
| **Spatial/temporal resolution** | 10 m. Accuracy stated at ~80% in a peer-reviewed comparison (mdpi.com/2072-4292/17/17/3012), with known overestimation of forest cover in fragmented/agroforestry landscapes — a specific, documented weakness for exactly the smallholder coffee/cocoa case this product targets. |
| **Known reliability problems** | See resolution row. Also: multiple secondary sources (LiveEO, Sourcemap, Satelligence) describe the Commission's own position as this layer being a **"non-mandatory, non-exclusive and not legally binding source of information"** for due diligence — supporting, not replacing, operator-level assessment. **The exact primary-source wording has not been confirmed directly** — the official EUDR FAQ page returned empty content on fetch this pass. |
| **Fallback** | `mapbiomas_brasil` + `prodes_amazonia`/`prodes_outros_biomas` remain the primary overlay layers regardless; GFC2020's value is as an EU-recognised cross-check, not a replacement. |

`[VERIFY: pull the exact Commission FAQ wording on GFC2020's non-binding status directly from environment.ec.europa.eu, and confirm the Copernicus licence text from the GFC2020 data-user's-guide PDF specifically, not just the general boilerplate. V-31.]`

**Recommendation:** prioritise clearing `jrc_gfc2020` over `jrc_tmf` below — it is the layer the Commission actually built for this exact regulation, at 10 m (finer than TMF's 30 m), pinned to the exact legal cut-off date. Disclose its official "non-binding, supporting" status in the dossier once used, consistent with C-04's existing disclosure requirement.

### 5.3.8 `jrc_tmf` — JRC Tropical Moist Forest

| | |
|---|---|
| **Access method** | Tile explorer / bulk GeoTIFF download at `https://forobs.jrc.ec.europa.eu/TMF/data`; WMS (visualisation only, not analysis-grade per JRC's own note); GEE asset. |
| **Auth** | None apparent for downloads; unconfirmed for GEE at scale. |
| **Licence / redistribution** | Same Copernicus boilerplate as GFC2020, same lack of TMF-specific confirmation. Citation required: Vancutsem et al., *Science Advances*, DOI 10.1126/sciadv.abe1603. |
| **Rate limits** | None documented. |
| **Update frequency** | Annual, current through 2025. |
| **Spatial/temporal resolution** | 30 m (10 m hybrid beta exists for 2022 only, not general). Coverage 1990–2025 (some layers back to 1982). |
| **Known reliability problems** | None specifically documented this pass beyond the general licence-scope uncertainty. |
| **Fallback** | See `jrc_gfc2020` — for v0, TMF is lower priority. Its main comparative advantage (longer time series back to 1990) is not needed for a system whose legally relevant cut-off is a single date, 31 Dec 2020. |

Given the discovery of `jrc_gfc2020`, **deprioritise ingesting TMF for v0** — it answers a question (long-run forest change trajectory) the product doesn't currently need to answer, at coarser resolution than the purpose-built alternative.

---

## 5.4 Legality layers

### 5.4.1 `ibama_embargos` — IBAMA áreas embargadas

| | |
|---|---|
| **Access method** | Bulk shapefile: `https://pamgia.ibama.gov.br/geoservicos/arquivos/adm_embargo_ibama_a.shp.zip`. **Two overlapping CKAN datasets exist**: "Termos de Embargo" (`dadosabertos.ibama.gov.br/dataset/termos-de-embargo`, SHP-ZIP) and "Fiscalização - termo de embargo" (`dadosabertos.ibama.gov.br/dataset/fiscalizacao-termo-de-embargo`, CSV/XML/JSON, split into embargo terms + items + coordinates + judicial-decision status + attribute change history — richer schema). Public consultation UI (not bulk): `https://servicos.ibama.gov.br/ctf/publico/areasembargadas/`. |
| **Auth** | None apparent for either bulk dataset. |
| **Licence / redistribution** | **The two datasets carry different stated licences.** "Termos de Embargo" is tagged **ODbL** (Open Data Commons Open Database License — a named, well-understood licence that permits commercial use and redistribution with attribution and share-alike on the *database*). "Fiscalização - termo de embargo" is tagged **"Outra (Aberta)"** ("Other (Open)") — vaguer, terms not directly confirmed. |
| **Rate limits** | Not documented. |
| **Update frequency** | **Inconsistent between the two datasets** — "Fiscalização" states daily updates from enforcement-agent submissions (last touched 2025-10-13 per its metadata); "Termos de Embargo" (the ODbL one) shows last update 2024-03-28. The more current dataset has the less-clear licence; the more clearly-licensed one is over a year stale. |
| **Spatial/temporal resolution** | Polygon + point coordinates per embargo record. "Fiscalização" carries a judicial-decisions table tracking suspension/reinstatement (*desembargo*) — the data model supports "lifted" status if the feed is kept current. |
| **Known reliability problems** | **No authoritative source found either confirming or ruling out a lag between an embargo being lifted and the public dataset reflecting it.** This is a real gap, not a resolved non-issue — a TCU audit found general delays in IBAMA's sanctioning-process administration, and a MapBiomas "good practices" guide for remote embargo monitoring implies known verification gaps exist, but neither directly quantifies publication lag for this specific dataset. Given the verdict table treats active embargo as an automatic `non_compliant` trigger (§4.3.4 rule 4), a stale "still embargoed" record is a **false non_compliant risk** — the AC-3.5 concern, but in the opposite direction from where that criterion currently looks (AC-3.5 guards against false accept; this is closer to a false reject, still worth guarding since it costs a customer a shipment wrongly). |
| **Fallback** | None — this is the only public embargo register. |

`[V-24 RESOLVED 2026-08-03: use Dataset A — "Fiscalização - termo de embargo" (CKAN id 4b292c2e-56bb-4639-9ea2-a9b02fea9558). Licence: other-open / isopen:true — no named ShareAlike, commercially usable. Do NOT use Dataset B ("Termos de Embargo", ODbL) — ODbL ShareAlike on the database is incompatible. Ingestion: scheduled CSV/JSON bulk download from dadosabertos.ibama.gov.br, no WFS/REST API. Schema confirmed to include GEOM_AREA_EMBARGADA (WKT polygon), SIT_DESEMBARGO, TIPO_DESEMBARGO (Administrativo/Judicial/Cadastro de PRA), DAT_DESEMBARGO. V-25 still open: no confirmed SLA on publication lag after an embargo is administratively or judicially lifted. False-reject risk (a plot still showing as embargoed when it has been lifted) remains unquantified — treat active embargo as a flag for manual review, not an automatic non_compliant block, until V-25 is resolved.]`

### 5.4.2 `funai_terras_indigenas` — FUNAI terras indígenas

| | |
|---|---|
| **Access method** | Geoserver WFS/WMS/WCS at `https://geoserver.funai.gov.br/geoserver/` (GetCapabilities confirmed reachable). Bulk download page `https://www.gov.br/funai/pt-br/atuacao/terras-indigenas/geoprocessamento-e-mapas/geprocessamento` — Shapefile, KML, XLSX, CSV, ODS, by state / Legal Amazon / layer. Mirrored on `dados.gov.br`. |
| **Auth** | None apparent. |
| **Licence / redistribution** | Stated verbatim: *"o conteúdo dos arquivos correspondentes a geoprocessamento e mapas poderão ser reproduzidos desde que citada a fonte, excetuando os casos especificados em contrário"* — attribution-only reproduction permission, **not a named standard licence** (not CC, not ODbL). No explicit commercial prohibition, but also no explicit permission for a derivative/republished commercial product — weaker and vaguer than IBAMA's ODbL or MapBiomas's CC-BY. FUNAI disclaims liability for third-party mirrors. |
| **Rate limits** | Not documented. |
| **Update frequency** | Monthly, per FUNAI's Coordenação-Geral de Geoprocessamento (CGGEO). |
| **Spatial/temporal resolution** | Land-status categories span the full recognition pipeline: *Em Estudo* → *Delimitada* → *Declarada* → *Homologada* → *Regularizada*. Which tier(s) should count as a legally binding restriction in the verdict logic is a **legal question, not a data question** — *Em Estudo* boundaries are provisional and politically contested; treating them the same as *Regularizada* would likely overstate the restriction. |
| **Known reliability problems** | None specifically documented this pass. A 2025 FUNAI statement asserting data is "public and accessible" appears to rebut some unidentified criticism — the underlying complaint wasn't traced. |
| **Fallback** | None — FUNAI is the sole authority for indigenous land boundaries. |

`[VERIFY: whether FUNAI's attribution-only clause extends to a paid derivative compliance product or only to as-is reproduction — write to FUNAI CGGEO directly. V-26. Also decide, as a product/legal question rather than a data question: which land-status tiers (of the five above) trigger a legality finding. Not yet decided anywhere in the spec.]`

### 5.4.3 `icmbio_cnuc` — ICMBio / CNUC conservation units

**Highest-priority licence resolution in this entire register** — not because the underlying research is weakest, but because the conflict found is a potential outright block, not a copyleft compliance question.

| | |
|---|---|
| **Access method** | ICMBio hub `https://www.gov.br/icmbio/pt-br/assuntos/dados_geoespaciais`; bulk shapefile via MMA's i3Geo (`mapas.mma.gov.br/i3geo/datadownload.htm`); CNUC portal `https://cnuc.mma.gov.br/map`; MMA CKAN dataset `https://dados.mma.gov.br/dataset/unidadesdeconservacao` (CSV/SHP/XLSX/PDF); WFS/WMS via INDE Geoserver (`geoservicos.inde.gov.br/geoserver/ICMBio/ows`). |
| **Auth** | None apparent. |
| **Licence / redistribution** | **Direct conflict between two sources for the same data.** The ICMBio institutional site states: *"Todo o conteúdo deste site está publicado sob a licença Creative Commons Atribuição-SemDerivações 3.0 Não Adaptada"* — **CC BY-ND 3.0, No Derivatives.** Taken literally, this would prohibit exactly the reconciliation/overlay use case this platform exists to do. The MMA open-data portal — the actual CKAN host of the downloadable CNUC shapefile/CSV — states **CC-BY** (attribution only, commercial + derivative use permitted). My working read is that CC-BY-ND is boilerplate covering the institutional website's editorial content (a common pattern for "all content on this site" clauses) and that MMA's CC-BY governs the actual geodata, since dados.mma.gov.br is the system-of-record CKAN host for the file — **but this is a reading, not a confirmation**, and the stakes of guessing wrong here are the highest in the register. |
| **Rate limits** | Not documented. |
| **Update frequency** | Semi-annual per dados.mma.gov.br (last update seen 2026-04-16 in this research pass). Not stated on the ICMBio institutional page. |
| **Spatial/temporal resolution** | **CRS reported as SAD1969 geographic — not SIRGAS2000.** Per this project's own rule (CRS always stated explicitly), this needs a confirmed reprojection step to EPSG:4674/4326 before any spatial join against CAR polygons, which arrive in SIRGAS2000. This is a new, concrete transformation step not currently in §2's D1/D2 pipeline. |
| **Known reliability problems** | None specifically documented this pass. |
| **Fallback** | None — ICMBio/CNUC is the sole national conservation-unit registry. |

`[VERIFY, before anything else in this register: which licence governs the actual CNUC geodata — check cnuc.mma.gov.br's own terms page directly, and/or get written confirmation from MMA/ICMBio. Do not set commercial_use_ok = true on the "probably the website boilerplate doesn't apply to the data" reading alone. V-23.]`

### 5.4.4 `mte_lista_suja` — MTE Cadastro de Empregadores ("lista suja")

| | |
|---|---|
| **Access method** | Single static PDF: `https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/areas-de-atuacao/cadastro_de_empregadores.pdf`. **Confirmed image-based** (JPEG-encoded content streams, no extractable text layer) — not machine-readable without OCR. A third-party structured mirror exists (Base dos Dados) of **unconfirmed fidelity, licence, and update cadence**. |
| **Auth** | None to view/download the PDF. |
| **Licence / redistribution** | No dataset-specific licence text found. Falls back to the same general federal open-data decree (8.777/2016) as SICAR and IBGE — reasoned to be attribution-only reuse, not confirmed. |
| **Rate limits** | N/A — static file. |
| **Update frequency** | **Confirmed semi-annual** (April/October cycles), each entry retained for a **fixed two-year period** then delisted regardless of case status — confirmed by the April 2026 release simultaneously adding 169 employers and removing 225 that hit the two-year mark. |
| **Spatial/temporal resolution** | N/A — tabular, not spatial. CPF for individuals, CNPJ for companies, both present and distinguished in release breakdowns. No documented guidance on consolidating multiple CNPJs under one corporate group. |
| **Known reliability problems** | **Substantive, not cosmetic.** Publication was suspended December 2014–March 2017 by an STF injunction (ADI 5.209), reinstated under Portaria Interministerial 4/2016, and declared constitutional by the STF in 2020 as an active-transparency measure (Lei 12.527/2011), not a sanction. Currently governed by Portaria Interministerial MTE/MDHC/MIR 18/2024. **More importantly for verdict-rule design**: press sources document instances of entities being removed from the list "based on political evaluation" outside the stated due-process path (two-level administrative defence, final unappealable decision), including one case (a major automaker) added and then removed via judicial decision. **List membership has demonstrated mutability for reasons other than the stated adjudicative process.** |
| **Fallback** | The Base dos Dados structured mirror, if its provenance/licence can be confirmed — otherwise OCR of the official PDF. |

`[VERIFY: dataset-specific licence statement — check Instrução Normativa GM/MTE 7/2024's full text and any dados.gov.br catalog entry. V-34. Also verify Base dos Dados' schema/licence/update fidelity before treating it as an ingestion source. V-33.]`

**Design flag, separate from the licence question:** §4.3.4 rule 6 currently maps *lista suja* membership directly to `non_compliant`. Given the documented non-adjudicative-removal instances above, that rule deserves reconsideration — treating membership as `needs_review` (human confirms against the current, dated release) rather than an automatic hard-fail would be more defensible, at the cost of removing one of the few fully-automatable legality checks. **This is a product/legal decision, not a data question, and it isn't made here** — logged as D-22 for whoever owns §4 next.

---

## 5.5 Reference / join data

### 5.5.1 `ibge_municipios` — IBGE município codes and malha municipal

Not a legality or risk layer — this is structural reference data used to join SICAR/CAR extracts (which carry `municipio_ibge`, §2's `car_record.municipio_ibge`) to a canonical table. Included as a `data_source` row for version-pinning consistency with everything else in the reproducibility chain (§3.10's determinism requirement doesn't care whether a source is a risk layer or a join table), not because I11's commercial-use gate is safety-critical here.

| | |
|---|---|
| **Access method** | REST API: `https://servicodados.ibge.gov.br/api/v3/malhas/municipios/{id}` (also `/estados/`, etc.), returns SVG/GeoJSON/TopoJSON, docs at `servicodados.ibge.gov.br/api/docs/malhas?versao=3`. Bulk shapefile: `ibge.gov.br/geociencias/organizacao-do-territorio/malhas-territoriais/15774-malhas.html`, FTP mirror at `geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_municipais/`, yearly releases. |
| **Auth** | None. |
| **Licence / redistribution** | IBGE's own citation guidance: content is "de domínio público," conditioned on citing IBGE as source — consistent with the same Decreto 8.777/2016 default as SICAR and the lista suja. The actual Termos de Uso page could not be fetched directly this pass (403). |
| **Rate limits** | Not documented for the API. |
| **Update frequency** | **Codes: extremely stable** — Brazil has had 5,570 municípios since 2013 (last new-municipality batch). Boundary geometry revised periodically, not on a fixed annual schedule (releases found for 2015/2017/2018/2019/2020/2022). |
| **Spatial/temporal resolution** | 7-digit IBGE code is the join key (e.g., Mojuí dos Campos, PA = `1504752`). |
| **Known reliability problems** | IBGE's own acknowledged limitation: the malha represents a best-effort rendering given "legislação desatualizada, omissões legais, aproximações, litígios e carência de insumos cartográficos atualizados" — boundaries defined by old imprecise hydrographic references (*talvegue*, *sobe/desce o rio*) are genuinely hard to materialise exactly. **IBGE is explicitly not the legally empowered body for demarcating municipal limits** — contested/litigated boundaries are an IBGE-acknowledged edge case, directly relevant to the CAR-to-município join. |
| **Fallback** | None needed — IBGE is the canonical source for this reference data by definition. |

`[VERIFY: a discrepancy surfaced between "5,570 municípios since 2013" (IBGE's own 2013 press release) and a secondary claim of "5,573 as of 2025" — confirm the current count directly from the API metadata before hardcoding either figure anywhere, e.g. a coverage-percentage stat in future marketing copy. V-35. Low priority, not blocking.]`

---

## 5.6 The EUDR country risk classification (context, not a `data_source` row)

Not a dataset the platform ingests, but a fact that scopes how much due diligence depth is legally required — relevant enough to resolve here since it was researched alongside everything else.

Brazil is classified **`standard risk`** under Regulation (EU) 2023/1115 Article 29, per **Commission Implementing Regulation (EU) 2025/1093** (22 May 2025) — the Commission's first country-benchmarking list. All countries defaulted to `standard` on the regulation's entry into force; the Commission missed its original 30 December 2024 deadline for a differentiated list. Brazil was **not** placed in the `high risk` tier despite some commentator surprise given its deforestation history (noted explicitly as a contested outcome in one legal-commentary source).

**Confidence: high but not primary-source-confirmed.** Both supporting citations (CMS Law, Preferred by Nature) are legal-commentary secondary sources; the EUR-Lex annex text itself returned empty on fetch this pass. This updates V-18 to a much narrower remaining question.

`[VERIFY: pull the actual annex from eur-lex.europa.eu/eli/reg_impl/2025/1093/oj/eng (or the PDF fallback) and confirm Brazil's specific line item directly, before this fact scopes any due-diligence-depth decision in a customer-facing artefact. Also check Art. 29(6) or later Commission communications for a review/revision schedule — no next-review date was found this pass. Updates V-18.]`

---

## 5.7 Seed data for `data_source`

Reflects §5.1–5.6. `commercial_use_ok` is `true` only where a source's own terms page names commercial use explicitly; everywhere else it is `NULL` by design, per I11. `mmu_ha` is `NULL` where contested (DETER) or not separately confirmed (PRODES non-Amazônia biomes) rather than guessed.

```sql
INSERT INTO data_source (key, display_name, authority, licence, licence_url, commercial_use_ok, spatial_res_m, mmu_ha, notes) VALUES

('sicar', 'SICAR / CAR', 'Serviço Florestal Brasileiro', 'No dataset-specific licence found; general federal open-data decree (8.777/2016) applies by default', 'https://www.car.gov.br/', NULL, NULL, NULL,
 'V-27. Self-declared, unverified at intake — reconciliation input, never ground truth.'),

('prodes_amazonia', 'PRODES Amazônia', 'INPE', 'CC-BY-SA 4.0 (site-wide TerraBrasilis statement; scope over raw geodata unconfirmed)', 'https://terrabrasilis.dpi.inpe.br/en/faq/', NULL, 30, 6.250,
 'V-28. Year convention Aug-Jul confirmed (was V-21, now resolved for this biome).'),

('prodes_outros_biomas', 'PRODES Cerrado/Pantanal/Pampa/Mata Atlântica/Caatinga ("PRODES Brasil")', 'INPE', 'CC-BY-SA 4.0 (same site-wide statement, same scope caveat)', 'https://terrabrasilis.dpi.inpe.br/en/faq/', NULL, NULL, NULL,
 'V-28, V-30. Year convention NOT confirmed to match Amazonia''s Aug-Jul window — do not assume.'),

('deter', 'DETER-B', 'INPE', 'CC-BY-SA 4.0 (same site-wide statement, same scope caveat)', 'https://terrabrasilis.dpi.inpe.br/en/faq/', NULL, 60, NULL,
 'V-28, V-29. MMU contested between 3ha and 6.25ha sources — do not hardcode. 5-day publication lag confirmed. Signal only, never standalone proof (INPE''s own framing).'),

('mapbiomas_brasil', 'MapBiomas Brasil (national LULC collection)', 'MapBiomas', 'CC-BY 4.0', 'https://brasil.mapbiomas.org/en/termos-de-uso/', true, 30, NULL,
 'Commercial use named explicitly in MapBiomas''s own FAQ. Coffee and silviculture collapsed into one class - cannot distinguish. Do not also ingest MapBiomas Amazonia (CC-BY-SA sub-product) - this national collection already covers that ground under a cleaner licence.'),

('mapbiomas_alerta', 'MapBiomas Alerta', 'MapBiomas', 'CC-BY', 'https://alerta.mapbiomas.org/en/termos-de-uso', true, 10, 0.300,
 'MMU is best-case; effective floor depends on the feeder detection system (DETER Amazon 6.25ha vs Cerrado ~1ha vs Sentinel-2-fed ~10m).'),

('hansen_gfc', 'Hansen Global Forest Change (UMD)', 'UMD / Google / USGS / NASA', 'CC-BY 4.0', 'https://earthenginepartners.appspot.com/science-2013-global-forest/download_v1.7.html', true, 30.92, NULL,
 'Conditional on bulk tile download only - never via GEE compute, which carries a separate commercial ToS/fee obligation (D-23). Weak at sub-2ha smallholder scale.'),

('jrc_gfc2020', 'JRC / EU Forest Observatory Global Forest Cover 2020', 'European Commission JRC', 'Copernicus Regulation boilerplate ("free of charge, without restriction"), not confirmed against the GFC2020-specific page', 'https://forobs.jrc.ec.europa.eu/GFC/v1', NULL, 10, NULL,
 'V-31. Commission''s own EUDR-facing layer, pinned to 31 Dec 2020, explicitly non-binding/supporting per secondary sources. Prioritise over jrc_tmf.'),

('jrc_tmf', 'JRC Tropical Moist Forest', 'European Commission JRC', 'Copernicus Regulation boilerplate, not confirmed against the TMF-specific page', 'https://forobs.jrc.ec.europa.eu/TMF/data', NULL, 30, NULL,
 'V-31. Deprioritised for v0 in favour of jrc_gfc2020 - coarser resolution, answers a question (long time series) v0 does not need.'),

('ibama_embargos', 'IBAMA áreas embargadas', 'IBAMA', 'other-open (Outra (Aberta), isopen:true)', 'https://dadosabertos.ibama.gov.br/dataset/fiscalizacao-termo-de-embargo', true, NULL, NULL,
 'V-24 resolved 2026-08-03: Dataset A (fiscalizacao-termo-de-embargo, CKAN 4b292c2e) selected. Licence other-open, no ShareAlike. CSV/JSON bulk download, daily cadence claimed. Schema includes GEOM_AREA_EMBARGADA (WKT), judicial-lifting status fields. V-25 open: publication lag after embargo lift unconfirmed — treat embargo flag as manual-review trigger, not automatic non_compliant, until resolved.'),

('funai_terras_indigenas', 'FUNAI terras indígenas', 'FUNAI', 'Attribution-only reproduction clause, not a named standard licence', 'https://www.gov.br/funai/pt-br/atuacao/terras-indigenas/geoprocessamento-e-mapas/geprocessamento', NULL, NULL, NULL,
 'V-26. Which land-status tier (Em Estudo through Regularizada) should trigger a legality finding is an undecided product/legal question.'),

('icmbio_cnuc', 'ICMBio / CNUC conservation units', 'ICMBio / MMA', 'Conflicting: CC-BY-ND 3.0 on the ICMBio institutional site, CC-BY on the MMA data-host CKAN page', 'https://dados.mma.gov.br/dataset/unidadesdeconservacao', NULL, NULL, NULL,
 'V-23. Highest-priority resolution in this register - ND would be an outright block, not a copyleft question. CRS is SAD1969, needs confirmed reprojection to SIRGAS2000/EPSG:4674 before any join.'),

('mte_lista_suja', 'MTE Cadastro de Empregadores ("lista suja")', 'Ministério do Trabalho e Emprego', 'No dataset-specific licence found; general federal open-data decree (8.777/2016) applies by default', 'https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/areas-de-atuacao/cadastro_de_empregadores.pdf', NULL, NULL, NULL,
 'V-33, V-34. Source PDF is image-based, not text-extractable - needs OCR or a verified structured mirror. See D-22: verdict rule (§4.3.4 rule 6) may need to change from automatic non_compliant to needs_review given documented non-adjudicative removals.'),

('ibge_municipios', 'IBGE município codes and malha municipal', 'IBGE', 'Public domain with attribution, per general federal open-data policy', 'https://servicodados.ibge.gov.br/api/docs/malhas?versao=3', true, NULL, NULL,
 'V-27, V-35. Reference/join data, not a legality layer - lower stakes. Municipality count discrepancy (5,570 vs 5,573) unresolved, low priority.');
```

---

## 5.8 What this does and does not resolve

**C-06 moves from `open` to `in progress`.** Three sources now have a defensible `commercial_use_ok = true` with a citation (`mapbiomas_brasil`, `mapbiomas_alerta`, `hansen_gfc` conditional on bulk download), one more is provisionally reasonable (`ibge_municipios`, low stakes). Everything else remains `NULL`, but every `NULL` now has a named, specific, addressable blocker instead of being unresolved-by-neglect. **No dossier can legitimately be generated yet** — I11 still blocks on the risk-layer sources (`prodes_*`, `deter`, `ibama_embargos`, `funai_terras_indigenas`, `icmbio_cnuc`) that a real verdict depends on, and `icmbio_cnuc` in particular needs resolving before anything else, since a No-Derivatives reading would be an outright block rather than a licence-compliance task.

**V-04 is substantially discharged** by this section — replaced by the more specific V-23 through V-35 below, each pointing at a concrete next action rather than a generic "check the licence."

**Next actions, roughly in priority order:**
1. Resolve `icmbio_cnuc`'s CC-BY-ND-vs-CC-BY conflict (V-23) — highest stakes, cheapest to resolve (one email to MMA/ICMBio or a direct read of cnuc.mma.gov.br's terms page).
2. Get a cheap Brazilian IP-law read on whether an overlay-and-summarise use pattern triggers CC-BY-SA's ShareAlike obligation at all (V-28) — this one question, if it resolves favourably as suspected, likely clears `prodes_amazonia`, `prodes_outros_biomas`, and `deter` all at once.
3. Pick IBAMA's system-of-record dataset and confirm its licence (V-24).
4. Confirm SICAR's applicable terms directly from SFB (V-27) — this blocks the ingest stage, not just dossier generation, so it's more urgent operationally than its licence-risk ranking alone suggests.
5. Everything else in §5.1's table, roughly in the order listed.

New deferred-register entries from this section are logged in `90-deferred-register.md`: **V-23 through V-35**, and **D-22, D-23, D-25**.
