# InkOra Rev 3.0 Implementation Log (2026-12-16)

## Scope & Status Summary
- **Branch**: `implementation/v1.1`
- **Target**: InkOra PRD Rev 3.0 — Website copy, responsive onboarding, Canonical Layout v2 (8-up + repeat + multi-file composition), normalized shop/printer automation settings (`AUTO` vs `MANUAL`), Windows Agent persistent device connection & telemetry hardening, real-time notifications (SSE + cursor fallback + Web Audio), unique shop QR, and whole-site regression checks.

## Requirement Status
| ID | Description | Status | Verification Scope |
|---|---|---|---|
| `UX-01` | Responsive landscape onboarding modal (`min(1120px, 100vw-64px)` × `min(760px, 100vh-48px)` at `>=1024px`, single column `<=767px`) | **PASS** | `src/admin.css`, `src/access.js`, VM & CSS assertions in `tests/prd_v3.js` |
| `LAY-01` | Visual Print Editor with `1/2/4/8`-up, **Arrange pages** (`ORDER` vs `REPEAT_PAGE` w/ `repeatCount`, `repeatPage`, `Fill 1 side`), `Copies`, and `8-up` readability notice | **PASS** | `src/production.js`, `src/studio.js`, `src/core.js`, `tests/prd_v3.js` |
| `LAY-02` | Canonical Layout v2 backend math (`computeGroupManifest`, `composeGroupPdf`, multi-file unified placement stream fixing `BASE-03`, explicit copy-boundary blank back for odd duplex sheets with `driverCopies=1`, crop bounds & paper validation) | **PASS** | `print-layout.js`, `agent-server.js`, `server.js`, `customer-service.js`, all 9 fixtures in `tests/prd_v3.js` |
| `LAY-03` | Live `/api/proof` A4 multi-file/repeat composition & server quote parity | **PASS** | `server.js`, `src/production.js`, `tests/prd_v3.js` |
| `SET-01` | Shop settings API (`GET/PUT /v1/shops/:id/settings`) with `automationMode`, `acceptingOrders`, notification toggles & `409` optimistic locking | **PASS** | `owner-service.js`, `server.js`, `src/core.js`, `src/workbench.js`, `tests/prd_v3.js` |
| `SET-02` | Normalized per-printer settings (`PATCH /v1/shops/:id/printers/:idx/settings`), hardware duplex `422` guard when `UNSUPPORTED`, and `0–120s` `postJobDelaySeconds` cooldown | **PASS** | `owner-service.js`, `agent-server.js`, `server.js`, `tests/prd_v3.js` |
| `SET-03` | Preserving normalized printer settings across `/api/printers` updates & cooldown queue fairness | **PASS** | `server.js`, `tests/prd_v3.js` |
| `AUTO-01` | `MANUAL` shop mode (`PendingReview`, 10-min review expiry, customer payment blocked before approval, optimistic `APPROVE`/`REJECT` via `POST /v1/orders/:id/review`) | **PASS** | `customer-service.js`, `server.js`, `src/workbench.js`, `src/core.js`, `tests/prd_v3.js` |
| `AUTO-02` | Guarded non-production `POST /v1/orders/:id/test-capture` (`403` when `INKORA_ENV=production`) + dispatch endpoint | **PASS** | `customer-service.js`, `server.js`, `tests/prd_v3.js` |
| `LOCAL-01` | Local physical printing safeguards, `driverCopies=1` materialized PDF flow, safe `PaperSize` lookup | **PARTIAL / BLOCKED (Hardware)** | C# unit/integration/simulation `--test-job` **PASS**; **physical paper output test BLOCKED** (host workstation has only virtual `Microsoft Print to PDF` / `PORTPROMPT:` installed, no physical duplex hardware printer attached) |
| `AG-01` | Persistent Device Connection panel in C# `Desktop.cs` (always visible after pairing, code cleared on pair, `Unpair` button) + same-PC re-pair idempotency preserving PC cap | **PASS** | `agent/Desktop.cs`, `agent/Bridge.cs`, `agent/Agent.cs`, `agent-server.js`, compiled EXEs, `tests/prd_v3.js` |
| `TEL-01/02/03` | Hardened `Monitor.cs` (`confidence`, `channel`, `sourceEpoch`, `\\` exclusion, zero document titles) & canonical paper ledger (`confirmedSheets`, `estimatedSheets`, `totalKnownSheets`, separate `unknownJobs`) | **PASS** | `agent/Monitor.cs`, `owner-service.js`, `src/workbench.js`, `src/counter.js`, `tests/prd_v3.js` |
| `NOT-01/02` | Real-time notifications (`GET /notifications`, SSE `/notifications/stream`, `/read`, `/v1/notifications/subscriptions`, Web Audio chime + `BroadcastChannel` dedup + `.notifTray`) | **PASS** | `owner-service.js`, `server.js`, `src/core.js`, `src/admin.css`, `tests/prd_v3.js` |
| `QR-01` | Unique `/s/{slug}` QR generation per shop & partner referral hook (`"Know a print shop? Earn by referring it."`) | **PASS** | `src/customer.js`, `src/counter.js`, `tests/prd_v3.js` |
| `WC-01` | Whole-site EN/HI/GU copy polish & localized labels | **PASS** | `src/translations.js`, `src/discovery.js`, `src/studio.js`, `tests/prd_v3.js` |
| `FULL-01` | Full regression suite, static security audit, DB backup/restore check, bundles & live local deployment | **PASS** | `node --test tests/*.js`, `node audit/check.cjs`, `node ops/backup-restore-check.cjs` |

