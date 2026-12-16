# PrintFlix pilot release checklist

Checked items have local test evidence. Open tasks require full acceptance, including those partially implemented. Keep real transactions disabled until release gates pass.

- [x] Render 36 route and language combinations in a VM and sample translated labels.
- [x] Check guest checkout, online eligibility, trial creation, expiry and retained disputed jobs.
- [x] Check two paired identities, device caps, claim isolation, review and revocation.
- [x] Compile the x64 agent and setup, read back the setup payload and process a synthetic two-page job through the EXE.
- [ ] Validate actual install, service recovery, reboot and uninstall on a clean Windows PC.
- [ ] Confirm printer identity across PCs, hardware capabilities, job completion, offline telemetry and reconciliation on real devices.
- [ ] Complete signed updates, rollback and production credentials.
- [ ] Test mobile browsers, accessibility and full translations. Check all roles and tenant isolation against the production database.
- [ ] Verify private R2 retention and deletion with a separate test bucket. Complete gateway sandbox, KYC and payout checks before production.

## PRD acceptance backlog

## PrintFlix Windows Agent | PRD WA-01

### Screen / UX requirements

- [ ] WA-UI-01: Shop dashboard Desktop Agent page: download signed PrintFlixSetup.exe, Generate Connection Code, show expiry, connected devices, last seen, version, printer count, revoke button. Enforce plan cap server-side.
- [ ] WA-UI-02: Installer: explain background service, permissions and supported OS; setup with least privilege practical, service auto-start and recovery, uninstall cleanly; no arbitrary remote shell.
- [ ] WA-UI-03: Pairing dialog: code input, Connect, loading, invalid/expired/used/cap exceeded states, retry with rate limit. Proposed six-digit one-use code, 5-minute expiry, server stores hash; consume atomically. Return scoped revocable device credential, encrypt at rest with Windows DPAPI or equivalent. Code not reused across computers.
- [ ] WA-UI-04: Tray: shop/device identity, connected/limited/offline status, printer list, last sync, diagnostic summary, update status, open dashboard, request support. No card/bank data.
- [ ] WA-UI-05: Printer setup: discover queues/capabilities (color, sizes, duplex, availability); owner maps manual routing or automatic mode. Offer explicitly labeled test page on selected printer during setup; no printing until setup consent. Dashboard shows pass/fail, not false physical confirmation.
- [ ] WA-UI-06: Recovery panel: job ID, requested pages/copies, confirmed output or unknown, pending pages, error reason, approve reprint/range or partial refund request, operator and timestamp. Do not display customer full phone or persist document preview.

### Functional requirements

- [ ] WA-01 Service: run independently of interactive session; recover on Windows restart; local SQLite WAL/journal for jobs, event outbox and checkpoints; startup reconcile outstanding leases and spooler job IDs. Do not reset print state on reboot.
- [ ] WA-02 Pairing: multiple devices per shop, per-plan caps, unique revocable device ID. Shared physical network printers may appear on multiple PCs; use stable registered printer identity where possible, require owner reconciliation for ambiguous hardware; do not count duplicate Windows queues as new physical printers without review.
- [ ] WA-03 Discovery/routing: manual mapping has priority, otherwise choose compatible ready printer by supported settings and queue. Check paper/color/duplex requirements; never downgrade paid settings silently. Send shop notification before auto-switch where possible; if notification delivery fails, record event; safe failover only for work not submitted or explicitly verified unprinted.
- [ ] WA-04 Job lifecycle: queued → leased → downloading → ready → submitted → printing → completed/failed/needs_reconciliation; cancelled only with safe state transition. Backend atomically assigns job to one agent, lease includes fencing token and expiry. Renew while working. An expired lease for submitted/unknown job MUST NOT permit automatic second print; reconcile first. Persist spooler ID and attempt ID before/after submission as far as API permits; crash between them is uncertain, never assume not printed.
- [ ] WA-05 Download: short-lived scoped R2 URL from backend; validate checksum, file type and size; secure ACL-protected temp directory. Rendering for printing may read document bytes locally but no analysis of offline document content, no transmission of content to admin or telemetry. Use safe renderer without arbitrary document macros; PDF first, images if tested. Retry downloads with backoff and checksum check.
- [ ] WA-06 Print: apply immutable order settings, copies, page ranges, duplex, color and paper size. Track logical pages vs impressions vs physical sheets; Windows spooler completion may mean accepted by spooler, not physically printed. Use printer telemetry if reliable; otherwise mark estimated/unknown and request operator confirmation for failures. Do not represent driver-reported counts as verified physical output.
- [ ] WA-07 Offline monitoring: subscribe to Windows print events/queue and optional supported printer counters; collect minimal metadata: event_id, device_id, printer_id, observed time, pages/copies/color mode (nullable if unavailable), job status, confidence/source. Exclude filenames, document text/image and Windows username. Deduplicate network-shared queues; unsupported metrics flagged unknown. Compute estimated shop revenue only after rate mapping; employee marks Cash/UPI paid manually. Internet outage: queue events locally and batch upload after reconnection.
- [ ] WA-08 Failure: paper out, jam, printer offline, PC crash, power loss, disk full, corrupt PDF, expired credential, cloud error all produce explicit reason and recovery status. Example 20 requested/8 confirmed: only remaining 12 may be reprinted after reliable evidence/owner approval. Uncertain output → prompt. Partial refund via backend, not local money operation. New cloud orders unavailable when no eligible fresh agent; already downloaded paid jobs may continue under valid lease/reconciliation rules.
- [ ] WA-09 Cleanup: after confirmed success/cancellation, delete local temporary files and notify backend to delete cloud copy; background retry if deletion fails. Keep only metadata. Pending jobs retain files only within configured policy; cleanup must not delete a job being safely recovered.
- [ ] WA-10 Update: signed release manifest and installer, verify publisher/hash/signature; download staged, do not interrupt active print jobs; block new claims during maintenance, drain safely. Canary rollout, health check, rollback previous version if possible; report status. Automatic background updates without per-update approval, owner notification; configurable scheduling proposed. Remote restart only allowlisted command, authorized and audited, wait for safe queue state; no remote arbitrary execution.

