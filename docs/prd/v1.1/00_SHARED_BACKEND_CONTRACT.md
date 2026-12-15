# Inkora — Canonical backend, frontend and agent contract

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

## A. Architecture and ownership

Recommended target: Cloudflare Workers/static assets for web/API edge, private R2 for documents, Queues for durable asynchronous triggers, one relational transactional DB (Supabase Postgres is proposed, not selected by fiat), isolated document conversion/validation compute, Windows service for physical printing. Existing Node HTTP + SQLite + timers is not a drop-in Worker. First inventory native modules, SQL transactions, filesystem and existing environment; choose managed Node origin behind Cloudflare for incremental pilot or migrate to Workers after parity. Do not use Cloudflare Queues as the canonical print queue: DB records and leases own truth. Never store document bytes in a queue. Durable cleanup and notification tasks use outbox, scheduled reconciliation and dead letter handling. Use environment-separated resources.

## B. Canonical model and constraints

Map existing tables first; names below are logical and not demands for duplicate tables. IDs globally unique; unique provider external ID scoped to provider account/environment; money never floating point.

| Aggregate | Required fields / invariant |
|---|---|
| Shop | id, lifecycle, timezone, feePolicyVersion, verified payment readiness; separate operational availability |
| User/member | verified identity, role, shop membership, permissions, session revision |
| Catalog / subscription | immutable planVersionId, cycle, entitlements, selected trial dates, mandate status, provider refs, next charge, current period; one effective snapshot per location |
| Device/printer | shopId, deviceId, hashed credential, key revision, last heartbeat, capability, spooler health, active mapping; one physical printer identity per shop |
| Upload/document | session, shop, group, reserved bytes, actual bytes, MIME/hash, validation state, private object ref, expiry, deletion status |
| Quote | shop/session, validated doc settings, rate/fee/policy versions, subtotal, discount, fees, tax, total, expiresAt; immutable on order creation |
| Order / payment | order id + quote, shop, source, payment status, fulfillment status; payment attempt and external order/payment IDs, expected amount/currency |
| Print group / attempt | immutable artifact hash, settings, target capability, lease generation, agent, state, spool reference, confirmed vs unknown output; one active claim/group |
| Finance | immutable journal entries, currency, order/payment/transfer/refund/payout refs, merchant payable and platform income separate, compensating corrections only |
| KYC | subject type/ID, provider account reference, requirements status, payout readiness, masked details; no raw sensitive ID by default |
| Partner | approved referral, locked attribution, plan/commission policy version, held/available/reserved/reversed ledger, beneficiary and payout references |
| WhatsApp | shop/phone ID/contact scope, conversation version, inbox dedup, outgoing action key, provider ID, allowance bucket, reserved/accepted/billable counters |
| Outbox/audit | eventId/aggregate/version, retry state, actor, correlation ID, redacted before/after and reason |

## C. State machines (canonical external names; map legacy names)

- Document: `Initiated → Uploaded → Validating → Ready | Rejected → DeletionPending → Deleted`. A paid unresolved job retains its required artifact; no deletion on mere download.
- Payment: `Pending → Authorized → Captured` or `Failed/Expired`; captured can lead to `RefundPending → PartiallyRefunded/Refunded`; disputes tracked separately. Order fulfillment: `Reserved → AwaitingPayment → Queued → Claimed → Processing → Submitted → ReadyForPickup → Collected`; `NeedsReview`, `Cancelled`, `Failed` allowed only by explicit transition table. Payment status and fulfillment status never conflated; PaidNeedsReview may be represented as captured + NeedsReview. Cash orders, if allowed by existing policy, separately authorized by owner; never masquerade as provider capture. WhatsApp requires online payment.
- Agent: `Unpaired → Pairing → Connected → Stale/Offline → Connected`, `Revoked` terminal until explicit re-enrollment. Device connected ≠ printer available. Printer states: `Idle/Busy/Paused/Error/Offline/Unknown`.
- Subscription: `TrialPending → TrialActive → Active`; `PaymentRequired/Grace/Expired/Cancelled` via verified billing events and policy; cancellation scheduled vs effective distinct. Mandate: pending/authorized/revoked/failed. KYC: NotStarted/Submitted/UnderReview/NeedsAction/Verified/Rejected/Suspended; payout readiness derived from provider and internal checks.
- Transfer/payout: `Requested → Reserved/Submitted → Processing → Settled/Processed | Failed/Reversed/Rejected`; Unknown remains pending reconciliation. Merchant transfer and partner payout have separate types; no universal “paid” shortcut.

