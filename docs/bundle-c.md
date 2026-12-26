# Bundle C · Operations workspaces

Local branch `feature/bundle-c` from `974e6a4`. Scope follows PrintFlix Master Codex Prompt v8, Bundle C only. The release and database are unchanged. The Windows agent and printer dispatch code are unchanged.

## Acceptance register

Each row separates locally exercised work from blocked or unverified work. The local checks use isolated fixtures. No row implies production verification. The local feature branch and its additive migration are the release boundary.

| ID | Delivered and local evidence | Limits and dependencies |
| --- | --- | --- |
| C-A1 | HQ overview, range comparison, order mix, daily volume, receipts, top shops, upload and shop cohorts. Tested in tests/portal-ui.cjs and tests/bundle-c.sql. | Anonymous public route counters are opt-in. No visitor identity, session, trial or invoice source. No state or zone inferred from an address or subscription inferred from wholesale membership. |
| C-A2 | Founder directory, masked search results, audited detail reveal and XLSX release, original team MFA and relay. tests/bundle-c.sql and tests/workbook.cjs. | No marketing consent inferred. Synchronous browser file creation, no server file storage or scheduled jobs. Audit confirms row release, not whether the browser saved the file. |
| C-A3 | Configured, inherited and effective controls shown with reason, confirmation and history for the supported switches. SQL tests exercise registration in a rolled-back fixture. | No new emergency dispatch switch, expiry engine or provider activation. Existing backend controls and safety gates remain authoritative. |
| C-B | Shop profile, review, publishing, listing, KYC status, devices, inventory, products, operations, sales, switches, internal notes and history. tests/trade.sql and portal UI checks. | Owner mobile, trial extension, reset invitations and entitlement changes need verified source and lifecycle controls. |
| C-C | Queue search, stage, age, progress, timing and event drilldowns. tests/printer-availability.sql, tests/bundle-c.sql. | Device details require a matching dispatch record. Physical sheets, media details and agent version require additional telemetry. No new physical recovery action. |
| C-D | Compact catalog, supply, distributor and wholesale editors retain protected actions and quote-only mode. tests/trade.sql and portal UI. | No new asset storage, supplier policy or price-version approval workflow. |
| C-E | Finance views for wholesale entries, expenses, shop sales, subscription and gateway availability and partner liabilities. Receipt, cost, refund and reversal checks in tests/trade.sql. | Subscription/gateway receipts, fee, tax, complete margin and PrintFlix net revenue need reconciled records. No funds moved. |
| C-F | Searchable partner applications, masked contact projection, scoped code detail, linked shops, code status, commission activity, profile and support. tests/referrals.sql, partner-access.sql, partner-edge.mjs and trade.sql. | Existing referral eligibility applies. No payout activation or new compensation rules. |
| C-G | Assigned leads and support pages, priority, follow-up, internal notes, assignment and response. tests/team.sql, bundle-c.sql and trade.sql. | Follow-up is a staff date. No contractual SLA or automated decisions. |
| C-H | Team editors, role tabs, permission matrix, invitations, access controls and audit. tests/team.sql and portal-ui.cjs. | Only existing supported actions take effect. No additional bulk user mutation, impersonation or role defaults. |
| C-I | Owner period comparison, receipt reconciliation, stock alerts and XLSX. Existing inventory, print, orders, subscription, team, payout and support routes retained. Shop reports SQL and owner pickup tests. | No AI inventory predictions, staff activation, live coupons, retail ledger or generated usage data. Signed-in owner visual QA outstanding. Partner UI tested with a simulated signed-in session. |
| C-J | SQL-backed filters and 25-row pages for shops, orders, leads, support, partners, activity and ledger. Indexed order query checked with EXPLAIN ANALYZE using 1,500 local fixture orders. | Existing team, wholesale, shop review and commissions editors page already-authorized snapshots in memory. Partner lists use the existing scoped projection. Production volume and provider accuracy unverified. |

## Change log · 26 December 2026

