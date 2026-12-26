# Bundle F · integration evidence and release decision · 26 December 2026 IST

**HOLD. No approval for a new pilot, canary or deployment.** Local results only. Trace IDs identify reproducible fixture runs, never customers. No production change, live Auth request, payment, message, print, hosted restore, load or installer execution. No customer files inspected. The earlier release record identifies 98cb8e0 as the B+C+D+E baseline. Current hosted drift and flags were not rechecked in this run.

See [v9 corrections and later evidence](v9.md) for the next candidate. The original F baseline follows.

## Open release gates

| ID | Severity and state | Evidence required to close |
|---|---|---|
| F-G1 | P0 blocked · physical automation | F-P07 below. Correlate an authorized test tenant, confirmed physical output and isolated Pay at Shop through one collection. Include failover and ambiguous recovery. |
| F-G2 | P0 blocked · document privacy | Verify real private bucket lifecycle, hold retention, terminal deletion receipts and Windows service cleanup on the same trace. Confirm abandoned draft TTL separately. |
| F-G3 | P0 blocked · identity and tenant boundaries | Verify a staging owner, second owner, partner and scoped employee through actual Auth, MFA, reset delivery, session invalidation, restricted export and audit. Confirm WAF/Turnstile decisions with the authorized shared-IP scenarios. |
| F-G4 | P0 blocked · receipts and recovery | Reconcile a staged order, quote, single cash event, duplicate delivery, collection and restored records. Test hosted backup restore and installed Windows recovery before promotion. Gate provider paths independently on sandbox evidence. |
| F-G5 | Failed acceptance · scheduling | F-P02 demonstrates equal-age priority contradicts the shop copy. Resolve the product contract before changing production dispatch. Include the corrected comparison and a starvation bound in a new test. |
| F-G6 | Blocked · staging performance | No approved target, window, spend or stop limits. No percentile, fairness or cost conclusion. See F-L1. |

These P0s are missing release evidence. No duplicate payment, data exposure or physical incident was observed in the synthetic tests.

## Scope and changes

- F-BASE runs from 98cb8e0 in qa/bundle-f. F-MIX adds local A b019f78 in qa/bundle-f-integration at ad1fbc9. Four integration conflicts were resolved in build.js, ops/portals.mjs, src/hq.js and tests/portal-ui.cjs. Preserve secured reporting, retail and the plan editor together. This merge is for local acceptance only.
- Reproduce the exact file lists with `git diff --name-status 974e6a4 354c926` (C), then the adjacent pairs 354c926→c219cf2 (B), c219cf2→e8ffb7d (D), e8ffb7d→98cb8e0 (E and signed release), 974e6a4→b019f78 (A), 98cb8e0→ad1fbc9 (combined changes). These are separate comparable histories.
- **F adds no production migration or runtime dependency.** New files docs/bundle-f.md, docs/qa-f-data.md, docs/qa-f-print.md, tests/f-data.cjs, tests/f-hq.cjs, tests/f-visual.cjs, tests/f-print-aging.sql, tests/f-print-edge.mjs, tests/f-print-journal.cs. Updated tests/prd_v3.js, tests/prd_v33.js and tests/retail-ui.cjs. No generated web bundle or screenshot committed. Revert test changes or discard the isolated candidate to undo F.
- Initial release suite 56/58. Updated obsolete referral copy expectations and supplied dataset on the fake map image. Removed an unconditional true in the map assertion. Afterward 58/58 on each branch. F-MIX retail browser setup failed while parsing a removed hosted catalog declaration. The mixed checkout imports the actual plan catalog instead. All six widths passed on rerun. During harness development the HQ retry selector matched two controls. It now targets Retry explicitly.

## Acceptance matrix

States are scoped to each assertion. See the source registers [B](bundle-b.md), [C](bundle-c.md), [D](bundle-d.md), [E](bundle-e.md) and docs/bundle-a.md in F-MIX for detailed component paths. Exact Postgres race and restore instructions are in [F-DB](qa-f-data.md). See [F-P01 through F-P07](qa-f-print.md) for queue, R2, journal, C# commands and Windows signatures.