### Local data / security

- [ ] SQLite: device_config (no plaintext secret), jobs(job_id,attempt_id,lease,spooler_id,state,checkpoint), outbox(event_id,payload,next_retry), printer_cache, update_state. Encrypt sensitive local secrets, restrict file ACL, redact logs. Rotate/revoke credentials; server authorizes each call; no cross-tenant job access. Keep logs 30 days proposed, size capped. Test and production credentials isolated.

### Acceptance tests (real hardware required)

- [ ] WA-T01: installer/pair/reboot/logout; service survives and appears online.
- [ ] WA-T02: two computers claim same queued job simultaneously; exactly one claims; shared printer counts deduplicate.
- [ ] WA-T03: invalid/expired/replayed code denied.
- [ ] WA-T04: correct color/BW/duplex/range/copies on tested printer.
- [ ] WA-T05: printer jam before submission reroutes with notification; after uncertain submission never duplicates.
- [ ] WA-T06: disconnect internet/reboot while printing; local events persist; reconnect reconciles without double print.
- [ ] WA-T07: offline print records no document content, unknown metrics remain unknown.
- [ ] WA-T08: update while printing defers; signed bad update rollback; unsigned update rejected.
- [ ] WA-T09: revoke device prevents new claims; plan cap enforced.
- [ ] WA-T10: payment mock → one real print → status → verified deletion; actual Razorpay Test Mode only after these pass.

### Release blockers

- [ ] Existing code and printer models not inspected; physical output confirmation varies by driver/device. Test Windows service printing under real service identity, per-user printer mappings, network printers and hardware. Do not claim reliability until validated. Shared commercial contract: single shop, plan ₹99 1/1, ₹399 2/4, ₹999 unlimited; test/trial caps TBD. Related specs: TRD, owner, subscription, customer, refund.

## PrintFlix Super Admin | PRD SA-01

### Screens

- [ ] /admin overview: active/trial/expired/suspended shops, customers (unverified identifiers not unique people), online/offline pages and orders, color/BW/unknown, shop GMV vs PrintFlix subscription income vs gateway costs/refunds, agent/printer status, failed jobs, storage, open tickets. Daily/weekly/monthly/custom date filters, IST display, UTC storage, last updated and confidence labels. Drilldown to filtered lists; pagination and export subject to permission.
- [ ] /admin/shops: search, filter plan/status/location, shop ID, dates, KYC state, device/printer counts, masked contact as appropriate; details show business summaries, subscription, jobs and audits. Suspend/reinstate with reason, confirmation, impact preview; do not delete accounts/history on expiry.
- [ ] /admin/orders: job/attempt timelines, payment status, pages/settings metadata, failure evidence, refund/dispute reason. No customer file download or content. Retry only verified unprinted work; uncertain output needs owner confirmation.
- [ ] /admin/devices: last heartbeat, version, capabilities, health, queue, commands. Allowlisted restart/update commands, rollout/canary health, audit and result; offline not falsely marked healthy. /admin/printers separate physical vs queue identity, unknown status supported.
- [ ] /admin/finance: subscription revenue, shop GMV, fee/tax, Route transfer/settlement, refunds, reconciliation, exports, payout approvals, anomalies; immutable ledger. Do not confuse GMV with PrintFlix income.
- [ ] /admin/partners: pending applications, approve/reject with reason, referral attribution and disputed changes, KYC status (no raw document access by default), tier, commission/payout ledger, manual/auto mode and audit.
- [ ] /admin/support: ticket categories, priority, owner, SLA, notes, linked IDs, status/escalation; sensitive data redacted. /admin/infra: API, DB, storage, job backlog, webhook lag and agent health; metric source and timestamp shown; alert thresholds proposed in TRD.
- [ ] /admin/team: invite, role, permission scopes, revoke, MFA, audit search, session revocation. /admin/settings: versioned plan/policy configuration, staged publish, no retroactive silent changes.

### Subscription & Plan Builder — confirmed Super Admin capability

