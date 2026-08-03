# 12. Open questions

This section collects questions that are **genuinely unanswerable from a desk** — they require a phone call, a discovery session, legal counsel, or a primary-source document that was unreachable during research. They are distinct from the deferred register: items in the register have a known shape (a specific V-xx or D-xx entry); items here have an unclear enough shape that the right next action is a question, not an action.

When a question is answered, it either closes into a register entry, updates a spec section, or is deleted with a note. It does not stay here indefinitely.

---

## 12.1 Regulatory questions

**Q1. ~~Is there any pending simplification or de minimis amendment to the 4 ha geolocation rule?~~ CLOSED 2026-08-03.**

The answer is no. The Commission's May 2026 simplification review (COM(2026)191) and the accompanying delegated act (adopted 13 July 2026, EC press release IP/26/941) do not alter the 4 ha polygon threshold. The review was delivered as required by Art. 34(1a) of the amended Regulation. The key structural finding: all four instruments in the simplification package (report, guidance, delegated act on product scope, implementing act on the IS) sit *below* Regulation (EU) 2023/1115 in the legal hierarchy — the Regulation itself was not reopened. The 4 ha rule in Art. 2(28) is unchanged.

The guidance document (May 2026, now adopted in all EU languages) does add clarification on *geolocation modalities* — point versus polygon, plot size thresholds, and accuracy expectations — which is useful for the mobile application specification (§6). That guidance is non-binding on the threshold itself but operationally important for UX. Consider noting in §6 and §7 that accuracy expectations are now documented in official guidance.

This question is closed. V-01 in the deferred register remains correct.

**Q2. What is the exact enforcement posture of the first EU member states to announce compliance checks?**

*Updated context:* EUDR applies from 30 December 2026 (large/medium operators, Regulation EU 2025/2650) — 5 months away. Member states are still setting up competent authority frameworks. The July 2026 simplification package (IP/26/941) introduced a mandatory contingency plan for Information System unavailability, suggesting enforcement will not begin on zero-notice. The question remains open but is now more specific: which member states have named their competent authorities under Art. 14, and what is the publicly announced enforcement approach (risk-based inspections vs. blanket checks)? Germany and France remain the most active in pre-application policy discussions. A cooperative's EU buyer in Hamburg faces a different practical risk profile than one in Lisbon, and the answer shapes how Lastro should frame urgency to different segments.

**Q3. ~~Does an EU subsidiary of a Brazilian exporter that acts as importer of record trigger operator obligations back to the parent?~~ SUBSTANTIALLY CLOSED 2026-08-03 (residual legal-opinion element remains).**

Under Regulation (EU) 2025/2650, Art. 2(15) defines "operator" as *"any person who, in the course of a commercial activity, places relevant products on the EU market for the first time or exports them."* "Placing on the market for the first time" is the critical phrase: it means **the EU-established entity that clears customs and first makes the product available on the EU market is the operator** — not the Brazilian exporter. An EU subsidiary of a Brazilian parent that acts as importer of record is therefore the operator under EU law. The Brazilian parent is not an EU operator; its exposure is contractual (the supply agreement with its EU subsidiary will need representations and warranties about EUDR compliance of the upstream supply chain).

Practical consequences for Lastro:
1. The product should be positioned as the Brazilian cooperative's system of record that produces the evidence pack the EU subsidiary (the operator) needs in order to file its DDS.
2. If a Brazilian exporter with an EU subsidiary contacts Lastro asking to "submit their DDS", they are confused about who the operator is. The sales conversation should clarify that their Hamburg or Amsterdam office files the DDS; Lastro produces the proof that the DDS references.
3. The "first-operator" model (new Art. 4 under 2025/2650) means that *if* the EU subsidiary has already filed a DDS for a shipment, all further downstream buyers of that shipment are not required to file their own DDS — they just reference the first operator's statement.

*Residual open element (V-03 still technically open):* Whether a Brazilian exporter who ships directly to an EU buyer without an EU subsidiary — where the EU buyer is the operator — creates an implicit obligation on the Brazilian exporter to provide EUDR-compliant data, and what happens contractually if the Brazilian exporter refuses. This is a contract/commercial law question, not a regulatory interpretation question. It does not change the product design but affects the sales framing for Brazilian exporters who do not have EU subsidiaries.

---

## 12.2 Data and licence questions

