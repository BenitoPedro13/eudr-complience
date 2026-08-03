# 11. Go to market

**Context update (V-02 corrected 2026-08-03):** The EUDR application deadline for large/medium operators is **30 December 2026** and for micro/small operators is **30 June 2027**. Both dates are in the future as of this writing. An earlier version of this document incorrectly stated that deadlines had already passed; that was based on the 2024/3234 amendment only and missed the second one-year delay introduced by Regulation (EU) 2025/2650 (OJ 23 December 2025). The GTM framing is "the deadline is 5 months away — cooperatives that are not in production by December 2026 will miss it." Urgency is imminent, not retrospective.

---

## 11.0 The market as it exists today (August 2026)

### 11.0.1 What has changed since the original brief

The brief was written with uncertain deadline assumptions. Three things are now confirmed:

1. **Legal obligation is 5 months away, not yet live.** The EUDR compliance deadline for large/medium operators is 30 December 2026 (Regulation EU 2025/2650). EU importers of Brazilian coffee and cocoa who are not ready by then will be operating out of compliance. The risk of fines (up to 4% of EU annual turnover per Art. 25) is imminent. The July 2026 simplification package (EC press release IP/26/941) confirms the December 2026 date is fixed with no further delay signals from the Commission.

2. **Government tooling exists for coffee — but does not solve the CAR reconciliation problem.** CONAB's Plataforma Parque Cafeeiro (launched Feb 2026, free, government-backed) and the CECAFÉ Brazilian Coffee Platform (98% of EU coffee exports, 52 members) are live. Cooperatives with a single large exporter-buyer may have a free path for basic traceability. The wedge is cooperatives that sell to multiple buyers or need CAR polygon reconciliation — which neither CONAB nor CECAFÉ solve.

3. **The imminent deadline creates urgency for any cooperative not yet producing dossiers.** The highest-urgency customer is one that knows December 2026 is real, has an EU buyer demanding compliance documentation, and has no current system.

### 11.0.2 Brazil is standard risk (V-18 near-resolved)

Commission Implementing Regulation (EU) 2025/1093 classified Brazil as **standard risk** — not high risk, not low risk. This means:

- Brazilian commodity imports require the full due diligence procedure (not the simplified procedure of Art. 13)
- The enhanced scrutiny of high-risk countries (Art. 14) does not apply
- The market opportunity is real but not artificially easy: Brazil's system-wide compliance frameworks (CAR, PRODES, Forest Code) are recognised, but individual operators must still perform due diligence

---

## 11.1 Customer segmentation

### Segment A — Primary target: multi-buyer cooperatives and exporters

**Who**: Brazilian coffee or cocoa cooperatives selling to 3+ EU buyers, each with different data requests or portals. Size: 50–500 members, 1,000–20,000 ha under management.

**Pain**: Each EU buyer has a different compliance request (one wants a CSV, one wants a PDF, one wants to download from their own portal). The cooperative's admin runs three different systems and can't reconcile which CAR records belong to which member's deliveries.

**Why Lastro**: one origin-side system of record, N export adapters. Solves the CAR reconciliation problem (neither CONAB nor CECAFÉ solve this). Dossier link is the shareable proof every buyer gets.

**Why they won't use an alternative**: CONAB only covers coffee; CECAFÉ only covers exporters in their network; trader portals assume the CAR is already resolved.

**Sales motion**: cold outreach to cooperative managers via sindicatos rurais, cooperativist federations (OCB member associations), and agronomist networks. Demo against a real CAR extract. Trial period with one lot. Convert on measurable time saving.

**Pricing signal**: a cooperative losing a single EU export contract (€50–200k per container) because they couldn't produce a dossier is willing to pay €500–2,000/year for the system. Calibrate against actual CoGS of due diligence operations.

### Segment B — Secondary target: EU mid-size roasters and chocolate makers

**Who**: EU importers (2–20 employees in supply chain / sustainability roles) sourcing from Brazil, unable to fund a full in-house compliance team. Annual import volume 500–5,000 tonnes green coffee equivalent.

**Pain**: their Brazilian suppliers send inconsistent data; they need to file DDS statements in TRACES NT; they don't have the geospatial expertise to verify what they receive.

**Why Lastro**: the dossier link the supplier shares is directly usable for the EU buyer's DDS filing. The buyer pays for verified data from the origin, not for a separate compliance tool.

**Sales motion**: sell through the cooperative. "Your supplier uses Lastro — here is your buyer login." No cold EU sales needed to start.

**Pricing signal**: a SaaS pass-through fee on each dossier accessed by the buyer, or a flat annual buyer-view subscription (€1,000–2,000/year). Calibrated against Q10 research (2026-08-03): SME EU importers pay €700–1,800/year for single-regulation EUDR tools; enterprise buyers pay €10,000–50,000+/year for multi-regulation platforms. A buyer-view module that eliminates 15–45 hours of supplier-outreach labour per year (€600–3,600 in staff cost for a typical SME importer) is worth €1,000–2,000/year at well under 1x payback. Low friction: the cooperative's supplier relationship brings the buyer in.