- [ ] Route: `/admin/plans`. Plans must be database-driven, not hardcoded in frontend, agent or checkout. Founder/Super Admin can create, edit, duplicate, preview, publish, archive and restore plan versions. Do not delete a version referenced by purchases.
- [ ] Edit public name, description, badge, display order, availability, localized EN/HI/GU marketing text and included/excluded feature descriptions. Configure monthly, yearly and lifetime prices independently in INR, day-pass price, trial/grace rules and add-on prices. Maintain separate effective dates and visibility for each billing option.
- [ ] Configure actual enforceable entitlements: max agents, printers and employees; unlimited flags for supported resources; enabled features such as analytics, remote management, automation and reports. Feature keys must come from the implemented feature registry; arbitrary new display text must not grant an unimplemented capability. Preserve unlimited pages/orders in existing committed plans. A new plan or changed entitlement must be explicitly versioned.
- [ ] Current initial catalog: Cyan ₹99/month, ₹990/year, ₹1,980 lifetime, 1 agent/1 printer; Magenta ₹399/month, ₹3,990/year, ₹7,980 lifetime, 2 agents/4 printers; Yellow ₹999/month, ₹9,990/year, ₹19,980 lifetime, unlimited agents/printers/employees for one shop location. Day pass ₹29, full features; trial 30 days; additional printer ₹149/month, additional agent ₹99/month; add-on rules and trial/pass caps remain subject to existing pending decisions. No ₹299 plan.
- [ ] Provide separate per-shop subscription management: inspect current plan/version, schedule upgrade/downgrade, extend trial, grant time-limited complimentary access, suspend or restore access. Manual adjustments require reason and audit; never mark a payment successful without provider confirmation. Preview financial and device-limit impacts before saving.
- [ ] Draft → validate → preview → publish, with explicit effective date; allow rollback by publishing a new version. Show affected shops and active subscribers, provider billing changes, taxes/discounts and entitlement differences. Public pricing page and checkout read the published catalog; Agent and APIs enforce server-calculated entitlements. Reject stale checkout quotes and preserve paid order snapshots.
- [ ] Proposed customer protection: price/feature changes apply to new purchases immediately after publication; existing prepaid terms and lifetime entitlements remain intact unless lawful, expressly agreed changes apply. Recurring price changes apply at an eligible future renewal only after required notice/consent and mandate/provider checks. Never silently change existing agreements. Downgrades above device limits should prevent new device pairing and prompt owner to choose devices; never interrupt a job already printing. Final migration/notice rules require commercial/legal approval.
- [ ] Data contracts: `plans`, `plan_versions`, `plan_prices`, `feature_registry`, `plan_entitlements`, `addon_versions`, `subscription_entitlement_snapshots`, `subscription_change_requests`, `billing_quotes`, `audit_events`. Store money as integer paise; unlimited as explicit flag, not a magic number. Every publish/change records actor, reason, effective timestamp and before/after; high-risk changes require re-authentication. APIs: GET/POST `/v1/admin/plans`, PATCH `/v1/admin/plans/{id}/draft`, POST `/v1/admin/plans/{id}/preview`, POST `/v1/admin/plans/{id}/publish`, POST `/v1/admin/shops/{id}/subscription-changes`, GET `/v1/catalog`, GET `/v1/shops/{id}/entitlements`. All mutation routes restricted to Super Admin unless explicitly delegated later.
- [ ] Acceptance tests: draft edits never alter live prices; published changes appear in catalog without a code deploy; backend rejects unauthorized feature use and extra pairing even if UI is bypassed; active prepaid/lifetime snapshots survive new version publication; stale quotes cannot create wrong-price payment; failed provider changes remain pending rather than falsely successful; manual change and rollback audited; unauthorized admin cannot publish or grant access.

### Permission matrix

- [ ] Super Admin full administrative configuration, not ordinary document access; Sales leads/onboarding/referral status, no bank data or pricing changes; Support tickets/order metadata, no payout approval; Technical agent/printer health/restart/update, no financial adjustment; Finance reconciliation/refunds/payouts, no arbitrary device access; Marketing campaign/coupon settings; Analyst read-only aggregated reports. Role checks on backend and database, not only menu visibility. High-risk refunds/partner attribution changes/payouts require explicit confirmation and reason; dual approval threshold proposed, TBD.

### Acceptance tests

- [ ] SA-T01 automatic new shop appears trial without approval.
- [ ] SA-T02 filtered totals match ledgers; unknown offline colors not invented.
- [ ] SA-T03 Support cannot change price or approve payout; Analyst cannot mutate; other-shop isolation.
- [ ] SA-T04 duplicate webhook affects totals once.
- [ ] SA-T05 offline device shown stale and restart not reported successful without ack.
- [ ] SA-T06 partner approval and referral correction audited.
- [ ] SA-T07 refund/print retry respects recovery and no duplicate.
- [ ] SA-T08 audit and exports redact PII and file contents.
- [ ] SA-T09 simulated provider/API errors show degraded data, never mock production success.

## PrintFlix Shop Owner Dashboard | PRD SO-01

### Roles

- [ ] Owner full shop-scoped access, only owner can change prices, bank/payout configuration and approve discretionary refunds. Employee separate login and restricted job operations; reports owner-only by default, owner may grant trusted employee view-only. Employee sees refund status, cannot approve discretionary refund. No customer full mobile number; show masked last four where needed. No cross-shop data.

### Screens and workflows

