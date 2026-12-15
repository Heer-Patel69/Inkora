# Inkora — PRD pack v1.1 / implementation index

Date: 15 December 2026. Existing repo: https://github.com/Heer-Patel69/Inkora. Each Markdown document is independently usable with any coding agent and embeds the shared minimum contract. Give the coding agent the target PRD plus `00_SHARED_BACKEND_CONTRACT.md` when possible. Keep all files in the same repository docs folder if later approved.

## Files and order

- `00_SHARED_BACKEND_CONTRACT.md` — Canonical backend, frontend and agent contract
- `01_SECURITY_PRD.md` — Security hardening and production gate
- `02_RAZORPAY_PAYMENTS_PRD.md` — Razorpay gateway, subscriptions, Route settlements and refunds
- `03_MERCHANT_KYC_PRD.md` — Merchant KYC, payment readiness and bank onboarding
- `04_PARTNER_PROGRAM_PAYOUTS_PRD.md` — Partner program, commission, KYC and RazorpayX payouts
- `05_CMYK_PRICING_TRIAL_UI_PRD.md` — CMYK pricing, plan-selected trials, billing and frontend parity
- `06_WINDOWS_AGENT_SYNC_PRD.md` — Windows Agent pairing, synchronization, installer and resilience
- `07_PRINTING_ENGINE_TECHNICAL_PRD.md` — Printing mechanism, scheduling algorithm and crash-safe recovery
- `08_WHATSAPP_AUTOMATION_PRD.md` — Official direct chat-to-print and quota enforcement
- `09_CLOUDFLARE_DEPLOYMENT_TECHNICAL_PRD.md` — Cloudflare deployment, data migration, operations and cost controls
- `10_PROBLEM_SOLUTION_TRACEABILITY.md` — Discussed problems, resolution ownership and release gates

## Copy-paste implementation prompt

Implement the attached PRD against the existing Inkora repository, not a new app. Inspect HEAD and existing implementation first; read shared contract and dependencies where available. Preserve unrelated features and historical data, use additive migrations, one canonical backend and generated/validated UI/agent contract. No mock success in production, no unapproved provider activation/deploy. Before editing, map requirements to actual files and tests; implement scope, run tests, report pass/fail/skipped with evidence, migration/rollback and outstanding approvals. If another PRD or branch conflicts, resolve at shared contract before merging, never silently invent business rules.

## Integration gate

Start with 00; use 01/02/06/09 as foundational; then 03/05/07, then 04/08, with 10 as traceability and final checklist. Parallel branches must use the same contract and CI. The pack is a specification, not evidence that fixes have been implemented or production tested.
