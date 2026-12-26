# PrintFlix · Bundle E · 26 December 2026
Change log and local acceptance register. Built on Bundle D e8ffb7d, which includes local B and C. No rebrand or production build.

| ID | Surface and evidence | Acceptance and result | State and remaining dependency |
|---|---|---|---|
| E-01 | src/experience.css, src/showroom.js, src/hosted.js | Neutral long-name header, secondary estimate, primary CMYK upload, reserved loading space and error retry. Check upload captures at six widths. | Verified locally with synthetic responses. Device safe areas and localized text need hardware checks. |
| E-02 | src/document-order.js, src/core.js | Per-group price and sides, available Pay at Shop method, consent, sticky summary, keyboard focus and Back/Forward/Edit. tests/retail-ui.cjs selects two actual PNG fixtures and returns to both previews. Existing group lock and submit recovery retained. | Verified locally. No physical output, real checkout or gateway. Files remain in memory only, not after reload. |
| E-03 | src/core.js, src/experience.css, tests/retail-ui.cjs | Forward route 160 ms, reduced motion at 375 px, drawer scroll, Escape and focus return preserve edited field. Existing scroll restoration retained. | Verified locally. Simulated viewports only. |
| E-04 | tests/portal-ui.cjs, src/hosted.js | HQ overview, retail table, chart and existing role/report/security flows, partner and recovery pages, no duplicate Products refresh action. | Local synthetic browser checks passed. Live roles, provider recovery and field performance unverified. |
| E-05 | supabase/migrations/202612260005_order_notices.sql, ops/files-edge.mjs, tests/printer-availability.sql, tests/agent-notices.mjs | Optional pf_agent_notices wraps existing agent panel. Device scope comes from authenticated upstream. No arbitrary client shop, amount, document or customer data in the new projection. Existing shop/time index, last 100 eligible orders in 24 h. Confirm submission stays Printing until proof, only COUNTER_READY gives Ready. Legacy, disabled and outage paths tested. | Verified locally. Polling can skip intermediate states and suppress first snapshot after reconnect. Review means Check print, not confirmed failure. No dispatch or cleanup changes. |
| E-06 | agent/Bridge.cs, agent/Desktop.cs, tests/OrderAlerts.cs | Existing NotifyIcon and Brand.Logo, OS-controlled notification surface, CMYK in-app stripe skipped in high contrast. Only public order code and permitted status, safe generic service warnings, user mute, eight-second coalescing, dashboard login still required. | Test harness compiled and passed. Native display implemented-unverified. Click uses latest balloon target, grouped updates open Orders. Test notification center retention, clicks after sign-in, Focus Assist, disabled app settings, Windows 10/11 DPI, high contrast, service isolation and signed identity on authorized PCs before release. |

## Local QA for D and E
- Built with node build.js and node ops/build-edge.cjs using PF_RETAIL, PF_CONTACT_EMAIL and PF_RECOVERY set to yes for local fixtures. No package lint or typecheck command. Used node --check on changed scripts and git diff --cached --check. The legacy npm test list references absent tests/pilot-v6.js, so only named suites are reported.
- 18 Node tests passed across tests/agent.js, api-contract.js, trd.js, legal_payments.js, auth_pricing.js, p0_upgrades.js.
- 15 web and edge scripts passed under tests/ including security.mjs, retail.mjs, retail-ui.cjs, agent-notices.mjs, workbook.cjs, cloud.mjs, search.mjs, portals.mjs, partner-edge.mjs, doc-flow.mjs, owner-pickup.cjs, registration.mjs, mobile-edge.mjs, staff-operations.cjs and portal-ui.cjs.
- PGlite applied the local migration chain. Passed tests/security.sql, bundle-c.sql, team.sql, trade.sql, operations.sql, referrals.sql, partner-access.sql, shop-reports.sql, printer-availability.sql and retail.sql. Separate PostgreSQL 17 two-session retail race passed.
- Compiled .NET Framework x64 with VerifyCounter entry point using agent build references and source files plus tests/OrderAlerts.cs. Ran without arguments. Initial baseline, shop switch, duplicates, offline, muted, throttle, deep link, serializer and ready transition passed. No installer, production signing, background service, physical device or real notifications invoked.
- Screenshots outside Git in parent workspace. Prefixes upload, preview, cart, products, owner-products, hq, partner, security and recovery followed by -WIDTH.png. Drawer captured at 320, 375, 430 and 768.
- Headless Microsoft Edge on local Windows, intercepted fixture responses, no network or CPU throttling. Print route, 850 px tall, one final run per width. Layout shift equals sum excluding recent input, event column is longest reported interaction event (16 ms threshold). Neither field p75 nor an INP measurement. Earlier 320 run reached 224 ms. Validate on target devices.

| Width | LCP ms | Shift | Event ms |
|---|---:|---:|---:|
|320|676|0.025|168|
|375|172|0.025|16|
|430|256|0.025|24|
|768|164|0.025|24|
|1024|168|0.047|32|
|1440|160|0.041|24|

## Rollback
No migration or deployment authorized. In approved staging, apply 202612260005 after prerequisites, then enable PF_ORDER_NOTICES=yes on the edge for the optional panel projection. Disable the switch to resume the original RPC before removing only the wrapper. Revert E assets for the previous web flow. Agent requires separate versioned signed release, verification and approval. Keep the previous signed installer available. No change to journal, enrollment or money flags.