### Segment C — Exploratory: sindicatos, OCB federations, state secretariats

**Who**: organisations that need a portfolio view across many cooperatives. Not a paying customer in v0; a channel and potentially a reseller in v1.

**Why relevant**: a federation that endorses Lastro gets its member cooperatives to a compliant state without managing the tooling. Potential for a bulk-licensing negotiation post-v0.

---

## 11.2 Positioning

One sentence: **"Lastro is the origin-side EUDR evidence system for Brazilian cooperatives that sell to multiple EU buyers."**

What it is not:
- A compliance guarantee tool ("we tell you if you're compliant") — C-07 prohibits this
- A substitute for the EU importer's DDS filing in TRACES NT — that is their legal obligation
- A competitor to trader portals — it is complementary; position explicitly as "works alongside Volcafe/ECOM/JDE portals"
- A satellite change-detection service — the evidence comes from INPE, MapBiomas, JRC; Lastro assembles and verifies it

Proof point for the positioning: "We use the same data sources (PRODES, MapBiomas, FUNAI, IBAMA) that the Brazilian government uses for its own compliance monitoring. We add the CAR reconciliation and the lot-level dossier your EU buyer needs."

---

## 11.3 Pricing model (provisional — requires discovery-call validation)

Two tiers:

**Cooperative tier** (annual subscription):
- €600/year base: up to 100 member plots, up to 12 dossiers/year
- €1,200/year growth: up to 500 plots, up to 60 dossiers/year
- €3,000/year scale: unlimited plots and dossiers, dedicated onboarding, export adapter support

The base tier is priced below the cost of a single lost EU container. The growth tier is priced at roughly 0.5–1% of the annual EU export revenue of a mid-size cooperative. Both must remain profitable given the infrastructure cost (Railway compute + R2 storage + potential legal/compliance overhead).

[VERIFY: actual infrastructure cost per cooperative per year at each tier before publishing prices. Run the numbers at 10, 50, and 200 cooperatives. The base tier must not be a loss leader unless there is a clear upgrade path.]

**Buyer pass-through** (per dossier accessed):
- €5–15 per dossier view, billed to the cooperative (not the buyer) — the buyer sees it for free, the cooperative pays the per-dossier fee as a cost of doing business
- Alternative: include a dossier count in the cooperative tier and charge overages only

Do not charge EU buyers a separate subscription in v0. The sale is to the cooperative. The buyer login is a feature, not a product.

---

## 11.4 Go-to-market sequence

In order. Do not move to step N+1 before N is validated:

1. **Five discovery calls** (V-19 partial resolution): speak to five cooperative managers in Minas Gerais or Espírito Santo. Confirm: what data are EU buyers actually asking for today? What is the cooperative currently sending? How long does it take? What does a lost contract cost? — Before building anything customer-facing.

2. **One design partner** (free, pre-revenue): one cooperative that agrees to use the system during Phase 1–2 in exchange for shaping the product. Their CAR extract is the first real F2 fixture corpus. Their review-queue decisions are the first F4 pairs. They get a free year; Lastro gets ground truth.

3. **First paying customer**: at Phase 2 completion (first real dossier). Convert the design partner or sign a second cooperative.

4. **Sindicato partnership**: approach one sindicato rural in a high-volume coffee-producing município. Their endorsement is the fastest path to 10 cooperative trials.

5. **EU buyer outreach** (§11.1 Segment B): begin only after 3+ cooperatives are live and at least one EU buyer has used the share link. "Three Brazilian cooperatives already use Lastro" is a sentence; "we're building a product" is not.

---

## 11.5 What the competitor landscape means for prioritisation

Three categories of competition (from §1 Challenge 4, updated):

1. **Free government platforms (CONAB, CECAFÉ)**: cover coffee, do not cover CAR reconciliation or multi-buyer export. Not a direct competitor for the wedge use case.

2. **Trader portals (Volcafe, ECOM, Olam, etc.)**: free to their supplying cooperatives, but only cover that trader's requirements. A cooperative selling to Volcafe *and* two other buyers still needs a system of record. Position as complementary.

3. **Enterprise compliance platforms (Agrotools, Sourcemap, Satelligence)**: priced for multinational operators at €50k+/year. No competition for mid-size Brazilian cooperatives.

The risk worth tracking is not the enterprise tools — it is whether CECAFÉ or CONAB expand their platforms to cover CAR reconciliation and multi-buyer export. If they do, the defensible moat shrinks to mass-balance allocation and the buyer-facing dossier experience. That is still a real product; it is a narrower one.
