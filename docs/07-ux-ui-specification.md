# 7. UX and UI specification

**Status: blocked on §8 QA strategy for the completeness of AC coverage; and on at least two discovery calls before finalising the cooperative-side flows.** The design constraints and copy rules are ready; the full wireframe spec is v1.

---

## 7.0 Design constraints and non-negotiables

These apply before any wireframe is drawn. They exist because the worst failure mode of this product is a plausible wrong answer, and the UI is how a wrong answer becomes visible or invisible.

### 7.0.1 What the UI must never do

- **Imply a compliance guarantee.** The word "compliant" in any variant must not appear in any verdict display without an explicit disclaimer that the determination is the operator's, not the system's (C-07). Use "evidence assembled", "no deforestation risk detected against [layer / version]", "risk requires review" — not "compliant", "certified", "cleared".
- **Hide the basis for a verdict.** Every verdict must display: the data sources used, their version or snapshot date, and the geometry-level result for each layer. A verdict with no citation is inadmissible. The dossier PDF must mirror what the UI shows.
- **Round hectares.** Overlap areas in dossiers must be stated to two decimal places in hectares. "< 0.01 ha" is acceptable for values below threshold; "0 ha" is not (it is ambiguous between "no area" and "area not computed").
- **Show UTC timestamps.** All system timestamps visible to the user are UTC with the timezone stated. "Analysed at 14:32" is ambiguous and unusable for an audit. "Analysed at 2025-11-03 14:32:19 UTC" is not.
- **Auto-accept a reconciliation.** The reconciliation match (§4.3) is the most consequential part of the analysis — it assigns a specific CAR polygon to a specific delivery. It must never be auto-applied. Even a high-confidence match goes to a human confirmation step. C-07 and AC-3.5 both mandate this.

### 7.0.2 Language rules

- **Portuguese UI copy, English internal identifiers.** All UI labels, error messages, help text, and email content are in Portuguese (Brazil). All schema identifiers, API contracts, and code comments are in English. Do not mix languages within a single layer.
- **Never translate legal terms.** "CAR", "SICAR", "IBAMA", "PRODES", "DETER", "Unidade de Conservação", "Terra Indígena", "área embargada", "lista suja", "Cadastro de Empregadores" appear verbatim. Do not invent translations.
- **Sizes in hectares, weights in kg, money in BRL, timestamps in UTC.** No exceptions. The regulation uses hectares; the audit uses hectares; the customer uses hectares.

### 7.0.3 Accessibility baseline

Full WCAG 2.1 AA conformance is deferred to v1 (C-12). The v0 minimum is:
- Colour is never the sole indicator of a verdict (shape or icon also present)
- All interactive elements are keyboard-reachable
- All images have alt text
- Minimum font size 14 px, contrast ratio ≥ 4.5:1

---

## 7.1 Information architecture

Five top-level areas, each corresponding to a user role or concern:

```
/                           Landing / login
/cooperativa/:orgId/        Cooperative dashboard
  /lotes/                   Lot list and status
  /lotes/:lotId/            Lot detail and dossier request
  /membros/                 Member and plot roster
  /membros/:memberId/       Member detail: CAR records, reconciliation status
  /analises/                Analysis run list
  /analises/:runId/         Run detail: per-layer results, audit log
/comprador/:orgId/          Read-only buyer view (by dossier link)
/admin/                     Internal admin (not exposed to customers)
```

The buyer view (`/comprador/:orgId/`) is the "share a dossier link" feature named in §1 Challenge 1. It is a first-class v0 route. It requires no account creation by the buyer — the cooperative shares a URL and the buyer can verify the dossier hash independently.

---

## 7.2 Cooperative dashboard

The dashboard is the first screen a cooperative administrator sees after login. It must answer three questions within five seconds:

1. How many member plots are ready to include in a new shipment dossier?
2. How many require attention (review queue)?
3. How many CAR records have not yet been reconciled?

A numeric status breakdown — not a graphic — is the right answer for a task-oriented user who checks this daily. Avoid pie charts: they compress detail. Use a status table:

| Status | Count | Action |
|---|---|---|
| Pronto para dossier | N | Exportar |
| Em revisão | N | Ver fila |
| Não reconciliado | N | Importar CAR |
| Sem análise | N | Iniciar análise |

---

## 7.3 Verdict display

The verdict is the most consequential piece of information the system produces. The display rules:

### 7.3.1 Verdict labels (Portuguese UI)

| Internal `verdict` value | Portuguese label | Colour | Icon |
|---|---|---|---|
| `deforestation_free` | Sem indícios de desmatamento | Green (`#16a34a`) | ✓ circle |
| `needs_review` | Requer revisão humana | Amber (`#d97706`) | ⚠ triangle |
| `non_compliant` | Risco identificado | Red (`#dc2626`) | ✗ circle |
| `insufficient_data` | Dados insuficientes | Grey (`#6b7280`) | ? circle |

The label "Sem indícios de desmatamento" is precise: it says "no signs of deforestation detected", not "deforestation-free" (which is the legal standard). That is intentional and required by C-07.

### 7.3.2 Verdict detail panel

Every verdict must link to a detail panel showing:

