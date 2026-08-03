# 1. Product definition and scope

## 1.1 Four challenges to the brief, before anything else

The brief asked me to say directly if an assumption is wrong. Four are, and three of them change scope materially. Read this section before the rest.

---

### Challenge 1 — Your buyer is probably not the legal duty-holder, and that changes the product

Under Regulation (EU) 2023/1115 the **operator** is the natural or legal person who *places the product on the Union market* — i.e. first makes it available in the EU. For a container of green coffee shipped from Santos to Hamburg, the operator is the **EU importer**, not the Brazilian cooperative or exporter. The Brazilian side has **no direct obligation under EUDR at all**. Its obligation is contractual: the EU buyer will not sign the purchase contract without the data.

[VERIFY: Art. 2(15) "operator" and Art. 4(1)–(2) placing-on-market duty. Also check whether a Brazilian exporter with an EU-established subsidiary that acts as importer of record becomes the operator itself — several large Brazilian exporters do have EU entities, and those *are* in scope directly.]

Three consequences:

1. **You are not building a DDS submission tool.** The Due Diligence Statement is filed in the EU's EUDR Information System (relaunched June 2026 with updated API specs per implementing act of 13 July 2026) by an EU-established entity, referencing a DDS reference number and verification number that flow down the chain. Under the "first operator" model introduced by Regulation (EU) 2025/2650, only the *first operator* who places the product on the EU market files a full DDS; downstream operators reference that DDS number. A Brazilian cooperative cannot file one. If you build "submit your DDS here" you have built something your customer cannot legally use. What you build is the **evidence pack and structured data export** that the EU operator's compliance team ingests. [VERIFY: current IS API availability and whether third-party systems can submit on behalf of an operator — there is an API (IS relaunched June 2026 with updated specs), confirm access model and whether a non-EU entity can hold credentials.]

2. **The strongest sales motion may be the reverse one.** The party with legal exposure — fines up to 4% of EU turnover, plus goods seizure — is the EU importer. They are the one who cannot sleep. Selling "we will de-risk your Brazilian supply base" to a mid-size EU roaster or chocolate maker is a sale to someone with budget and fear, in a market with functioning contract law and Stripe. Selling to a Brazilian cooperative is a sale to someone whose motivation is derived and who will ask why their buyer doesn't pay for it. Section 11 will price both. My instinct is the wedge is Brazil-side (you have the language, the network, and the data expertise) but the **expansion revenue is EU-side**, and the product should be built so the EU buyer gets a login from day one.

3. **"Who pays" is genuinely open.** In every commodity chain I would expect this cost to end up pushed onto the origin. But right now, in 2026, large traders are absorbing it and giving suppliers free portals (see Challenge 4). The pricing model has to survive that.

**Recommendation:** keep the Brazilian cooperative as the primary *user and account owner*, but make "share a read-only, cryptographically verifiable dossier link with your EU buyer" a first-class v0 feature, not a v2 export button. That link is both the product's proof of value and its distribution channel.

---

### Challenge 2 — Polygons are not always required, and this halves your hardest problem

The brief states compliance requires geolocation "as full polygons (not centroid points)". That is not what the regulation says.

Article 2(28) defines geolocation, and Article 9(1)(d) requires geolocation of all plots of land where the commodity was produced — **as polygons only where the plot exceeds four hectares**; at or below four hectares a **single latitude/longitude point (six decimal places)** is sufficient. Cattle is handled separately: geolocation of all establishments where the cattle were kept.

[CONFIRMED 2026-08-03: Art. 2(28) of Reg. 2023/1115 as amended reads verbatim: "for plots of land of more than four hectares used for the production of the relevant commodities other than cattle, this shall be provided using polygons with sufficient latitude and longitude points to describe the perimeter of each plot of land." The May 2026 simplification review (COM(2026)191) and delegated act (adopted 13 July 2026) did not alter this threshold. The 4 ha rule is unchanged and load-bearing. V-01 confirmed. The May 2026 guidance document adds clarification on geolocation modalities (point vs. polygon, accuracy expectations) but is non-binding on the threshold itself.]

Why this matters enormously:

