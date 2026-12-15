# Inkora — Discussed problems, resolution ownership and release gates

**Version:** 1.1 | **Date:** 15 December 2026 | **Status:** Developer implementation contract; not release approval.  
**Repository:** https://github.com/Heer-Patel69/Inkora | **Audience:** Any coding agent (Codex, Claude Code, etc.), developer, QA and release owner.

## Shared implementation contract — REQUIRED in every workstream (v1.1)

- Work in the existing repository `Heer-Patel69/Inkora`. Inspect current HEAD, `TASKS.md`, existing PRDs, package/build scripts, migrations, tests and pending changes before editing. Do not rebuild from scratch, remove unrelated features, or edit generated bundles as source. Work on an isolated branch; use additive migrations and small commits. Rebuild `public/app.js` and preview assets through the existing build. Never commit credentials or customer data.
- Read `00_SHARED_BACKEND_CONTRACT.md` if present; this embedded contract is the minimum if this PRD is provided alone. Contract version `inkora-v1.1`; canonical API `/v1`, typed/validated request and response schemas (OpenAPI 3.1 + JSON Schema, generate client and agent types where practicable). Legacy `/api` adapters must delegate to the same service or be disabled in production. New endpoint names in these PRDs are proposed; map to existing equivalent routes rather than create parallel logic. Preserve backward compatibility or explicitly migrate old clients.
- Backend is authoritative for prices, taxes, discounts, fee policies, entitlements, trial/mandate state, quota, permissions, payment and settlement status, availability, job claims, tracking and deletion. Frontend only sends intent and renders DTOs; no hardcoded plan/fee, mock success, independent state machine or locally computed authoritative total. Re-fetch after mutation and consume sequenced events; if disconnected show last known state and stale label. All channels (web, QR, WhatsApp, Windows agent, admin) call common domain services.
- Data: one durable transactional source of truth; IDs opaque, times UTC ISO-8601 at API boundary, amounts integer INR paise, size bytes, status enums versioned. Every tenant-owned record has `shop_id` or verified equivalent; scope by authenticated actor, never trust client tenant IDs. Use transactions/unique constraints for financial and job state, idempotency keys bound to actor and operation, transactional outbox, at-least-once consumers with deduplication. Separate provider status from business status. No client-supplied `paid`, `verified`, `printed`, `settled` or quota fields accepted.
- API response envelope `{data, meta:{requestId,contractVersion,serverTime}}`; errors `{error:{code,message,retryable},meta:{requestId,contractVersion,serverTime}}`. Existing response shapes may be adapted at boundary with tests. Use 401/403/404/409/413/422/429/503 appropriately; 202 for accepted asynchronous work, not completed status. Use 409 for stale quote/version/lease. No stack traces or secrets in responses. Stable error codes map to localized EN/HI/GU UI strings; unknown values fail safe, do not render success. Never cache sensitive API/file responses. Events carry eventId, aggregateId, version, type, occurredAt; consume monotonic versions, refetch on gaps.
- Production/demo/test isolated; no demo auth, payment, print, payout or KYC success on production routes. Fail closed on missing secrets or unapproved provider. Provider callbacks verify raw signature, dedup event IDs and reconcile unknown outcomes. No live deployment, payment, payout or destructive migration without explicit release approval.
- Preserve approved old subscriptions; new monthly target Cyan ₹99, Magenta ₹499, Yellow ₹1,199, Key ₹1,999. Yellow/Key monthly outbound WhatsApp allowances 1,500/6,000. 30-day plan-selected trial, eligible AutoPay only with consent; 4% merchant online fee pending approval, 0% offline fee, customer fee disabled in pilot. Annual/lifetime pricing and commission updates require approved versioned policy. Unlimited print pages/orders does not waive abuse/device/availability limits.
- Each implementation must deliver: changed-files list, schema/migration/API contract diff, automated tests and results, fixtures, redacted evidence, setup/rollback instructions, outstanding approvals, and a concise handoff noting dependencies and conflicts. Run existing regression suite; add consumer contract, backend integration, UI, tenant-negative, replay and concurrency tests as applicable. Do not mark tests passed unless run. If another branch changes contract, reconcile and regenerate clients before merge. No fabricated credentials, integrations, physical test results or claims of zero latency/zero defects.

## Problem-to-solution matrix