```
Análise realizada em: 2025-11-03 14:32:19 UTC
Período de cobertura: 01/01/2020 – 03/11/2025 (pré-data de corte EUDR: 31/12/2020)

Fontes consultadas:
  ● PRODES Amazônia (versão 2024, incremento 2008–2024) — Sobreposição: 0,00 ha
  ● MapBiomas Brasil (Collection 10, 1985–2024) — Classe dominante: Pastagem (2020)
  ● DETER-B (alertas 01/2020–10/2025) — Alertas no polígono: 0
  ● FUNAI Terras Indígenas (snapshot YYYY-MM) — Sobreposição: 0,00 ha
  ● ICMBio/CNUC (snapshot YYYY-MM) — Sobreposição: 0,00 ha
  ● IBAMA Embargos (versão YYYY-MM-DD) — Área embargada: 0,00 ha
  ● MTE Lista Suja (edição YYYY-MM-DD) — Produtor: não encontrado

Polígono CAR: [CAR code, área: X,XX ha, CRS: EPSG:4674 → EPSG:4326]
Polígono de produção: [plot_geometry uuid, área: X,XX ha]
IOU (reconciliação): 0,87

Hash do manifesto: sha256:...
```

The manifest hash is displayed as plaintext (truncated to 16 hex chars in the UI, full on the dossier PDF). An external verifier can independently re-derive it from the inputs described in §9.

### 7.3.3 `needs_review` detail

When the verdict is `needs_review`, the UI must display:

- The specific rule(s) that triggered it (from §4.3.4 and §4.4)
- The specific data values that matched the rule (not just "there is a DETER alert" — show the alert ID, polygon, date, and area)
- A "Marcar como revisado" (Mark as reviewed) button that is non-destructive: it records who reviewed, when, and a free-text justification, and changes the display to "Revisado" but does **not** change the `verdict` value in the database

Reviewers clear the queue, they do not override verdicts.

---

## 7.4 Reconciliation confirmation UI

The reconciliation step (§4.3) proposes a match between a member's delivery records and a set of CAR polygons. The UI for confirming a reconciliation match is the highest-stakes screen in the product.

Requirements:

1. **Side-by-side map view**: proposed CAR polygon on the left, production plot geometry on the right, with the overlap area highlighted in a third colour
2. **IOU score displayed prominently** (not buried in metadata), with a plain-language label: "Sobreposição: 87% da área" (not "IOU: 0.87")
3. **Alternative candidates listed below** the map, ranked by IOU, so the reviewer can switch to a better match
4. **One-click "Confirmar" requires a typed reason when IOU < 0.70** — the system must make low-confidence confirmations deliberately effortful, not accidentally easy
5. **"Rejeitar e escalar"** (Reject and escalate) is always available. Escalated pairs go into the cooperative administrator's review queue, not back to the original reviewer.

The map must use MapLibre GL (consistent with the frontend stack decision, §3.2). PMTiles served from R2. No Google Maps, no Mapbox (licence and cost reasons).

---

## 7.5 Dossier download and share

Two modes:

**Mode 1 — PDF download** (via the `/dossier/:dossierId/pdf` endpoint): a self-contained PDF with the verdict, the evidence table from §7.3.2, the manifest hash, and a machine-readable QR code encoding the hash. The hash is the proof; the PDF is the presentation.

**Mode 2 — Shareable link** (via `/comprador/:orgId/`): the cooperative shares a URL. The buyer sees a read-only view of the dossier with the same evidence table. The page shows the hash prominently and includes instructions for independent verification. No buyer account required; the URL token is the authorisation. Tokens expire after 90 days (configurable).

Both modes must be available for every completed dossier. The PDF is not optional — it is the format EU importers expect for their compliance files.

---

## 7.6 Copy guidelines

### No-go phrases

| Phrase | Reason | Use instead |
|---|---|---|
| "Em conformidade com o EUDR" | Guarantee claim (C-07) | "Sem indícios de desmatamento detectados pelas fontes consultadas" |
| "Garantia de rastreabilidade" | Implies certainty not supported | "Evidências de rastreabilidade assembladas" |
| "Aprovado" | Verdict word belonging to the competent authority | "Revisado" / "Sem achados" |
| "Análise Sentinel-2" | Not in v0 (and easily misrepresented) | List only the layers that were actually run |
| "100% desmatamento zero" | Superlative marketing claim | State precisely which area, which layer, which cut-off date |

### Mandatory disclosures on every dossier

1. "Esta evidência foi produzida pelo sistema Lastro e não constitui determinação legal de conformidade com o Regulamento (UE) 2023/1115. A avaliação final é de responsabilidade do operador europeu."
2. A list of which legality checks were **not** performed (C-04) — at minimum in v0: degradação florestal, direitos fundiários, FPIC, regras trabalhistas completas.
3. The MMU limitation notice if any PRODES or DETER layer was consulted: "Os sistemas PRODES e DETER possuem unidade mínima de mapeamento de 6,25 ha e ~3–6,25 ha, respectivamente. Supressões em áreas menores podem não ser detectadas."

---

## 7.7 Component library

**shadcn/ui** — added via `pnpm dlx shadcn@latest add <component>`, never hand-authored. Check current shadcn docs before adding any component (CLAUDE.md §2.0). The frontend package is not yet scaffolded; when it is, run `pnpm create next-app@latest` and `pnpm dlx shadcn@latest init` against the current stable versions.

MapLibre GL for maps. PMTiles for vector tiles. No D3 in v0 — avoid custom visualisations until the data model is stable.