- [ ] Overview: today/date-filtered online/offline orders, logical pages/impressions/sheets (label correctly), B/W/color/unknown, gross receipts, gateway fees, refunds, net settlement, estimated costs/profit. Cost inputs owner-configured; estimates explicitly labeled. No inference that detected offline print equals paid sale.
- [ ] Live Orders: paid online orders auto-queued; list order token, customer display name, masked contact, price, printer/device, job progress, timestamps, status, error. Handover mark separate from print completion. Search and status filters. Failed print recovery shows confirmed vs unknown pages and owner decision; safe retry/reprint/partial refund. Manual cancellation only eligible pre-start; automatic timeout/refunds not blocked by owner approval.
- [ ] Offline Sales: agent imports minimal printer metadata; show proposed price from owner rates and confidence; employee confirms correct counts and Cash/UPI received, marks Paid. Manual edits audited; offline UPI is manually reported, not gateway verified. Distinguish print activity vs payment. Deduplicate events.
- [ ] Printers: list physical printers and per-device queues, auto/manual mapping, capability and status, test print, disable from routing, notification on failover. If no compatible available device, stop new paid orders. Only registered devices within entitlement can accept jobs.
- [ ] Desktop Agent: download setup, generate single-use code for each computer, status/version, revoke/replace; agent caps enforced server-side. Show instructions and error states; test page setup with consent.
- [ ] Pricing: owner controls rates for B/W/color/paper size and duplex if offered. Version rates; server creates immutable quote before checkout, notify if stale. No employee edits. Show all fees before confirmation; GST treatment pending.
- [ ] QR: stable shop URL and printable/downloadable QR, copy/share link; shop name/hours/location and availability. Change display name without changing stable link. Closed/offline page blocks upload/payment.
- [ ] Payments: online payment/refund/settlement and offline receipts; provider onboarding/KYC status; linked account and masked bank details; request withdrawal only if provider-approved available funds/settlement configuration permits. Do not implement unlicensed stored-value wallet. Show processing/settled/failed and reference IDs. Default regular settlement per provider; reconcile to ledger.
- [ ] Subscription: current plan/device quotas, trial end, renewal, upgrade, add-ons now or next billing cycle, invoices, 3-day grace countdown, expired read-only account access. Ordinary Windows printing not blocked. No new PrintFlix service after grace.
- [ ] Team: invite/revoke employee, role, trusted reports view-only; access changes server-side immediate for sensitive actions. Reports: owner exports daily/weekly/monthly/custom, redacted customer identifiers. Settings: shop identity, public business contact, hours, notifications, language EN/HI/GU, support.

### Data/API

- [ ] GET /v1/shops/{id}/overview, /orders, /devices, /printers, /reports; PUT /rates (owner only, revision), POST /offline-sales/{id}/mark-paid, /devices/pairing-code, /employees/invite, /refunds/request, /withdrawals/request. All shop_id scoped, role checked, idempotency for money/print actions, audit events. Tables: shops, memberships, rates, devices/printers, orders/jobs, offline_events/sales, payments/refunds/transfers, subscriptions, add-ons, employee_permissions.

### Acceptance tests

- [ ] SO-T01 staff cannot change pricing, grant access or approve refund.
- [ ] SO-T02 owner can grant/revoke report viewer.
- [ ] SO-T03 two agents one shop with correct cap; dashboard closed does not stop service.
- [ ] SO-T04 offline event replay does not duplicate sale; manual cash/UPI shown separately.
- [ ] SO-T05 old order retains price after rate change.
- [ ] SO-T06 expired shop login and reports work; new service denied after grace.
- [ ] SO-T07 QR remains stable and blocks checkout when unavailable.
- [ ] SO-T08 withdrawal provider failure not shown as paid.
- [ ] SO-T09 EN/HI/GU layouts and accessible keyboard controls.

### Open issues

- [ ] Actual existing dashboard screens not inspected; grace new orders and lower-tier feature gates not confirmed. Shop withdrawal requires Route/provider approval. Subscription and agent shared contract in TRD; no ₹299 plan.

## PrintFlix Customer Website and QR Ordering | PRD CW-01

### Route and identity

- [ ] One hosted web app; /s/{stable_shop_slug} resolves to immutable shop_id. Permanent QR auto-generated at shop registration. No separate subdomain required. Show shop name, business contact, address, availability, rates and policies. A customer uses guest flow: name + mobile, no OTP/password/account; mobile is unverified. Remember name/number on same browser via scoped consent-aware session, offer forget/change; do not expose full phone to shop. Order tracking uses high-entropy signed token, not phone or predictable order ID. No public order search by phone.

### Steps