- A large share of Brazilian **coffee and cocoa** production is on smallholdings where individual plots fall under 4 ha. [VERIFY with IBGE Censo Agropecuário 2017 and Conab coffee survey — get the actual distribution of plot size, not property size, because a 30 ha property can contain six 3 ha talhões.]
- For every sub-4 ha plot, the field problem collapses from "walk a 3,000-vertex perimeter with GPS drift and self-intersections" to "stand in the plot and record one point". No `ST_MakeValid`, no bowties, no simplification tolerance, no on-device topology validation.
- Your hardest engineering problem (walked-polygon repair) applies to the **minority** of plots by count, though the majority by area.

This does not eliminate polygon work — soy, cattle establishments, and larger coffee/cocoa fazendas all need polygons, and those come from CAR shapefiles anyway. It means **polygon capture in the field is not on the v0 critical path**.

---

### Challenge 3 — v0 should contain zero custom remote sensing

The brief's stage 3 is "per-polygon change detection using MapBiomas, PRODES/DETER, Sentinel-2, Hansen". Building a Sentinel-2 change-detection pipeline — cloud masking, temporal compositing, distinguishing harvest from clearing, calibrating thresholds per biome — is a 4–6 month problem for a specialist team with ground truth. You have 10–12 weeks, alone, part-time.