| ID and requirements | Verified baseline → result and evidence | Remaining risk or dependency |
|---|---|---|
| F-A1 · A-01…06 | A absent → A1 local. tests/bundle-a.cjs checks snapshot, quotes and trial. Monthly ₹99/0, ₹399/100, ₹999/750, ₹1,599/1,400. tests/bundle-a.sql checks expiry with zero due, revocation, permission checks and alerts. F-ORDERED and F-LATE reserve the 100th slot once, deny 101 and replay safely. | Cyan provisional. Annual prices for the three higher tiers exceed 12 new monthly payments. Confirm rates, terms, activation date and invite scope. No automatic enrolment, debit or WhatsApp activation. |
| F-A2 · A-07…10 | Historical Magenta seed ₹499 remains. A quote uses ₹399. Legacy local signed mock callbacks in tests/auth_pricing.js and legal_payments.js cover duplicates and late reconciliation. A checks integer paise, zero print commission, settlement differences and gateway illustration. | No provider sandbox trace. ₹100 → ₹2 fee, ₹0.36 tax and ₹97.64 net is an example only. ₹29 day pass and lifetime have no recurring allowance. No new fee or tax policy. |
| F-B1 · B01…07, B15…16 | Existing → both local suites. tests/security.sql and security.mjs cover shared network with 30 distinct accounts, one key over changing sources, challenge/retry, signed context, recovery and origin guards. portal-ui.cjs exercises recovery UI. | Synthetic network/identity keys only. External sender, hosted lockouts, recovery links, MFA and edge controls need F-G3. |
| F-B2 · B08…14 | Both. tests/security.sql, team.sql, bundle-c.sql, security.mjs and workbook.cjs cover scoped access, session strength, masked lists, audit, export restrictions, literal cells and restricted columns. Retail tenant isolation verified with two clients. | Automated Auth is stubbed. Confirm consent and export limitation against a separate hosted test tenant. No customer document content in HQ. |
| F-C1 · C-A1, C-C, C-E | Existing report → new matching SQL, Pages and browser proof on both. tests/f-hq.cjs uses an IST day with 27 fixture orders, 26 ready, 1 collected, 108 requested sides, missing confirmation readings, ₹101.25 accepted GMV, ₹97.50 cash, ₹0 walk-in cash and ₹2 walk-in UPI. Checked receipt drawer, empty date, injected outage, no stale KPI cards, Retry and keyboard interaction. | Real pf_insights and built Pages code. Local transport replaces PostgREST with an in-memory session and synthetic claims. No live authentication or proof of paper output. |
| F-C2 · C-A2…3, C-B, C-D, C-F…J | Both. bundle-c.sql tests notes and history, priority update, audit reason, masked contacts, role checks and final two rows of 27 after offset 25. tests/portal-ui.cjs and staff-operations.cjs exercise sections, alerts and drilldowns with fixture APIs. shop-reports.sql and trade.sql test reporting separately. | Full cross-layer reconciliation demonstrated for F-C1 only. Keep shop quotes, cash, UPI, subscription receipts, posted wholesale receipts/costs and partner liabilities distinct. Unknown processor fees, unrecorded margins and absent revenue feeds must stay unavailable. |
| F-D1 · D-01…05 | Both. tests/retail.sql, retail.mjs and retail-ui.cjs plus real Postgres races. Four listings → five under contention. One final unit reserved once. Two pickups create one receipt. Foreign tenant denied. No print created. | Real QR scan, persistent image isolation, role moderation and physical pickup need staging. |
| F-E1…3 · E-01…04 | Both. Browser uploads two local PNGs, changes route, checks consent, Tab focus, sticky CTA, Back/Forward/Edit, Escape and saved edit. HQ module bar remains pinned after 550 px at 375, brand header scrolls off. Payment CTA has minimum dimension 44 CSS px, contrast 17.69 to 1 and no animation under reduced motion. | Partial accessibility checks only. A pinned brand header is unfulfilled if required. No full AA certification, iPhone safe-area test or slow skeleton isolation. |
| F-P01…07 · E-05…06 and print baseline | F-BASE edge and Windows probes plus SQL on both. tests/doc-flow.mjs covers PDF operators, copies, marks, duplex, colour, orientation, declared 100 MB accepted and 100 MB + 1 rejected. Three additional storage tests passed. Completion, journal and alert probes passed. Both 0.4.19 and archived 0.4.18 manifest checks passed. | A3 rejected by current hosted contract. No non-A4 success claimed. No real 100 MB transfer, installed downgrade, hardware, TTL or cross-printer result. F-G5 remains open even though the characterization test succeeds. |

## Execution record and screenshots

Node with existing project dependencies, PGlite, sharp and Playwright Core with headless Edge. Use a disposable checkout, local dependencies on NODE_PATH and no production credentials. Build-time PF_RETAIL, PF_CONTACT_EMAIL and PF_RECOVERY were yes for these tests only. PF_CAPTURE pointed to separate local directories. The security tests use isolated fixture settings.

```powershell
node build.js
node ops/build-edge.cjs
$suite=((Get-Content package.json -Raw|ConvertFrom-Json).scripts.test -split ' ' |Where-Object {$_ -like 'tests/*.js' -and (Test-Path $_)})
node --test --test-concurrency=2 $suite
foreach($t in 'security.mjs','agent-notices.mjs','retail.mjs','workbook.cjs','cloud.mjs','search.mjs','portals.mjs','partner-edge.mjs','doc-flow.mjs','owner-pickup.cjs','registration.mjs','mobile-edge.mjs','staff-operations.cjs','retail-ui.cjs','portal-ui.cjs'){node "tests/$t"}
# F-MIX only
node tests/bundle-a.cjs
# Both
node tests/f-hq.cjs --sql
# F-BASE
node --test tests/f-print-edge.mjs
node tests/f-visual.cjs ../F-evidence/baseline ../F-evidence/combined
```