- [ ] 1. QR → resolve shop, check active entitlement, opening state, verified payment onboarding and recent compatible agent/printer health. If unavailable, show localized closed/offline message; disable upload/payment server-side, not just UI. No advance paid orders for offline shop.
- [ ] 2. Enter/restore guest name + number (format check, not proof of ownership), privacy notice and language. Avoid unnecessary PII; no marketing consent by default.
- [ ] 3. Upload file group (100 MB maximum per group, number of files within size; total session abuse quotas proposed). Backend issues short-lived private R2 upload URLs; verify completion, content type/size/hash and safety. Display progress/retry/remove. Accepted formats proposed PDF/JPEG/PNG; reject corrupt/password-protected or unsupported files clearly. No execution of uploaded macros. Unpaid upload expiry 30 minutes with new entry if expired.
- [ ] 4. Settings: group/file controls for B/W/color, copies, page range, paper size, orientation, duplex if supported; preview if safe and available. Page count verified by backend or trusted parser, not client alone. Auto color-page detection and editing beyond baseline are proposed, not confirmed. Show quote breakdown and taxes/fees before payment, quote expiry, policy links, explicit confirmation.
- [ ] 5. Create Razorpay test/live order server-side; payment status pending/success/failure. Client success callback is not proof; verified captured payment and exact amount/currency required. Check availability again before payment and reconcile race if unavailable afterwards; full eligible refund if no fulfilment. No duplicate print on retry or duplicate webhook.
- [ ] 6. Track live via order token: paid, queued, printing, completed, ready for pickup, failed, cancelled, refund initiated/processed/failed. If no start in 15 minutes, atomic safe cancel/full refund or reconciliation if print status uncertain. If voluntarily cancelled before print begins, refund rule per approved policy; default no fee deduction until review. After physical start discretionary cancellation disabled, statutory remedies preserved.
- [ ] 7. Pickup: order reference, shop contact and issue button. Quality complaint → eligible free reprint; partial failure → verified remaining pages or refund unprinted portion. Temporary file deleted after success; quality reprint may require customer re-upload. Retain metadata only.

### API and entities

- [ ] GET /v1/public/shops/{slug}; POST /guest-sessions; POST /uploads/initiate; POST /uploads/{id}/complete; POST /quotes; POST /orders; POST /orders/{id}/payment; GET /track/{token}; POST /track/{token}/cancel or /issue. Token scoped to order/shop, rate-limited, expires; no exposed R2 keys. guest_sessions, customers (unverified), upload_groups/files, quotes, orders, payment_attempts, print_jobs, issues, policy_acceptances. Price in integer paise, INR; snapshot rates/settings/policy versions.

### Acceptance tests

- [ ] CW-T01 correct stable QR opens correct shop; wrong shop token denied.
- [ ] CW-T02 offline UI and backend reject upload/payment.
- [ ] CW-T03 100 MB group limit and expired unpaid files delete; active payment race handled safely.
- [ ] CW-T04 same browser remembers details, forget works, no OTP.
- [ ] CW-T05 client tampering with price/size rejected.
- [ ] CW-T06 duplicate callbacks/webhooks one paid order/print.
- [ ] CW-T07 15-minute timeout not racing physical print.
- [ ] CW-T08 full phone and file paths not exposed.
- [ ] CW-T09 failed gateway shows pending/retry, no second charge.
- [ ] CW-T10 translations, mobile layout, payment/error accessibility.

### Pending

- [ ] Exact guest retention, format support, page editing scope, quote lifetime, timeout start definition and grace access require product validation. Proposed timeout clock starts after verified captured payment. Related TRD, refund policy and payment PRD.

## PrintFlix | Subscription and Pricing PRD

### Confirmed product rules

- [ ] | Plan | Monthly | Yearly | Lifetime | Agents | Printers |
- [ ] |---|---:|---:|---:|---:|---:|
- [ ] | Cyan | 99 | 990 | 1980 | 1 | 1 |
- [ ] | Magenta | 399 | 3990 | 7980 | 2 | 4 |
- [ ] | Yellow | 999 | 9990 | 19980 | Unlimited | Unlimited |
- [ ] All paid plans include unlimited pages/orders; Yellow includes unlimited employees and premium features, one shop location. No ₹299 plan. Annual = monthly × 10; lifetime = annual × 2 for initial catalog. One-day full-feature pass ₹29; no partner commission. Automatic 30-day trial. Extra printer ₹149/month; extra agent ₹99/month; not needed for Yellow. Activate now after successful payment or schedule next renewal. Proposed immediate add-on pricing: prorate remaining cycle, display exact amount before purchase. Three-day grace period, followed by restricted service; login/history retained and ordinary Windows printing unaffected. New paid orders during grace require decision before launch. No PrintFlix commission on printing revenue; actual payment fees separate.

### Screens and workflows

- [ ] Public pricing: localized plan cards, billing period selector, feature matrix, taxes/fees, location restriction, renewal and lifetime scope; price version fetched from backend.
- [ ] Owner subscription page: trial/active/grace/expired status, plan snapshot, dates, device counts, usage, add-ons, invoices, payment history, renewal/upgrade/downgrade controls. Only owner can purchase or change plan.
- [ ] Checkout: server computes quote from current version, checks eligibility, returns expiring quote; payment confirmation verified on backend. Never trust browser success callback or amount. On payment capture, create entitlement snapshot transactionally and emit event once. If payment arrives after quote expiry, reconcile before granting service or refunding.
- [ ] Device limits: count distinct active physical printers and paired agents per shop, not duplicate Windows queues. Enforce on pairing and routing server-side. On downgrade, ask owner which devices to keep; do not interrupt accepted jobs. Unlink/revoke device safely.
- [ ] Admin plan builder: draft versions, price and translated content, actual supported entitlement keys, add-ons, availability, effective date, publish preview, permission and audit log. Existing paid entitlements remain pinned; future renewals use disclosed applicable versions. Cannot create executable features through a text description alone.

### Data and APIs (proposed contracts)

