# 6. Mobile application specification

**Status: deferred to v1 (D-01).** This section is a placeholder that records the *why* and the constraints, so v1 can pick up with a clear brief rather than a blank page.

---

## 6.0 Why v0 does not have a mobile app

Three explicit section-1 arguments, not throwaway remarks:

1. **The geolocation need is smaller than the brief assumed.** Art. 2(28) / Art. 9(1)(d) of Regulation (EU) 2023/1115 (confirmed V-01) requires polygon geolocation only for plots **above 4 ha**. Sub-4 ha plots need one GPS point (6 decimal places). For Brazilian smallholder coffee and cocoa, a large share of individual production plots fall below that threshold. Bulk CAR ingest covers the polygon need for the majority of agricultural area; a GPS-point capture app covers sub-4 ha plots with minimal engineering. Neither requires a native offline polygon-drawing tool in v0.

2. **The offline problem is genuinely hard and untested.** Offline-first sync (conflict-free replicated data, partial topology validation on device, PROJ transforms without network), connectivity-aware GPS acquisition, and on-device self-intersection repair are each a week of work and a month of field testing. Building them without ground truth from real field users is guessing. Field feedback, not a whiteboard, calibrates the edge cases.

3. **The v0 opportunity is cooperative-side bulk ingest, not producer-side field collection.** A cooperative has CAR files for all its members. Getting those ingested, reconciled, and verified is the first deliverable; field capture is a follow-on. Building field capture first inverts the dependencies.

---

## 6.1 What v1 mobile needs to do (requirements, not implementation)

The v1 mobile app has four functional requirements. All of them depend on decisions not yet made (field feedback, baseline app architecture choice, offline sync strategy). None are in scope before the first paying customer.

### 6.1.1 GPS-point capture for sub-4 ha plots

For a sub-4 ha plot the regulation requires one WGS84 point to six decimal places. On a modern smartphone GPS that is achievable with a 2–5 minute dwell under open sky; under tree cover it is not reliable without external receiver support. The app must:

- State the current estimated accuracy to the user (DOP indicator or 95% error radius in metres, not just "GPS lock")
- Refuse to save a point with HDOP > 5.0 (approximately ±15 m at 95% confidence) without a user override and a documented reason
- Store the acquisition metadata (`hdop`, `satellites_used`, `timestamp_utc`, `altitude_m`, `device_model`) alongside the coordinate — not just the coordinate

The ≤5 m acquisition accuracy requirement stated in §4.1.2 is **not achievable** without an external GNSS receiver on most smartphones under tree cover. The app must communicate this gap, not hide it. Do not promise sub-4 ha accuracy the device cannot deliver.

### 6.1.2 Polygon walk capture for above-4 ha plots

Where a plot exceeds 4 ha and no CAR polygon exists (or the existing CAR polygon is rejected during reconciliation), a field operator must be able to walk the perimeter and record a GPS track. Requirements:

- Minimum sampling rate: one point per 5 seconds
- On-device topology validation: close self-intersections where vertex separation < 2 m (GPS drift, not a real bowtie); do not silently repair anything outside that threshold — flag for desk review
- Area estimate shown in real time (in hectares, not square metres, because that is the legally relevant unit)
- Saving blocked until the polygon closes to within 30 m of the start point (soft warning) or 100 m (hard block requiring explicit override)
- Upload queued while offline; conflict detection against a version already updated on the server before local upload completes

### 6.1.3 Photo-documented evidence attachment

A dossier is more defensible when it includes a field photo taken at the plot with embedded GPS metadata. The app must support attaching 1–5 photos to a plot record, with:

- EXIF GPS stripped and replaced with the app's own GPS acquisition (prevents EXIF spoofing)
- Timestamp in UTC, tied to the GPS fix time, not the phone's local clock
- File size limited to 4 MB per photo (to remain within mobile data constraints)
- Photos stored to R2 through the worker queue, not directly from the device

### 6.1.4 Offline-first sync

Network connectivity in Brazilian rural areas is unreliable. The app must operate without any network connection during field work and sync when connectivity is available. Design constraints (to be resolved in v1, not mandated now):

- **Sync strategy**: decide between CRDTs (operationally complex, formally correct), last-write-wins with server-side conflict logging (simpler, operationally auditable), or server-wins (simplest, but destroys field work on conflict — probably wrong for this domain). See D-01.
- **Conflict definition**: a conflict occurs when the same `plot_geometry` row is modified both offline and on the server since the last sync. The `updated_at` timestamp plus an `etag` is sufficient for detection; the resolution policy is the open question.
- **Sync unit**: always a full `plot_geometry` record, not a diff. Partial-polygon syncs create partial audit trails.

---

## 6.2 Technical constraints the v1 implementation must respect

- **Platform**: one app, two platforms (iOS and Android). React Native + Expo is the provisional choice, consistent with the TypeScript-first stack, but this is not decided. Confirm at v1 kickoff by checking current Expo SDK MapLibre GL support, as the map component is the highest-risk dependency.
- **Map offline tiles**: not in v0's scope and subject to the licence question at D-05 / V-16. Do not plan any offline tile caching until V-16 is resolved.
- **GPS accuracy**: external Bluetooth GNSS receivers (Garmin GLO, BadElf, Arrow series) at 1–3 m CEP95 are the answer for sub-meter requirements on smallholder plots. The app should support them via CoreBluetooth/mock location and the documentation should recommend them; the v0 scope decision was correct that this is not the week-1 problem.
- **LGPD**: the mobile app processes producer location data (GPS coordinates associated with an identified CPF). C-02's LGPD obligations apply to the mobile app from the first production installation. See §9 for the security model.

---

## 6.3 What to do before v1 mobile design starts

In order:

1. Resolve V-16 (satellite basemap offline licence): Esri World Imagery offline caching terms and MapTiler/Mapbox offline SDK terms. A "no" changes the tile architecture entirely.
2. Complete at least five discovery calls asking cooperative field officers: "what device does your field agent currently use?", "what is the network signal like in the field?", and "how do you currently record which producer's plot you are visiting?" — real answers to these three questions are worth more than this section.
3. Decide on the sync conflict-resolution policy with a real example conflict before writing a line of sync code.
4. Spike Expo SDK + MapLibre GL on both platforms to confirm the map component works offline with locally hosted tiles, before the architecture is committed.

---

*Nothing in this section should be implemented before a paying customer provides the field feedback that makes implementation choices defensible.*