## Agent Binary Checksums (`SHA256.txt`)
- `InkOraAgent.exe`: `DD6B1F561A71E423FC30E6A59ED5B1D009A57EAFB7459883C51179CF4698C170`
- `InkoraSetup.exe` (`agent/InkoraSetup.exe` & `preview/InkoraSetup.exe`): `DB70D08E355B36EE5E9EA5A241EBDF2C6E112914C0FD264BCE4BD01894162434`

## Modified / Created Files
- Backend & DB: `migrations.js`, `print-layout.js`, `agent-server.js`, `owner-service.js`, `customer-service.js`, `server.js`
- Frontend: `src/base.css`, `src/admin.css`, `src/translations.js`, `src/access.js`, `src/discovery.js`, `src/customer.js`, `src/studio.js`, `src/production.js`, `src/workbench.js`, `src/counter.js`, `src/core.js`, built `public/` & `preview/`
- Windows Agent (C#): `agent/Desktop.cs`, `agent/Agent.cs`, `agent/Bridge.cs`, `agent/Monitor.cs`, `SHA256.txt`
- Tests & Docs: `tests/prd_v3.js`, `docs/IMPLEMENTATION_LOG.md`

---

## Rev 3.3 Extension (2026-12-16)
| ID | Description | Status | Verification Scope |
|---|---|---|---|
| `MAP-01..MAP-12` | OpenStreetMap repair (`Referrer-Policy: strict-origin-when-cross-origin`, per-tile state tracking preventing one loaded tile from hiding failures, retry/clear viewport preservation, zero-width container fallback, `/v1/public/shops/:slug`, owner pin extractor & coord clear) | **PASS** | `server.js`, `src/discovery.js`, `src/core.js`, `src/translations.js`, `tests/prd_v33.js` |
| `SM-01..SM-12` | SmartMark (`7pt` `#808080` `60%` opacity on `F`/`L`/`S` content sides only, `NO_SAFE_MARGIN` clean skip, zero extra sheets, identification sheets rejected `400`), transactional 4+ digit display numbers (`0001`..`10000`), group refs (`0001-A`), SmartGap (`0–60s` w/ legacy guard), bundle confirm/bin APIs | **PASS** | `migrations.js` (v14), `print-layout.js`, `owner-service.js`, `agent-server.js`, `customer-service.js`, `server.js`, `tests/prd_v33.js` |
| `PC-01..PC-07` | Non-blocking checkout Partner Program (`"Know a print shop? Explore the Partner Program."` passive link below payment CTA in AUTO mode; post-payment Partner card after pickup/tracking info; hidden on pending/failed/refunded) | **PASS** | `src/studio.js`, `src/core.js`, `src/admin.css`, `tests/prd_v33.js` |
| `CAT-01..CAT-19` | Shop-owned 5-SKU stationery catalog (`catalog-service.js`), JPG/PNG/WebP sanitization (`saveProductMedia`, SVG rejected `422`), atomic stock ledger & checkout reservations (`409 INSUFFICIENT_STOCK` & `409 PUBLISHED_LIMIT`), optional storefront slider (`src/products.js`), aggregate Ready guard (`Prints + Packing`), `INKORA_ENV=production` live goods checkout gate | **PASS** | `catalog-service.js`, `commerce.js`, `customer-service.js`, `server.js`, `src/products.js`, `src/core.js`, `tests/prd_v33.js` |
| `UPG-AUTO` | Windows Agent signed SHA-256 auto-updater (`Updater.cs`, `/v1/agents/update-manifest` v`0.4.2`, `Setup.cs --update`, persistent `Switch / Re-pair` & `Disconnect shop`) | **PASS** | `agent/Updater.cs`, `agent/Desktop.cs`, `agent/Setup.cs`, `server.js`, `tests/prd_v3.js` |