- [ ] Tables: plans(id,slug,status); plan_versions(id,plan_id,version,effective_at,features_json); plan_prices(id,version_id,period,amount_minor,currency); subscriptions(id,shop_id,price_id,status,start_at,end_at,grace_end_at,entitlement_snapshot); addon_catalog; subscription_addons; billing_quotes; invoices; payments; subscription_events. Store amounts as integer paise, timestamps UTC; use explicit unlimited flag/null, not a magic number. Unique provider payment IDs and event IDs. Owner scoped access; finance/admin roles restricted; all mutation through verified server.
- [ ] Endpoints: GET /v1/plans; GET /v1/shops/{id}/subscription; POST /v1/billing/quotes; POST /v1/billing/checkout; POST /v1/subscriptions/changes; POST /v1/admin/plans/{id}/versions; POST /v1/admin/plans/{id}/publish; POST /v1/webhooks/razorpay. Validate shop membership, idempotency, signatures and quote version.

### Acceptance tests

- [ ] 1. Cyan rejects second active agent/printer unless entitled add-on; Magenta permits 2 agents/4 printers; Yellow has no commercial device cap.
- [ ] 2. Failed payment never enables entitlements; duplicate webhook cannot extend twice.
- [ ] 3. Published prices update new checkout and localized cards, not already-paid snapshot.
- [ ] 4. ₹29 pass expires after defined one-day period and produces no commission.
- [ ] 5. Add-on scheduled for next renewal does not activate early; immediate paid add-on updates agent authorization.
- [ ] 6. Expired owner can login/export history; new PrintFlix jobs denied after grace; Windows native printing untouched.
- [ ] 7. Unauthorized employee cannot change plan; another shop cannot read invoice.

### Pending before production

- [ ] Trial/day-pass device caps, exact one-day clock, lower-plan feature differences, lifetime scope and support terms, add-ons on annual/lifetime, upgrade credits, cancellation/refund of subscriptions, automatic renewal mandates, applicable GST and Route fees. Do not invent these in production. Lifetime unit economics require approval.

## PrintFlix | Partner Program and Wallet PRD

### Confirmed commercial rules

- [ ] First paid monthly activation: Cyan ₹50; Magenta ₹200; Yellow ₹400. ₹29 day pass: no commission.
- [ ] 1–10 active paying referred shops: 10% renewal commission; 11+ active paying shops: 15%. Recompute tier as active count falls/rises; lifetime eligibility while referred shop renews, not guaranteed earnings. Lifetime plan has no renewal. Proposed: snapshot tier at payment event; do not retroactively reprice ledger.
- [ ] Monthly to yearly/lifetime upgrade: extra ₹200 plus discussed percentage (10% explicitly discussed; interaction with 15% tier pending). One-time upgrade bonus per shop proposed to prevent cycling. Direct first annual/lifetime sale commission unresolved.
- [ ] Commission pending for 7 days after confirmed payment; available afterward if valid. Minimum withdrawal ₹500. Manual and automatic payout modes, initial manual mode proposed; verified KYC required before payouts. Partner can earn while KYC pending. Refunds/chargebacks reverse related commission.
- [ ] Unique code/link; shop can enter at registration or first paid subscription. Lock referral after first successful paid subscription. Only authorized Super Admin may resolve genuine disputes; audit old/new partner, reason and financial correction. No self-referral or duplicate reward.

### User journeys

- [ ] 1. Apply: name, phone, email, city, optional college; terms acceptance. Application pending until approved; rejection with reason and resubmission as appropriate. Approve creates unique code and partner access.
- [ ] 2. Dashboard: active/trial/expired shops, tier progress, earnings chart, pending/available/reserved/paid amounts, referral code/link/QR, renewal schedule, activity.
- [ ] 3. My shops: only own referred shops; name, address, business contact number with appropriate notice, subscription status and renewal date, direct call link. No customer mobile, files, bank data or shop printing revenue. No ability to change shop subscription.
- [ ] 4. KYC: collect minimum provider-required identity/tax data via provider-approved process; verified UPI/bank beneficiary as supported. Store references/status rather than identity documents wherever possible. Never display complete bank/PAN details to unrelated users.
- [ ] 5. Withdraw: validate verified KYC, available balance >= ₹500, verified beneficiary; reserve funds atomically, request payout, await provider status. In manual mode finance approves/rejects; in auto mode policy checks trigger provider request. Failed payout releases reservation exactly once; unknown result remains pending until reconciled. No claim that UPI or instant payout is available without provider confirmation.
- [ ] 6. Admin: approve applicants, suspend fraud, manage tier rules/bonus catalog versions, review referrals and payout requests, reconcile financial ledger and audit changes. Finance access separate from sales.

### Acceptance tests

- [ ] Pending partner cannot generate active referrals; approved partner can.
- [ ] 10 active shops produces 10%; 11 produces 15%; drop to 10 returns to 10% for future eligible renewals.
- [ ] First ₹399 monthly yields exactly ₹200; subsequent ₹399 renewal at 15% yields ₹59.85; replay yields no duplicate.
- [ ] Day pass yields zero; refund before release reverses pending commission.
- [ ] KYC pending or ₹499 available rejects withdrawal; concurrent ₹500 withdrawals cannot overspend.
- [ ] Partner cannot see another partner's shops or any customer personal data. Referral cannot change via ordinary checkout once locked.
- [ ] Provider timeout never marks payout paid; signed status/reconciliation confirms.

### Pending

- [ ] Tier count treatment of lifetime/day pass/grace, annual/lifetime direct acquisition commission, commission basis excluding taxes/credits, tier rate on upgrade, bonus frequency, withholding/tax reporting, payout provider eligibility and costs. No production payouts until resolved.