**Q4. Is PRODES/DETER's overlay-and-summarise use a ShareAlike-triggering adaptation?**

V-28 in the register. Restated here because it is the single highest-value unresolved legal question for the product: if overlay-and-summarise does not trigger ShareAlike, three sources (PRODES Amazônia, PRODES outros biomas, DETER-B) move to `commercial_use_ok = true` and the dossier becomes significantly stronger. A single 1–2 hour consultation with a Brazilian IP lawyer familiar with CC licences is the right path. Ask specifically: does Art. 12(a) of CC-BY-SA 4.0's definition of "Adapted Material" cover the use case of "querying a PostGIS table of PRODES polygons for their overlap with a third-party input polygon, then reporting the overlap area in a commercial compliance report, without redistributing the PRODES polygons themselves?"

**Q5. What is the INPE BiomasBR licence for raw PRODES data downloaded from TerraBrasilis?**

*Partially answered 2026-08-03:* BiomasBR is a rebrand/consolidation of INPE's monitoring programmes under a new portal (`data.inpe.br/biomasbr/`), but the data continues to be distributed through TerraBrasilis (`terrabrasilis.dpi.inpe.br`). The BiomasBR portal page itself does not display a licence notice. TerraBrasilis's home page and download sections (fetched 2026-08-03) do not expose a machine-readable licence. The prior assertion of CC-BY-SA 4.0 site-wide came from a TerraBrasilis FAQ — that FAQ page returned a 404 at the previously known URL. **Status: prior CC-BY-SA 4.0 assertion is not contradicted but is also not freshly confirmed.** The rebrand appears to be organisational, not a licence change. Until a primary-source licence confirmation for the 2026 BiomasBR portal is found, PRODES remains treated as CC-BY-SA 4.0 in §5 and the data source register. The V-28 legal consult question (ShareAlike scope) remains the right next action regardless — the licence has not been changed to permissive.

**Q6. ~~Does CONAB's Plataforma Parque Cafeeiro cover cocoa, or only coffee?~~ CLOSED 2026-08-03.**

Coffee only. The platform is named "Parque Cafeeiro" (literally "coffee park"), its URL is `sistemas.conab.gov.br/conab_parque_cafe/`, and all launch coverage (February–March 2026, CONAB + UFMG partnership) confirms it covers exclusively coffee. There is no announced cocoa-equivalent from CONAB or any other federal agency as of this writing. Brazil's cocoa production (primarily Bahia, secondary Pará) does not have a comparable government traceability platform for EUDR purposes. The cocoa ingest path in §4 has no free government competitor.

**Q7. ~~What format does the IBAMA "Fiscalização — termo de embargo" dataset actually deliver for automated ingestion?~~ SUBSTANTIALLY CLOSED 2026-08-03.**

Two distinct IBAMA datasets confirmed via CKAN API (2026-08-03):

**Dataset A — "Fiscalização - termo de embargo"** (CKAN id: `4b292c2e-56bb-4639-9ea2-a9b02fea9558`):
- Formats: CSV, XML, JSON (bulk zip download per resource type), no WFS/REST query API
- Licence: `other-open` (`isopen: true`) — open, but licence is "Other (Open)", not a named Creative Commons or ODbL licence. Usable commercially without ShareAlike risk.
- Frequency: **daily** (per metadata; caveat: the "Last Updated" field refers to metadata, not data — actual cadence unconfirmed empirically)
- Schema includes `GEOM_AREA_EMBARGADA` (polygon as WKT), `SIT_DESEMBARGO`, `TIPO_DESEMBARGO` (Administrativo / Judicial / Cadastro de PRA), `DAT_DESEMBARGO` — **judicial-decision/lifting status is included**
- 24 resources covering main records, items, coordinates, attachments, judicial decisions, legal classification, history

**Dataset B — "Termos de Embargo"** (CKAN id: `5fb52c6b-5fdd-47d3-bca1-36d34f7d7015`):
- Format: Shapefile (SHP-ZIP only), served from `pamgia.ibama.gov.br/geoservicos/`
- Licence: **ODbL** — open but ShareAlike for databases (derived database must also be ODbL)
- Metadata last updated: 2024-03-28 — **stale; may not be maintained**
- 1 resource only; no judicial-decision status fields visible