## D. API / event surface and UX parity

| Operation (logical route; reuse existing) | Actor and response |
|---|---|
| GET /v1/catalog | public; version, localized prices/features, available cycles, exclusions, comparator savings, fee disclosure |
| GET /v1/public/shops/:id | public; fresh availability, public rates/version and supported formats |
| POST /v1/uploads/initiate, complete | scoped session; quota/expiry, validation status, asset metadata; no public bucket keys |
| POST /v1/orders/quote, checkout | scoped guest/customer; immutable quote, payment checkout ref, current order status, tracking authorization |
| GET /v1/orders/:id/status | authorized actor or scoped tracking; payment + fulfillment + reason, revision, fresh timestamp |
| POST /v1/billing/quotes | owner; selected plan/cycle, trial eligibility, exact next amount/date, version |
| POST /v1/agents/pair; shop-summary; jobs/claim; heartbeat; job events | pair challenge or scoped device; compatible versions, capabilities, claim/lease, transition ACK |
| GET /v1/owner/payments; /v1/owner/kyc | owner; readiness, masked details, provider refs, ledger/settlement breakdown |
| GET /v1/partner/wallet; POST /v1/partner/payouts | scoped partner; balances and request state, no raw bank data |
| provider webhooks | signature-authenticated; durable event receipt, async reconcile; no browser session required |

Canonical events: `document.validated`, `payment.captured`, `payment.refunded`, `job.queued`, `job.claimed`, `job.submitted`, `job.completed`, `job.needs_review`, `agent.heartbeat`, `subscription.changed`, `kyc.changed`, `transfer.changed`, `payout.changed`, `wa.quota.changed`. Event naming is a proposed schema; maintain adapters for existing names. Client receives only authorized scopes via polling/SSE/WebSocket, not entire DB state. Never expose signed download URLs or tracking tokens to analytics or unauthorized events. Polling is a fallback; use versioned reconnect/catch-up and conditional responses.

## E. Contract and integration tests

1. Schema validate every producer/consumer, including agent C# DTOs and frontend. CI compares generated clients and OpenAPI diff; incompatible change blocks merge unless versioned migration supplied. Use fixture parity: same order quote through Web/QR/WhatsApp yields identical total and status. Run exact catalog and entitlement tests on all pages and APIs.
2. Matrix test every state: pending, stale, offline, failed, partial, unknown, cancelled, expired, forbidden. UI shows same server state, actionable localized errors and no fake success. UI skeleton/loading does not grant permission; request failure retains last-known status as stale.
3. End-to-end synthetic test: choose plan → verify mandate → upload → validate → quote → provider sandbox capture → one claim → physical/test print evidence → pickup → file cleanup → ledger reconciled. Run same scenario for QR and WhatsApp. Test two shops and role boundaries.
4. Branch integration: pin baseline commit and contract version; backend changes first or contract-compatible stub with explicit test-only flag; frontend integrates against actual staging API before merge. Use one migration sequence, no conflicting migrations or duplicate columns. Run combined CI after each merge. Maintain `IMPLEMENTATION_STATUS.md` linking requirement IDs, tests and artifacts.

## F. Performance and rollout

Initial proposed pilot SLOs (not measured): p95 edge API reads ≤300 ms and lightweight mutations ≤500 ms under 3 shops/30 active sessions; verified capture persisted to queue p95 ≤2 s after webhook receipt; fresh agent claim p95 ≤3 s after eligible queue event when online; UI status update ≤3 s after committed event. Exclude user/provider/network wait, document transfer/conversion and physical print time from API SLO; report them separately. See printing/agent PRDs for end-to-end budgets. Load test 10 concurrent 100 MB group uploads with streaming/quota, 100 concurrent job status requests and duplicate delivery. Tune based on measured hardware/network; never promise zero latency. No production launch until security, provider, physical printing, contract and restore gates pass.

References: https://developers.cloudflare.com/workers/platform/limits/ ; https://developers.cloudflare.com/workers/best-practices/ ; https://developers.cloudflare.com/r2/api/s3/presigned-urls/ . These docs establish platform constraints, not proof of deployed account configuration.