Added reporting, controls, contact masking, role checks, case and shop notes, partner workspace, owner reconciliation and exports. Corrected receipt-day drilldowns, shop cohort filtering and zero-order days. Confirmed 8 SQL suites and 11 JavaScript suites locally with the edge build. Query plan for a 1,500-order fixture used pf_counter_order_shop_time, pf_shops_pkey and dispatch_devices_pkey. Screenshot previews are local artifacts with synthetic test data. No production migration, payout, test message or print.

SQL checks in tests cover bundle-c, team, trade, operations, referrals, partner-access, shop-reports and printer-availability. JavaScript checks cover workbook, portals, cloud, partner-edge, mobile-edge, doc-flow, staff-operations, owner-pickup, registration, search and portal-ui.

## Metric dictionary

- Dates use Asia/Kolkata calendar days with exclusive next-day upper bounds. Reports initially cover seven days. The maximum is 92 days. Prior periods have the same day count. Overview and print operations refresh every 60 seconds while visible and idle. Other workspaces refresh on demand.
- The order cohort joins orders to counter_requests. Counts use creation time and current state. Active shops have at least one matching request. Approval uses shop_review. Published, publicly listed and currently accepting are independent. Accepting requires counter_available and a usable route. Device counts deduplicate enabled device or printer IDs per shop. A fresh heartbeat is under 90 seconds. Dispatch has stricter checks.
- Accepted counter GMV sums quote totalPaise for non-pending, non-expired, non-cancelled requests. Counter cash uses cash_received_at. Walk-ins use walkin_book creation time and explicit method. Cash and UPI are separate. Walk-ins do not inherit order filters. No identity-based guesses or file access. There is no reliable legacy test-order marker. Test fixtures run in an isolated database only.
- Requested sides and recorded colour splits come from the order quote. Confirmed sides use counter_files.confirmed. A print funnel step requires phase printed. A review job does not establish failure or successful output. An uploaded file is never returned by these reports.
- Wholesale ledger entries use posting date. Recorded movement subtracts refunds, posted expenses and commissions net of reversals from receipts. It omits unrecorded costs and tax reconciliation. Payable uses verified purchases with explicit Payable decisions excluding holds, refunds, reversals and entries with payouts. It is an all-date snapshot, separate from period movement. Partial settlements are unsupported.
- Founder exports use a 10-minute TOTP window, a required purpose, a matching row-count check, at most 1,000 rows and five releases per ten minutes. Shop and applicant contacts stay masked. Currency columns are integer paise. IDs are literal text. The existing merchant report export stays scoped to the current shop.

## Changed paths and rollout

Public page counting in ops/pages.mjs defaults off. Only enable PF_PAGE_COUNTS=yes after privacy review. It increments one server-side count per eligible top-level public GET by IST day and allowlisted route group. No raw paths, query strings, session IDs, IP addresses or account identifiers are sent to the counter. Excludes DNT, GPC, prefetch, authenticated workspace routes and API calls. Requests are best-effort, can include bots and reloads, and miss client-only navigation. Missing days are unknown. Reads cover at most 92 days. The next write removes older counters. If stopping permanently, arrange a final purge of expired aggregates.

The HQ worker entry is ops/portals.mjs. The page uses src/hq.js, src/hq-reports.js and src/hq.css. build.js and ops/build-edge.cjs include src/workbook.js. Owner and partner changes are in src/core.js, src/hosted.js, src/merchant-data.js and src/dashboard.css. Tests also cover the portals.mjs relay, registration, cloud, mobile edge, document flow, staff operations, search and XLSX ZIP integrity.

Stage the additive migration supabase/migrations/202612260001_bundle_c.sql before enabling the new web build. Run node build.js and node ops/build-edge.cjs. Test with disposable accounts and synthetic records. Do not apply the fixture SQL to a real project. UI checks use intercepted local responses at 390 and 1380 pixels. No production release authorization is assumed.

For rollback, disable the page counter, revoke execution of public.pf_page_count(text,text) from anon and restore the previous web build first. Revoke execution of public.pf_insights(text,jsonb) from authenticated and retain case_notes and existing activity history. Private report views can be removed after the RPC is retired. No backfill or deletion of prior records is required.
