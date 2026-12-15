# InkOra integration candidate • 0.4.2

Base 8da80e8. Isolated pilot only. No production deployment or automatic rollout. The local API uses SQLite, simulated contact codes and a local encrypted file store. Use synthetic data. Production startup is rejected. Never use real identity documents or credentials here.

## Reproduce

Use Windows x64 with Node 26 and npm. Run npm ci, npm run build, then npm run staging. Visit http://localhost:4182/plans. The new mode has a dedicated v2-data directory. npm start retains the older demo for regression comparison. The staging fixture starts without verified shops. A signed test adapter is required for activation. The read-only preview is built with npm run preview:build. For the Windows client, use an isolated test machine with PORT=4178 for staging and no legacy server on that port.

Run npm test. Install jsdom 31.3.0 as a test-only dependency for npm run test:dom. The optional tests/site-check.cjs uses playwright-core and Microsoft Edge. Rebuild Windows with agent/build.ps1. Run agent/InkOraSetup.exe --verify to read the packaged payload without installing. See SHA256.txt. Installer and agent are unsigned.

## Migration, contract and rollback

Back up the closed pilot directory before enabling INKORA_V2=1. onboarding.js and settlement.js create enrollment, verification, activation, commercial_terms, referral_rank, partner_tasks, delivery_events and withdrawal_quotes. Catalog migration runs once, refuses custom versions or outstanding drafts and retains prior versions. Existing paid snapshots and earned credits are not rewritten. Backfill only matches existing referral associations. Existing accounts without new profiles need verified enrollment before migration. Roll back by stopping staging and switching to the previous checkout and original database. Never reuse the upgraded pilot database in legacy mode.

The existing API handles challenge, registration, activation, file declaration, manual review, assignment, identity status, and withdrawal quotes. Signed staging callbacks under /v1/webhooks use x-inkora-signature with HMAC-SHA256 over raw bytes. The kyc, print-capture and merchant-settlement adapters require separate INKORA_KYC_SECRET, INKORA_CAPTURE_SECRET and INKORA_SETTLEMENT_SECRET settings of at least 32 characters. They are internal contracts, not live provider endpoints. tests/v2.js supplies isolated fixtures. Payout quote configuration uses INKORA_PROVIDER_FEE_PAISE and INKORA_PROVIDER_TAX_BPS. Do not treat test values as provider quotes.

## Traceability and open gates

| Gate | Implementation and tests | Status |
|---|---|---|
| A01–02 | server, agent-server, plan-service, tests/agent, trd, v2 and scan | Local authorization, signature, replay and amount checks. Live reconciliation pending. |
| A03–05 | src/core, src/onboarding, server and tests/v2 | Local manifest, two of three groups ready, late upload rejection, manual approval, capacity checks. Direct R2 transfer, secure manual document preview, isolated scanning, reprint workflow and load tests pending. |
| A06–08 | agent-server, telemetry, tests/agent and v2 | Group readiness ordering and job locks. Physical deduplication, queue fairness under load, jam recovery and hardware tests pending. |
| A09–10 | agent/Bridge, Desktop, Monitor, tests/trd | Today and lifetime counters and local journal. WebSocket recovery, push and offline hardware reconciliation pending. |
| A11 | onboarding, partner-service, settlement, tests/v2, partner and legal_payments | Fixed rewards, rank boundary, provider gates, settlement and replay fixtures. Live KYC, document custody, independent OTP delivery, bank validation and payouts disconnected. |
| A12–14 | staging.js, agent/build.ps1, tests/storage | No production provisioning. PostgreSQL/Auth, Workers, private R2, signing, restore drill and 5% rollout pending. |
| A15–16 | src/legal, src/plans, src/partner, tests/dom-check and p0_upgrades | Removed fixed no-start refund. WhatsApp deferred. DOM coverage is not visual or physical device approval. |

## Commercial decisions

The 15 December PRD overrides the old reward rules. CMYK yearly configuration and 1,500/6,000 outbound limits use the v1.1 pricing branch. Capacity estimates assume three messages/order. No new Cyan fixed reward or percentage accrual was assumed. Renewal, eligibility and early conversion rules, D.A. Pass meaning, approved manual payment deadline, fee and refund policies still require product sign-off. Identity workflow stores a case reference and provider attestations, not raw documents. No live verification or payment can be completed by this build alone.

## Draft artifact note

The tested Windows setup did not finish transferring before the Windows workspace disconnected. This draft excludes both setup copies so it cannot accidentally distribute 0.4.1. Run agent/build.ps1 from Windows PowerShell before tests and preview generation. SHA256.txt records the local test build only. Regenerate the hashes after rebuilding. Do not publish this draft.
