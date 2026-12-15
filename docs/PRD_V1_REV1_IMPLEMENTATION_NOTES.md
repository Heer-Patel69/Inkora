# InkOra PRD Rev 1.0 Implementation, Configuration & Blockers Reference

**Implementation Date:** 2026-12-15  
**Branch:** `implementation/v1.1`  
**Database Schema:** Migration `12` (`012_prd_v1_rev1_full`) in `migrations.js`

---

## 1. Environment & Configuration Keys

| Variable | Purpose | Local Pilot Default |
|---|---|---|
| `PORT` | HTTP server port | `4178` (via `Start-InkOra-Agent.cmd`) |
| `INKORA_DATA` | SQLite (`inkora.db`), `local.key`, & encrypted `<dataDir>/kyc-vault/` | `./local-data` |
| `INKORA_ADMIN` | Super Admin secret (`>= 16` chars in production) | Configured in `.env` |
| `INKORA_ENV` | `development` or `production` | `development` |
| `INKORA_PUBLIC_ORIGIN` | Allowed canonical HTTPS/HTTP origin in production | Optional locally |
| `INKORA_STORAGE` | Print file driver (`local` or `r2`) | `local` |
| `INKORA_ENFORCE_LIVE_KYC` | Force KYC gating across all shops even in non-account sandbox | `0` (always enforced for `shop_accounts` & when `switches.kyc` is on) |
| `INKORA_ALLOW_PRINT` | Enables physical Windows spooler output (`1` required for live spooler) | Unset (`SimulatedDemo`) |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Razorpay gateway/Route credentials | Disabled (`switches.razorpay = false`) |
| `RAZORPAY_WEBHOOK_SECRET` | HMAC-SHA256 webhook signature secret (`/v1/webhooks/razorpay`, `/v1/webhooks/payouts`, `/v1/webhooks/kyc`) | Configured when live/test webhooks enabled |
| `WHATSAPP_APP_SECRET` | Meta WhatsApp webhook signature secret (`/v1/webhooks/whatsapp`) | Disabled (`switches.whatsapp = false`) |

### Legal / Regulatory Disclosure Overrides (`legalDisclosures(db)`)
Settable via Super Admin `/admin/settings` or environment variables:
`INKORA_LEGAL_ENTITY`, `INKORA_REGISTERED_ADDRESS`, `INKORA_BRANCH_ADDRESSES`, `INKORA_BUSINESS_ID`, `INKORA_DOMAIN`, `INKORA_SUPPORT_EMAIL`, `INKORA_SUPPORT_PHONE`, `INKORA_SUPPORT_HOURS`, `INKORA_GRIEVANCE_NAME`, `INKORA_GRIEVANCE_EMAIL`, `INKORA_GRIEVANCE_PHONE`, `INKORA_PRIVACY_EMAIL`.

---

## 2. Database Migrations (`migrations.js` v12)

Migration `012_prd_v1_rev1_full` adds backward-compatible tables and columns:
- `shop_accounts` (`scrypt` salted password hashes, city, state, owner name/phone, email/mobile verification flags, timestamped terms acceptance)
- `partner_shop_slabs` (`UNIQUE(partner_id, shop_id)` & `UNIQUE(partner_id, ordinal_number)` for deterministic 10% `#1..10` and 15% `#11+` assignment)
- `partner_service_tasks` + `partner_task_events`
- `kyc_evidence_files` + `kyc_submissions` + `kyc_review_events` (separated from R2 temporary print storage; evidence AES-256-GCM encrypted under `<dataDir>/kyc-vault/`)
- `agent_telemetry_events` + `agent_counters` (idempotent by `event_id`)
- Extended columns on `commission_rule_versions` (`activation_key_paise=90000`, `yearly_cyan_paise=50000`, `yearly_magenta_paise=200000`, `yearly_yellow_paise=400000`, `yearly_key_paise=900000`, `pct_base_approved=0`), `shop_referrals`, `withdrawal_requests`, `payout_requests`, and `partner_kyc_refs`.

---

## 3. Centralized Pricing & Referral Schedule

All prices, savings, allowances, and partner rewards derive from `plan_versions` + `commission_rule_versions` via `planService.getPublishedCatalog(db, integrations)` and `GET /v1/catalog`:

| Plan | Monthly Price | Yearly Billed | Yearly Savings | Monthly Reward | Yearly Reward | WhatsApp Quota |
|---|---:|---:|---:|---:|---:|---:|
| Cyan | ₹99 | ₹990 | Save ₹198/yr | ₹50 | ₹500 | 0 (Excluded) |
| Magenta | ₹499 | ₹4,990 | Save ₹998/yr | ₹200 | ₹2,000 | 0 (Excluded) |
| Yellow | ₹1,199 | ₹11,990 | Save ₹2,398/yr | ₹400 | ₹4,000 | 1,500 msgs/mo |
| Key | ₹1,999 | ₹19,990 | Save ₹3,998/yr | ₹900 | ₹9,000 | 6,000 msgs/mo |
| D.A. Pass | ₹29 / 24h | — | — | ₹0 | ₹0 | 0 (Excluded) |

---

## 4. Remaining Production Blockers / Commercial & Legal Sign-Offs Needed

1. **External Provider Switches (`integrations.js`):** `razorpay`, `kyc`, `payouts`, `whatsapp`, `ipp`, and `autoPrint` remain `false` in local pilot mode until production credentials, webhooks, and Meta WABA/Razorpay Route accounts are configured.
2. **Progressive 10%/15% Percentage Slab Commercial Base (`pct_base_approved`):** Ordinal tracking (`1–10 @ 10%`, `11+ @ 15%`) is persisted transactionally, and finance sign-off on exact qualifying criteria, inactive shop handling, and renewal calculation base is required before setting `pct_base_approved = 1`.
3. **Merchant Online Fee & Voluntary Refund Deduction Approvals:** `merchantOnlineFeePendingApproval` (`4%`) and `sixPercentPenaltyApproved` (`false`) require commercial/legal final sign-off before enabling automated live deductions.
4. **Legal Pack & UIDAI / DPDP Compliance Review:** Draft Legal Compliance Pack (`v2.0-2026-12-15`) and Aadhaar masking / Razorpay Route KYC workflows require counsel & statutory entity registration (`INKORA_LEGAL_ENTITY`, `INKORA_REGISTERED_ADDRESS`, `INKORA_BUSINESS_ID`) before public production launch.
5. **Code Signing Certificate:** Windows agent executables (`agent/InkOraAgent.exe`, `agent/InkOraSetup.exe`) are unsigned pilot builds; Authenticode signing is recommended before wide shop distribution.