## PrintFlix | Login and Authentication PRD

### Scope

- [ ] Separate account access for Shop Owner, invited Employee, approved Partner and authorized Admin. Guest customer scans shop QR, enters name and unverified mobile without OTP, no mandatory login. Remember details on same browser with clear edit/forget option. Never use unverified mobile as proof of identity or allow lookup of prior orders solely by number. Language EN/HI/GU. Reuse existing login UI after inspecting repository.

### Screens

- [ ] Login: role-appropriate entry, email/phone identity supported by verified provider configuration, password or approved login method, reset, validation, language switch, privacy/terms links. Exact owner/partner credential method pending; proposed verified email/password. Admin MFA recommended and required before production privileged access.
- [ ] Shop registration: owner identity, shop name, location/business contact, terms consent; account and 30-day trial automatically activated, stable shop page/QR. Payment readiness separate KYC process. Prevent duplicate abuse without blocking ordinary registration.
- [ ] Employee: owner creates invitation with scoped permissions; accept via expiring single-use link. Owner can revoke. Pricing owner-only; analytics owner-only by default with delegated view-only permission. No shared password.
- [ ] Partner: registration → pending manual approval → active portal; KYC before withdrawal. Rejected/suspended state shows reason/support route.
- [ ] Admin: no public self-signup; authorized invitation, MFA, role assignment, audit and session revocation. Roles Super Admin, Sales, Support, Technical, Finance, Marketing, Analyst. Default deny.
- [ ] Guest: signed scoped order/session token; never expose full mobile to shop. No actual document access for admins. Clear remembered details on shared device.

### Technical design

- [ ] Supabase Auth for authenticated users, backend verifies token claims and current membership for sensitive operations. Tables profiles, shop_memberships, role_permissions, employee_invites, partner_applications, consent_records, device_pairings, guest_sessions. No secret/service-role credentials in frontend/agent. RLS by shop and user; partner restricted to own referrals; protected admin APIs. Rate limits, generic auth errors, reset tokens, logout, revocation. Device pairing is independent machine credential, not owner password. Expiring single-use pairing code, rate-limited attempts; issue revocable token stored with OS protection.

### Acceptance tests

- [ ] New owner gets trial and stable QR without manual approval; KYC gates payments separately.
- [ ] Employee cannot edit pricing; delegated analytics view cannot mutate.
- [ ] Partner pending cannot use active referral; admin route rejects normal account.
- [ ] Cross-shop access fails even with guessed identifiers; expired/revoked session rejected on sensitive operation.
- [ ] Guest QR works without OTP; remembered fields can be erased; one guest cannot view another order by phone number.
- [ ] Error messages accessible and localized; passwords/tokens not logged.

### Pending

- [ ] Exact sign-in credential options, MFA recovery and identity verification process, guest session lifetime, rate-limit values, user deletion policy. Do not deploy unsafe defaults.

## PrintFlix | Technical Requirements Document

### Priority and architecture

- [ ] Windows Agent is the critical path. Build mock order API and run physical printer tests before Razorpay sandbox, then production. Inspect existing repo before selecting frontend framework or rewriting. Shared central multitenant PostgreSQL on Supabase (Auth, Realtime); Render frontend/backend; private Cloudflare R2 temporary document objects; C#/.NET Windows Service + tray + SQLite; Razorpay payments/Route and separately approved payout service. Separate staging and production credentials, DB, buckets and webhooks. Git version control; CI and rollback. Domain example only: inkora.in/s/{slug}, /dashboard, /admin, /partner, /download, api.inkora.in.

### Data model and isolation

- [ ] Use UUID primary keys, shop_id foreign key on tenant-owned entities, UTC timestamps, monetary amounts in paise. Main entities: shops, shop_memberships, profiles, roles, consent_records, guest_sessions, customers (restricted phone), shop_prices, orders, order_groups, order_files, print_jobs, print_attempts, agents, printers, device_pairings, heartbeat_latest, offline_print_events, subscriptions, plan_versions, plan_prices, subscription_addons, payments, refunds, settlements, partners, shop_referrals, commission_events, wallet_entries, payout_requests, audit_events. Apply unique shop slug and provider IDs; index (shop_id,status,created_at), (agent_id,status), referral and payment IDs. Transactional invariants and RLS for all exposed tables. Service secrets backend only; verify membership/permissions on each API. No actual document access for routine admin. Mask shop-visible phone. Use aggregated analytics, not raw content.

### Job and payment state machine

- [ ] Guest QR → shop availability + entitlement validation → quote → signed short-lived R2 upload URL → validate MIME/size/page metadata (sandbox parser; no public bucket) → server quote → verified captured payment → create order/job atomically via idempotent webhook → agent claim → download authorized file → spool → progress/completion → delete file and update history. Proposed states: draft, payment_pending, paid, queued, claimed, spooling, printing, needs_confirmation, completed, cancelled, failed, refund_pending, refunded. Financial and print statuses separate. Lease acquisition atomic; per-attempt fencing token; never reassign a job with uncertain physical start simply because lease expired. On printer fault notify owner and switch safe unstarted jobs to compatible printer. Partial print needs trusted evidence or owner confirmation before reprint/refund. Physical output not always observable via Windows spooler. No claim of universal printer compatibility.