**Recommendation for V-24:** Use Dataset A for the ingest pipeline. It has the richer schema (including judicial-decision lifting status which Dataset B lacks), an open but non-ShareAlike licence, daily claimed cadence, and CSV/JSON bulk download directly from `dadosabertos.ibama.gov.br`. No WFS or REST API exists for either dataset — the ingestion approach is scheduled bulk download. Dataset B (ODbL Shapefile) should not be used: ODbL ShareAlike applies to the database as a whole, which would require the embargo layer in Lastro's database to be ODbL — commercially incompatible. Update V-24 in the deferred register accordingly.

---

## 12.3 Business and go-to-market questions

**Q8. What do cooperative administrators actually send to EU buyers today, and how long does it take?**

This is the discovery-call question, restated. Five calls, three questions: (1) what does your EU buyer ask you for by name (what document, what data, what format)? (2) how do you currently produce it, and how many hours per shipment? (3) have you lost or been threatened with losing a contract for non-compliance since December 2025? The answers to these questions calibrate pricing, feature priority, and the demo script. Do not write a line of customer-facing code before getting them.

**Q9. Is the Brazilian cooperative's "sindicato rural" or the "federação de cooperativas" the right channel partner, or is it the cooperative's agronomy consultant?**

The GTM section (§11.4) assumes sindicato rural as the channel. The alternative hypothesis is that the agronomy consultant who already visits the cooperative and signs off on CAR submissions is the right influence node — they control the data workflow and have an existing trusted relationship. Answer this by asking, in the discovery calls: "who do you call when you have a question about your CAR registration?"

**Q10. What does a mid-size EU roaster or chocolate maker currently pay for EUDR compliance tooling?**

Before pricing the buyer-view pass-through, know what the buyer already spends. If they are paying €5,000/year to Sourcemap or Satelligence, a €200/year Lastro buyer-view subscription is an easy upsell. If they are paying nothing (using a free trader portal), the buyer-side revenue opportunity is small and the pricing model should focus entirely on the cooperative side.

**Q11. What is the actual update frequency of the CECAFÉ Brazilian Coffee Platform for individual farmer data, and does it resolve CAR polygon discrepancies or just reference the CAR database?**

If CECAFÉ's platform resolves CAR polygon discrepancies (the reconciliation problem), the wedge narrows significantly for coffee. If it only ingests CAR records as-is and does not match them against delivery records, the reconciliation gap remains. Confirm by reviewing CECAFÉ's own technical documentation or by speaking to a cooperative that already uses the platform.

---

## 12.4 Technical questions

**Q12. What is the actual size and geometry quality distribution of a full national SICAR extract?**

V-20 and V-10. The storage forecasting in §3.6 is based on estimates. Before designing the ingest pipeline's chunking and timeout strategy, know: how many polygons, what is the median vertex count, what fraction are invalid geometries, and what is the total uncompressed GeoJSON size? The SFB's own `AnalisaCAR` statistics or a pilot download of one state (e.g. Minas Gerais) would answer this.

**Q13. Does `ST_MakeValid(g, 'method=structure')` behave better than the default linework method for typical CAR bowtie topologies?**

V-22. The question is empirical: run both methods against a sample of 100 known-bowtie CAR polygons (from an F2 fixture) and compare: (a) what fraction return a valid single polygon vs. a GeometryCollection; (b) does either method move boundary points by more than 1 m? The answer directly affects the repair algorithm choice in §4.2.1.

**Q14. What is the EPSG:4674 → EPSG:4326 transform behaviour in PROJ 9.x (bundled with GDAL 3.6.2)?**

V-08. The question is: is the transform a null transform (SIRGAS 2000 and WGS84 are essentially coincident at sub-centimetre precision for most of Brazil) or does PROJ apply a non-null datum shift? Run: `echo "SELECT ST_AsText(ST_Transform(ST_GeomFromText('POINT(-47.9297 -15.7801)', 4674), 4326));"` against the PostGIS container and compare to the WGS84 equivalent. If the coordinates match to 6 decimal places, the transform is a null transform and V-08 closes. If they differ, the offset is documented and the CRS handling in §4.2.1 is updated.

---

*Total open questions: 14 originally. Q1 closed; Q3 substantially closed; Q6 closed; Q7 substantially closed. Remaining open: Q2, Q4, Q5 (partially), Q8–Q14 (10 items). Of those 10, Q8–Q11 require discovery calls; Q12–Q14 require code or data access; Q4–Q5 require legal consult or licence confirmation.*
