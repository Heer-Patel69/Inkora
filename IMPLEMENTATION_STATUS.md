# PrintFlix v1.1 Implementation Status (`docs/prd/v1.1`)

**Branch:** `implementation/v1.1` (branched from `main` `8da80e8`, merged `origin/docs/inkora-prd-v1.1` `de66f67` + `origin/implementation/prd-00-contract` `1c8c628`)  
**Contract Version:** `inkora-v1.1` (`docs/contracts/openapi-v1.1.json`, `docs/contracts/response-envelope.schema.json`)

## Implemented Workstreams (`00`–`10`)

- **PRD 00 (`api-contract.js`, `migrations.js`, `server.js`, `customer-service.js`, `docs/contracts/openapi-v1.1.json`)**:
  - Added canonical `/v1` OpenAPI 3.1 contract, monotonic `domain_events` sequence store + `GET /v1/events?since=<seq>` scoped per shop/admin, separated `paymentStatus` / `fulfillmentStatus` / `revision` on order status & tracking responses, and common quote/order parity.
- **PRD 01 & PRD 09 (`server.js`, `integrations.js`, `wrangler.toml`, `docs/ops/CLOUDFLARE_DEPLOYMENT.md`, `ops/backup-restore-check.cjs`)**:
  - Enforced `INKORA_ENV` environment isolation (fail-closed startup guard on missing `INKORA_ADMIN` / `INKORA_PUBLIC_ORIGIN` in production, no raw OTP JSON echo in production, non-production `rzp_test_` guard).
  - Hardened OTP verification via salted HMAC hashes in `otp_challenges` with 30s cooldown and 5-attempt lockout, session rotation on login/verify/admin/staffLogin/partnerLogin migrating in-session drafts safely, `HttpOnly`/`SameSite=Strict`/HTTPS `Secure` cookies, HSTS/`X-Frame-Options` headers, cumulative 100 MB session upload group cap, and automated SQLite `VACUUM INTO` + `PRAGMA integrity_check` verification script.
- **PRD 05 (`migrations.js`, `plan-service.js`, `src/plans.js`, `src/core.js`, `src/translations.js`, `src/admin.css`)**:
  - Migrated plan catalog cleanly (Migration 10, preserving active grandfathered pre-v1.1 snapshots) to the 4 CMYK plans: Cyan (₹99/mo, 1/1/1, WA 0), Magenta (₹499/mo, 2/4/5, WA 0), Yellow (₹1,199/mo, Unlimited, WA 1,500/mo), and Key (₹1,999/mo, Unlimited, WA 6,000/mo + Priority), plus ₹29 Day Pass.
  - Registration alone leaves shops `Unactivated` (`until = 0`) until explicit plan + cycle (`monthly`/`yearly`) + AutoPay mandate consent via `POST /v1/subscriptions/trial` (`POST /v1/subscriptions/trial/cancel` supported before first debit; single trial per location; lifetime purchase disabled pending terms approval).
  - Updated frontend `/plans` & Owner Subscription view to 4 CMYK cards, 6-category grouped matrix (`Printing`, `Management`, `Analytics`, `WhatsApp`, `Support`, `Billing`), cycle toggle without fallback, and dynamic all-plan cost calculator.
- **PRD 02 & PRD 03 (`commerce.js`, `integrations.js`, `owner-service.js`, `customer-service.js`, `src/production.js`, `src/legal.js`)**:
  - Implemented `merchant_kyc_profiles` state machine (`NotStarted`..`Verified`..`Suspended`), owner-only submit/update, masked PAN/bank display, settlement/online-payment suspension upon bank change pending re-verification, `routeProductActive` gating (`KYC03`), and signed webhook updates (`POST /v1/webhooks/kyc`).
  - Added `4%` merchant online print fee calculation on subtotal (`feePolicyVersion: v1.1-pending`, `0%` walk-in fee, `0%` customer pilot fee), `GET /v1/owner/payments` settlement breakdown, Razorpay order/subscription/refund/Route/RazorpayX adapter methods, and Legal Pack v2.0 text updates (`src/legal.js`).
- **PRD 04 (`partner-service.js`, `src/partner.js`)**:
  - Added immutable append-only `partner_ledger_entries` mirror, `GET /v1/partner/wallet`, 4-plan rule support (`Key` reward pending written approval; trial & ₹29 day pass earn ₹0), atomic withdrawal reservation blocking overspend/negative-adjustment withdrawals, and RazorpayX payout adapter hook.
- **PRD 06 & PRD 07 (`agent/Agent.cs`, `agent/Bridge.cs`, `agent/Monitor.cs`, `agent/Desktop.cs`, `agent-server.js`, `server.js`, `agent/build.ps1`)**:
  - Resolved `"Sync unavailable"` root cause: structured `AgentApiException` HTTP/reason-code handling (`TOKEN_REVOKED`, `PAIR_EXPIRED`, `PAIR_USED`, `DEVICE_LIMIT`, `BACKEND_UNAVAILABLE`), immediate initial sync upon pairing, configurable persisted endpoint (`endpoint.txt` / `INKORA_ENDPOINT` HTTPS or localhost), `GET`/`POST /v1/agents/shop-summary` and `/v1/devices/shop-summary`, `{accepted, duplicate, rejected}` ack on offline-events batch, `15s` client heartbeat / `45s` stale window, and rebuilt `InkOraAgent.exe`, `PrintFlixSetup.exe`, `preview/PrintFlixSetup.exe`, and `SHA256.txt`.
- **PRD 08 (`qr-wa-service.js`, `src/production.js`)**:
  - Blocked Cyan/Magenta plans (`403 PLAN_WHATSAPP_EXCLUDED`), implemented conversational state machine (`AwaitingMedia -> AwaitingSettings -> QuoteReady -> AwaitingPayment`) with deterministic EN/HI/GU parser (`parseWhatsappSettings`), atomic monthly quota (`1,500` Yellow / `6,000` Key) with UTC month reset on annual plans, completion capacity reserve, 80%/100% alerts, and separate free vs billable outbound counters.

## Verification Results

- `node build.js && node build-preview.cjs`: Exit `0`
- `powershell -NoProfile -ExecutionPolicy Bypass -File agent\build.ps1`: Exit `0` (`InkOraAgent.exe` & `PrintFlixSetup.exe` compiled)
- `node --test` across all 15 suites (`api`, `views`, `storage`, `agent`, `sa01`, `so01`, `cw01`, `partner`, `auth_pricing`, `trd`, `legal_payments`, `p0_upgrades`, `scan`, `api-contract`, `v11_prd_suite`): **48 / 48 passing**, `0` failures, `0` skipped
- `node audit/check.cjs`: **22 / 22 checks PASS** (`F01–F06`, `B01–B08`, `A01–A08`)
- `node ops/backup-restore-check.cjs`: **OK** (`plansCount: 5, migrationsApplied: 10, integrity: ok`)

## External Release Gates (Approval Required Before Live Cutover)

1. Razorpay Production Activation & Written Marketplace Model Approval (`rzp_live_`, Route linked accounts, AutoPay mandates, RazorpayX business funding).
2. Meta WhatsApp Business Cloud API WABA/phone verification & production billing approval.
3. Legal/CA/Release approval of the 4% merchant online charge, GST treatment, Key/upgrade partner commission schedule, and Lifetime license scope.
4. Code-signing EV/Authenticode certificate for Windows `InkOraAgent.exe` & `PrintFlixSetup.exe` before public installer distribution.
5. Cloudflare Zero Trust Access & R2 production bucket provisioning + secret injection.