### Local agent

- [ ] SQLite durable queue, WAL, event outbox, attempts, device identity; ACL-protected temporary files; OS secure token storage. Native spooler monitor metadata only for external jobs; don't open documents to inspect contents. External print count/color may be unknown, mark estimates. Online files must be processed locally to print; do not transmit contents to monitoring. Store event ID/device ID for deduplication after reconnect. Agent remains alive without browser; offline previously verified jobs may continue according to recovery rules; no new paid orders when shop unavailable. Signed updates, staged rollout, idle-only restart, rollback; remote commands allowlist, signatures/expiry/audit, no generic shell.

### Payments, retention and security

- [ ] Server-side webhook signatures and event deduplication; reconcile with provider API. Printing proceeds only on verified captured payment and order eligibility. If shop goes offline mid-checkout, reconcile/refund rather than leave funds stranded. Route linked-account onboarding and settlement subject to provider approval; shop withdrawal request only where supported, no internal customer-money custody by default. Partner ledger separate from shop settlements; no payout without verified beneficiary/KYC. Provider fees and terms not verified in this build pack; do not assume 2%+GST covers Route or payout fees. Private R2, scoped signed URLs, delete on confirmed success/cancel, expire unpaid upload 30 minutes, recovery TTL pending; never delete unresolved paid jobs before safe resolution. Group max 100MB. Monitor cleanup and retry deletion. Account/business data retained per approved policy, technical logs proposed 30 days, financial retention legal review. Mask sensitive logs; encrypted transit, secret rotation, least privilege, audit and backup restore tests.

### Deployment and release gates

- [ ] 1. Local agent tests: Windows reboot, browser closed, test page, multi-device pair, printer unplug, paper out, spooler crash, power loss, duplicate command, offline queue, signed upgrade rollback. 2. Staging DB migrations and API contract tests, cross-tenant security tests, R2 lifecycle and load tests. 3. Integrate Razorpay sandbox and webhook/reconciliation tests. 4. Trial pilot with actual printers, measure physical success, duplicate/uncertain jobs, recovery and privacy. 5. Production approval, verified provider agreements, policy review, monitoring and incident runbook. Separate credentials; no test payments in live. Backups daily proposed, verify restore; temporary R2 files not backed up unless recovery policy explicitly requires it.

### Observability and acceptance

- [ ] Metrics: active agents, heartbeat age, claim latency, printing outcomes, unknown counts, upload/delete errors, payment reconciliation discrepancies, API latency/error rate, queue depth, DB capacity, payout failures. Admin sees metadata not file content. Alerts on outage and payment/print mismatch. Test duplicate webhooks/claims, agent crash after spool, token revocation, tenant isolation, concurrent withdrawals, expired subscription, interrupted upload, stale agent at checkout. No release until physical print tests pass. Existing repository, provider contracts and actual printer hardware not inspected; exact framework, tax, capacity and retention settings remain open.

## PrintFlix | Payment, Settlement and Legal Implementation PRD

### Payment architecture

- [ ] Backend mediates Razorpay; Windows Agent never receives provider secret. Separate printing collections, SaaS billing, partner commission and payouts. Printing fees belong to shop; PrintFlix transaction commission zero. Discussed baseline gateway 2% + GST on fee; actual contract and Route charges require confirmation. Route linked accounts/verified bank beneficiary where eligible. Shop requests withdrawal if provider permits, regular settlement otherwise. Never promise arbitrary withdrawal or hold merchant funds without approved arrangement. Partner minimum ₹500, 7-day hold, manual/auto mode, KYC mandatory. Use sandbox first after real printer test with mock jobs.

### Controls and reconciliation

- [ ] Backend creates payment quote, captures/verifies status, verifies signature over raw webhook, deduplicates events, records immutable financial ledger. No client callback alone triggers print. Distinguish capture, transfer, settlement, refund and payout. Reconcile daily with provider reports; alert discrepancies. Refund eligible order automatically for 15-minute no-start, or owner-reviewed partial/quality disputes. Employee read-only refund status. No duplicate refunds; refunded amount cannot exceed captured less previous refunds. Display processing vs completed based on provider status. Voluntary cancellation fee deduction not enabled pending review. 6% penalty not approved.

### Legal and localization

- [ ] Separate website pages: Terms, Privacy, Cancellation/Refund, Printing Fulfilment, Shop Agreement, Subscription/Renewal, Partner Agreement, Commission/Payout, Data Retention, Shop Registration Guide, FAQs, Contact/Grievance. Each in EN/HI/GU with version/effective date and acceptance record. Public disclosure of legal entity/contact, shop seller details, total price, fees, refund conditions, support and complaint escalation. Do not invent company address or legal approval. Customer phone unverified and masked to shop; documents temporary; partner contact restricted to referred shop business number. No compulsory customer OTP. Legal counsel to review consumer, privacy, tax and payment-provider obligations before launch; translations require consistency review. No claim that draft is compliant as-is.

### Acceptance tests

- [ ] Provider replay cannot trigger duplicate print or commission; failed payment never queues job; wrong signature rejected; timeout full eligible refund; partial refund reconciles; payout provider timeout stays unknown; admin audit records approval; legal version recorded at checkout; language switch preserves same substantive conditions.