Both builds passed. 18 present Node files, 58 tests on each. 15/15 web and integration scripts on base, 16/16 with A after repair. PGlite 13/13 and 14/14 including queue characterization. F-C1 and F-E3 passed twice across the two checkouts. F-P03 3/3. See F-DB and F-P for independent test counts. Syntax checked changed JS with node --check. No lint/typecheck script. Package test list references missing tests/pilot-v6.js. Running that file alone reported missing. The untracked historical version depends on absent pilot-print and print-queue modules. It was not transplanted or counted.

F-E2 compares 58 common captures locally in ../F-evidence/{baseline,combined}. Initial drawer delta up to 71.64% was mid-transition. Disabling animations only during retail screenshots brought drawer, cart, preview, owner products, products, recovery and partner to 0% changed pixels using channel difference greater than 16. Maximum upload 0.009%, HQ 1.101%, security 0.504%. HQ includes a new subscription entry. These are review signals. Open combined/f-hq-mobile.png and combined/f-hq.png for DB-backed 375 and 1440 examples. Other captures include cart-375.png, owner-products-1440.png, partner-375.png, security-1440.png, a-hq-1440.png with mocked routes.

| Width at 850 high | 320 | 375 reduced | 430 | 768 | 1024 | 1440 |
|---|---:|---:|---:|---:|---:|---:|
| Local LCP ms base → mixed | 840→700 | 208→176 | 212→184 | 180→256 | 232→204 | 200→208 |
| Layout shift sum both | .025 | .025 | .025 | .050 | .047 | .041 |
| Slowest observed event ms base → mixed | 192→184 | 24→24 | 32→24 | 48→24 | 32→24 | 24→24 |

Single local runs with synthetic responses. No field INP, production speedup or measured hosting cost inferred.

## F-L1 · planned staging and incident procedure

1. Obtain written target, isolation check, time window, spend/egress ceiling, traffic, error, latency, queue age and lock cutoffs before staging load. Isolate printers and providers. No external side effects. Back up staging, restore to a separate target, compare row totals and unique IDs, RLS, grants, cash totals, revisions, inventory and audit continuity. Record recovery time and last recoverable instant.
2. Test 10 → 25 → 50 → 100 virtual users only within approved limits. Include a shared network, skewed shop mix, separate small shops, 100 MB groups, synchronized bursts and a separately bounded soak. Compare per-shop oldest age, p50/p95/p99 and throughput. Track 429 separately from errors, CPU, lock waits, slow plans and index usage, queue backlog, storage and egress. Compute marginal spend divided by successful orders, active shops and confirmed sides/1000 respectively. Zero denominator means unavailable.
3. Stop immediately for tenant leak, duplicate receipt/dispatch, uncertain replay, live routing, privacy failure or any agreed cutoff. Freeze canary and new affected work, preserve journals and holds, isolate the affected tenant, and record redacted trace IDs and UTC timestamps. Check claim, receipt, evidence and deletion state before any retry. Never resubmit an ambiguous print. Reconcile with the operator and re-run gates after a fix.
4. Local tested migrations in supabase/migrations share prefix 20261226. 0001_bundle_c.sql, 0003_identity.sql, 0004_retail.sql and 0005_order_notices.sql precede the candidate in release-first mode. 0002_bundle_a.sql also passed in filename order. Inspect real migration history and definitions before a hosted plan, especially the earlier combined deployment. Never replay baseline migrations blindly. Forward-fix with a reviewed additive change if versions differ. Preserve grants, ledgers and old snapshots.
5. After gates and separate approval, canary one opted-in tenant. Keep provider switches unchanged. Review before expanding. Roll back web/edge together to approved assets, preserve security and stop new trial activation, reconcile retail holds before disabling retail, revert optional notices independently. Keep Pay at Shop independent of payout KYC and online payment. No destructive DB rollback. Freeze Windows rollout and validate a higher signed corrective version on a disposable PC.
6. Configuration inventory by name only. PF_SECURITY, PF_LIMITS, PF_RELAY, PF_PUBLIC_KEY, PF_BINDING_KEY, PF_BINDING_ONLY, TURNSTILE_SITEKEY, TURNSTILE_SECRET, PF_RECOVERY, PF_CONTACT_EMAIL, PF_RETAIL, PF_PAGE_COUNTS, PF_ORDER_NOTICES, PRINT_DOCS, RETAIL_IMAGES, PRINTFLIX, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY. Verify separate Auth SMTP and templates. No change to online_payment, billing, settlements, WhatsApp, marketplace, refunds or partner payouts. Provider-specific flows remain gated pending sandbox evidence and owner approval.