You also do not need it, because **the authoritative deforestation layers for Brazil are already published as vectors and rasters by institutions an EU auditor recognises**: PRODES and DETER from INPE, MapBiomas and MapBiomas Alerta, Hansen/UMD Global Forest Change, and JRC's Tropical Moist Forest product (which matters because the JRC is the European Commission's own science service — [VERIFY: whether the Commission's EUDR Observatory publishes a recommended reference layer; if it does, that layer is worth more to your customer than anything you compute]).

A pure **vector overlay** in PostGIS against these layers is:
- defensible in an audit ("we used INPE PRODES, the Brazilian federal government's official deforestation monitoring product") in a way that "our in-house NDVI threshold" is not;
- roughly three orders of magnitude cheaper to compute;
- buildable in weeks, not months.

Custom Sentinel-2 work has exactly two legitimate v0 roles, both narrow:
1. **Visual evidence chips** — a before/after true-colour image pair per plot for the dossier, generated by windowed COG reads. This is image *retrieval*, not analysis.
2. **Gap filling for smallholders** — PRODES Amazon has a minimum mapping unit of 6.25 ha and DETER around 3 ha [VERIFY both], so a 2 ha clearing inside a 3 ha coffee plot is invisible to them. That is a real gap, and it is exactly where your product could eventually be differentiated. It is v2, after you have paying customers and ground truth.

**Recommendation:** v0 stage 3 is `ST_Intersects` and `ST_Area` against pinned versions of published layers, plus imagery chips for human eyes. State this to customers as a strength, not an apology.

---

### Challenge 4 — The competitive risk you named is not the real one

The brief dismisses Agrotools, Serasa and Safetrace as enterprise-priced and therefore leaving cooperatives underserved. Correct, but the threat is not them.

The threat is that **large traders give this away**. Volcafe, ECOM, Louis Dreyfus, Olam, Cargill, JDE Peet's and their peers have built or bought supplier-facing traceability portals, and they onboard their supplying cooperatives onto them for free, because the trader is the one carrying the legal risk and it is cheaper to fund the tooling than to lose the supply base. A cooperative that ships 80% of its volume to one trader will use that trader's portal and will not pay you.

[VERIFY: which specific supplier portals are actually live and free for Brazilian coffee/cocoa cooperatives as of 2026. This is a discovery-call question, not a desk-research question — ask the first five cooperatives you speak to "what has your buyer already asked you to log into?" before writing a line of code.]

Where that leaves a real, defensible market:

- Cooperatives and exporters selling to **many small EU buyers** rather than one trader — each buyer has a different portal and a different spreadsheet, and the cooperative needs one internal source of truth that can emit to all of them. This is the wedge. The product's job is "one system of record, N export formats".
- Cooperatives whose buyers' portals **do not solve the origin-side problem**: reconciling members' CAR registrations, resolving overlapping and shifted polygons, and doing mass-balance allocation from delivery receipts to shipped lots. Trader portals generally assume the supplier already knows which polygon belongs to which delivery. That assumption is false, and the gap is your product.
- **Municipal and state-level aggregators** — sindicatos rurais, state federations — that need a portfolio view.

**Recommendation:** position the product as the **origin-side system of record**, explicitly complementary to trader portals, with export adapters as a feature. Do not position it as a competitor to a trader's free portal; you lose that fight on price.

---

### What I am not challenging

The core premise is sound and the timing is right. There is a real, dated, non-optional regulatory forcing function; Brazil is the most exposed origin; the origin-side data really is a mess; and the specific reconciliation problem (captured plot ↔ self-declared CAR polygon, no foreign key) is genuinely unsolved in available tooling. Build it.

---

## 1.2 Problem statement

A Brazilian cooperative or exporter that sells a covered commodity into the EU must, per shipment, be able to hand its EU buyer a defensible answer to three questions:

1. **Where did this specific lot come from?** Not "our members' farms" — the identified plots of land, geolocated to the standard the regulation requires, with the volumes traced from those plots into this container.
2. **Was any of that land deforested or degraded after 31 December 2020?** Answered against recognised data, with the evidence attached, and with the analysis reproducible years later.
3. **Was it produced legally?** Land tenure, environmental licensing, protected-area and indigenous-land overlap, embargo status, and labour compliance under Brazilian law.

Today this is assembled by hand: WhatsApp messages to field technicians, CAR numbers in a spreadsheet, a consultant hired per shipment, screenshots of SICAR pasted into Word. It does not scale past a few dozen producers, it cannot be reproduced under audit, and it silently drops the cases that matter most — the member whose CAR overlaps a neighbour's, the plot with no CAR at all, the delivery that was blended into a lot nobody can now decompose.

**The product is the system of record that makes that answer repeatable, auditable, and cheap per shipment.**

## 1.3 Users and buyer

These are three different people and conflating them is how compliance products get built wrong.

| Persona | Who | What they actually want | What they will not tolerate |
|---|---|---|---|
| **Compliance officer (economic buyer + primary user)** | Cooperative's *gerente de qualidade / responsável técnico*, or exporter's compliance lead. 30–50, agronomist or admin background, competent with spreadsheets, not with GIS. | To stop losing days per shipment. To know *which members are a problem* before the buyer finds out. To not be personally blamed when a shipment is questioned. | A tool that produces ambiguity without telling them what to do about it. A map that is pretty but does not resolve to a yes/no/needs-review per member. |
| **Field agent (highest-volume user, lowest tolerance)** | Cooperative technician or ATER extensionist. Visits 5–15 properties a week. Low-end Android, prepaid data, hours of no signal. | To finish the visit and not come back. | Anything that requires signal, anything that takes more than a few minutes per plot, anything that fails silently and loses a morning's work. |
| **EU buyer (the reason money moves)** | Importer/roaster/manufacturer compliance or sourcing lead. The legal duty-holder. | To receive a dossier they can defend to their competent authority, in a format that maps to their DDS fields. | Anything they have to re-key. Anything without provenance on the underlying data. |

**Economic buyer: the cooperative/exporter. Champion: the compliance officer. Gatekeeper on renewal: the EU buyer's acceptance of the dossier.** If the EU buyer rejects the output once, the account churns regardless of how good the software is. This is why section 8's dossier acceptance testing is not optional polish.

## 1.4 Jobs to be done

Ranked by how much pain relief per unit of build effort — this ranking *is* the v0 scope argument.

| # | Job | Pain today | Build cost | v0? |
|---|---|---|---|---|
| 1 | "Get all my members' land data into one place without re-typing it" | Weeks of manual entry; CAR numbers in spreadsheets with typos | Low — bulk shapefile/CSV ingest + CAR lookup | **Yes** |
| 2 | "Tell me which of my members are a problem" | Not done at all, or done per-shipment in a panic | Low-medium — vector overlay against published layers | **Yes** |
| 3 | "Produce the document my buyer asked for, for this container" | 1–3 days per shipment, by hand | Medium — templating + evidence bundling | **Yes** |
| 4 | "Prove which producers' coffee is in this container" | Fiction, mostly. Mass balance done in a spreadsheet if at all | Medium — delivery→lot DAG with volume conservation | **Yes** (simplified) |
| 5 | "Reconcile the polygon we have with the CAR record that should match it" | Eyeballed in QGIS by a consultant | High — this is the hard problem | **Yes** (the differentiator) |
| 6 | "Capture a plot in the field that has no CAR record" | Paper + WhatsApp | High — offline mobile | **v1** |
| 7 | "Detect clearing that official layers miss" | Nobody does this | Very high | **v2** |
| 8 | "Trace cattle backward through GTAs" | Effectively impossible | Very high, different domain | **v2 / never** |

## 1.5 Scope: v0 / v1 / v2

### v0 — "Sellable in 10–12 weeks"

The test for v0: *can a cooperative with 400 members and no GIS capability produce, in under an hour, a shipment dossier their EU buyer accepts?*

**In scope**

- **Tenancy**: organisation, users, roles (admin / compliance officer / read-only). Postgres RLS isolation.
- **Producer and property registry**: import members from CSV (CPF/CNPJ, name, property name, CAR code). Manual entry as fallback.
- **Bulk geometry ingest**:
  - CAR shapefile / GeoPackage upload (state or município extracts from SICAR public download).
  - Per-property CAR polygon retrieval by CAR code.
  - Generic upload of the cooperative's own polygons (SHP, GeoJSON, KML, GPX).
  - Point-only entry for sub-4 ha plots (lat/lon to six decimals).
- **Geometry pipeline**: validation, repair with type-change detection, canonicalisation to `MultiPolygon` / EPSG:4326, geodesic area, subdivision for indexing, versioning. Full detail in section 4.
- **CAR reconciliation (the differentiator)**: candidate retrieval + multi-metric scoring + ranked candidate set + explicit human review queue. Never an automatic silent match.
- **Risk overlay** against pinned versions of: PRODES, DETER, MapBiomas / MapBiomas Alerta, Hansen GFC, IBAMA embargoed areas, FUNAI indigenous lands, ICMBio/CNUC conservation units, and the MTE *lista suja* (name/CPF match, not spatial). Vector-on-vector, no custom RS.
- **Per-plot verdict**: `compliant` / `needs_review` / `non_compliant`, each with the specific findings that produced it and the exact dataset versions consulted.
- **Chain of custody, simplified**: delivery records (producer → cooperative, volume, date, document reference) → lot → shipment, with volume conservation enforced and yield factors for processing steps. Mass-balance allocation, explicitly labelled as mass balance, not physical segregation.
- **Dossier generation**: per-shipment PDF + machine-readable JSON bundle + evidence files, content-hashed, with a shareable read-only verification link for the EU buyer.
- **Audit log**: append-only, hash-chained.
- **Reproducibility**: every analysis run pins dataset versions, thresholds, and code SHA.
- **Portuguese UI**, English second.

**Explicitly out of v0**

- The mobile app. See non-goals.
- Any Sentinel-2 processing beyond fetching a before/after image chip for the dossier.
- Cattle.
- TRACES NT integration.

### v1 — "The next quarter" (weeks 13–26)

- **Offline-first mobile field app**: point capture, polygon capture by walking or by drawing on a cached satellite basemap, on-device validation, photo evidence, sync with conflict resolution.
- **Sentinel-2 evidence chips at scale**, plus a manual visual-review workflow for `needs_review` plots.
- **Export adapters**: emit to the two or three trader portal formats your first customers actually use (discovered, not guessed).
- **EU buyer accounts**: proper logins, not just share links.
- **Bulk SICAR ingestion** with scheduled refresh and change detection on CAR records.
- **Smallholder aggregation views** — municipality-level portfolio risk.

### v2 — "Only if the business is real"

- Custom smallholder-scale change detection (Sentinel-2, sub-6.25 ha clearings, per-biome calibrated).
- Cattle chain: GTA ingestion, backward tracing through farms.
- Degradation (as distinct from deforestation) — legally required but methodologically contested. [VERIFY: Art. 2(7) definition of forest degradation and what evidence a competent authority actually accepts. This is unsettled and may stay unsettled.]
- Direct TRACES NT submission on behalf of EU-established customers.
- Other origins (Côte d'Ivoire cocoa, Indonesia palm).

## 1.6 Non-goals

Things a reasonable person would expect, that are deliberately not being built. Each with the reason, because "we didn't get to it" and "we chose not to" are different products.

| Non-goal | Why |
|---|---|
| **A mobile app in v0** | The v0 customer's plots are overwhelmingly already registered in CAR. Bulk ingest delivers most of the value; field capture serves the residual. Building a native offline app is 4–6 weeks alone, it is the one thing on the stack you have not shipped before, and it would consume the entire runway. Ship the web product, sell it, then build the app against real field feedback instead of imagined field feedback. |
| **Our own deforestation detection algorithm** | Challenge 3. An in-house threshold is *less* defensible to an auditor than INPE's, costs 100× more to build, and needs ground truth you do not have. |
| **Being the legal filer of the DDS** | Challenge 1 — you are not an EU-established operator and neither is your customer. Producing DDS-ready data is the correct scope boundary. |
| **Legal advice or a compliance guarantee** | You are a data and evidence system. The moment marketing says "guaranteed EUDR compliance" you have taken on liability you cannot insure and made a claim you cannot support, because the determination is the competent authority's. Copy discipline on this is a section-7 deliverable. |
| **Certification (Rainforest Alliance, Fairtrade, organic)** | Adjacent, frequently confused with EUDR by customers, and a completely different audit regime. Say no clearly in sales; revisit only as a data-reuse play. |
| **Carbon accounting / MRV** | Same data, entirely different buyer, different regulation, different sales cycle. It will be suggested to you constantly. It is a second company. |
| **Being a GIS editing tool** | Users will ask to redraw polygons in-app. Provide correction *workflows* (accept/reject/flag a candidate match, re-upload a corrected file), not a vertex editor. QGIS exists and the people who need vertex editing already use it. |
| **Physical segregation traceability** | Coffee and cocoa cooperatives blend. Claiming physically segregated traceability would be false. The product does mass balance and labels it as such. This is an honesty constraint that will cost you a deal at some point; take the cost. |
| **Real-time anything** | Nothing here is real-time. Shipments are planned days ahead; deforestation layers update monthly to annually. Batch and queue everything. |
| **Multi-country at launch** | Brazil's data landscape (CAR, PRODES, MapBiomas, IBAMA) is idiosyncratic. Generalising before you have one country working produces an abstraction that fits nothing. |

## 1.7 What "done" means for v0

A single acceptance scenario, to be executed end-to-end before the product is sold to anyone:

> A cooperative in Sul de Minas with 400 arabica members, exporting two 19.2t containers per month to a German roaster.
>
> 1. Compliance officer uploads a member CSV (400 rows) and the MG state CAR extract for their três municípios.
> 2. System resolves ≥90% of members to at least one CAR candidate; the remainder land in a review queue with a stated reason.
> 3. Officer works the review queue — every item presents a ranked candidate set with a map, similarity scores in plain Portuguese, and a one-click accept/reject.
> 4. System runs the risk overlay across all resolved plots and produces a portfolio view: N compliant, M needs review, K non-compliant, each drillable to the specific finding and source layer.
> 5. Officer records the deliveries composing lot `2026-A-014`, allocates it to a shipment, and generates the dossier.
> 6. The German roaster opens a share link, sees the plot list with geolocation in the regulation's required form, the risk findings with sources and dates, and downloads a JSON bundle whose hashes verify.
>
> Total officer time in steps 1–6, excluding review-queue work: **under 60 minutes**. Review-queue work: **under 4 hours for 400 members, once**, and near zero on subsequent shipments.

Those numbers are the product's promise and section 8 must test them.

## 1.8 Legally required vs commercially desirable

The brief asked for this separation and it is the sharpest tool for cutting scope.

**Legally required** (traceable to a regulation article — the product is worthless without these):
- Geolocation of every production plot, in the required form (polygon >4 ha, point ≤4 ha), tied to the commodity and the quantity. [VERIFY: Art. 9(1)]
- Evidence that the land was not deforested after 2020-12-31, and that wood was not harvested from degraded forest after that date. [VERIFY: Art. 3]
- Evidence of production in accordance with the relevant legislation of the country of production — which explicitly includes land use rights, environmental protection, forest-related rules, third parties' rights, labour rights, human rights protected under international law, FPIC, and tax/anti-corruption/trade rules. [VERIFY: Art. 2(40). This is why the *lista suja* and indigenous-land overlap are in v0 and not a nice-to-have.]
- Retention of documentation and DDS for **five years** from placing on the market. [VERIFY: Art. 11(2)/Art. 12.]
- Risk assessment and, where risk is not negligible, mitigation.

**Commercially desirable** (sells the product, but nobody is fined for lacking it):
- Portfolio dashboards, maps, charts.
- The review queue's ergonomics. (Required for the product to be usable; not required by law.)
- Mobile field capture.
- Trader-portal export adapters.
- Anything about carbon, certification, or yield.

If a week runs short, cut from the second list without discussion, and never from the first.

## 1.9 Riskiest assumption

Not technical. It is: **cooperatives will pay, rather than wait for their trader to hand them a portal for free.**

The de-risking action is not a code spike. It is ten discovery calls before week 4, with one question that matters: *"What has your EU buyer already asked you to do, and what are you currently doing about it?"* Section 10 puts this on the critical path with the same weight as the geometry spike.