| ID | Problem discussed / observed | Required solution | Owner PRD / evidence |
|---|---|---|---|
| R01 | Demo OTP returned by server | Real verified OTP, no OTP response, rate limits/session rotation | 01 / SEC01 |
| R02 | Demo pay queues print without provider | Signed verified capture, durable idempotent ledger/outbox | 02 / PAY01–02 |
| R03 | Gateway vs Route fees / actual profit | Separate provider costs, merchant fee policy, accurate dashboard, no personal settlement | 02 / PAY03–04 |
| R04 | Merchant KYC and money transfer | Linked account, provider readiness, masked KYC, no fake settlement | 03 / KYC01–08 |
| R05 | Partner referral program and payout | Versioned commission, 7-day hold, ₹500 min, verified beneficiary, business payout reconciliation | 04 / PART01–08 |
| R06 | Three sparse plan cards / old zero fee copy | CMYK ₹99/499/1199/1999, complete include/exclude matrix, backend entitlements, fee disclosure | 05 / PLAN01–08 |
| R07 | Trial begins at registration / unclear AutoPay | Plan selected first, 30 days, consent, exact billing cycle/amount/date, cancellation | 05 + 02 / PLAN03, PAY06 |
| R08 | Yearly/lifetime savings | Explicit comparison horizon, versioned price, no forever WhatsApp subsidy | 05 / PLAN02 |
| R09 | WhatsApp cheaper than platform / bypass | Free customer pilot, direct chat and web convenience, clear merchant fee, measure adoption | 08 + 02 / WA01, PAY03 |
| R10 | WhatsApp settings form unwanted | Direct chat settings in one reply, price/link, pickup; normal 3–4 outbound messages | 08 / WA01 |
| R11 | Message quota expense | Yellow 1,500, Key 6,000; atomic monthly usage, reserve paid completion, provider costs separate | 08 / WA03–05 |
| R12 | Pair code then Sync unavailable | Configured HTTPS, single service identity, specific health reason, trace logs | 06 / AG01–08 |
| R13 | PC switched off/network/printer offline | Fresh backend heartbeat gates checkout, durable journal, offline/reconnect policy | 06 + 07 / AG04, PRINT06 |
| R14 | Job duplication / power loss / partial print | Atomic fenced claim, spool journal, uncertainty review, verified remaining pages or refund | 07 / PRINT02–05 |
| R15 | File storage full (512 GB/local) | R2 streaming, pending quotas, delete on completion, 30-min unpaid expiry, unresolved retention | 01 + 09 / SEC04, DEP03 |
| R16 | Multiple files, groups | 100 MB total per group, no five-file cap, validated settings/ranges and aggregate quotas | 07 / PRINT01 |
| R17 | Normal offline print data | Spooler metadata only, estimates/unknown labeled, no capture document content | 07 / PRINT07 |
| R18 | Cloudflare live / no Vercel required | Staging subdomain, runtime compatibility ADR, durable cloud storage, safe Git deployment | 09 / DEP01–08 |
| R19 | Agent versus entire dashboard installation | Thin background agent + web dashboard, outbound HTTPS, signed updates, no browser needed | 06 / AG02, AG07 |
| R20 | Latency / performance | Measurable p95 budgets, streaming, atomic indexed scheduler, adaptive dispatch, physical time separate | 07 + 09 / PRINT10 |
| R21 | Frontend/backend mismatch / multiple coding tools | Shared API contract, canonical states and backend quotes, CI consumer contract and E2E tests | 00 / contract tests |
| R22 | QR link per shop / shop online state | Stable shop link and QR, dynamic availability, no upload/payment while unavailable | 00 + 05 + 07 / PRINT06 |
| R23 | Customer privacy and unsafe documents | Tenant isolation, no public object URLs, quarantine/scan, signed agent and deletion evidence | 01 / SEC02–07 |

## Suggested execution order and safe parallel work

1. Establish shared contract/ADR/migration plan and baseline tests (00). Fix P0 security (01), payment capture (02) and endpoint configuration (06) before real data. Cloud staging skeleton (09) may run in parallel without production access. 
2. Merchant KYC (03) + finance settlement adapter (02), printing engine (07) + agent sync (06), plan catalog (05) can be separate branches using agreed schemas. Merge backend contracts and migrations before generated clients. Use test provider stubs only in explicit test env. Partner program (04) depends on verified subscription ledger; WhatsApp (08) depends on validated quote/payment/print and entitlements.
3. Combine all branches in staging, regenerate clients/assets, run cross-module E2E and security tests. Test physical printer and provider sandbox; pilot only after approvals. If an agent is given one PRD alone, it may implement its workstream and contract-compatible interfaces but must report unimplemented dependencies, not create fake success or alter another module silently.

## Remaining decisions and signoff

- DB/topology selection, current provider account eligibility and exact fees, legal/tax fee approval, annual/lifetime scope and recurring add-ons, trial WhatsApp abuse budget, partner activation bonus matrix for four plans, retention/incident policy, operational support staffing and measured pilot SLOs. User monthly target and direct chat requirement are known; these other items not final. Lifetime ₹20×monthly and annual ₹10×monthly are proposals based on old formula. Customer fee disabled for pilot is earlier recommendation, not proof of formal approval. 
- Static review findings are grounded in inspected GitHub source; not a live penetration test. Agent root cause remains unconfirmed until logs/physical device. No actual repo changes, migrations, provider activation, payouts, deployment or physical tests performed by this PRD pack. Release owner must verify P0/P1 tests, provider and CA/legal approval, actual hardware and measured latency, backups, rollback and incident contacts before real payments/documents. A PRD cannot guarantee identical code generated by different tools; shared contracts, tests and integration CI enforce compatible observable behavior.
