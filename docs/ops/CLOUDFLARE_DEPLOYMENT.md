# Inkora Production Deployment Runbook (Cloudflare Tunnel + Origin + R2 + Backup Verification)

**Contract:** `inkora-v1.1`  
**Important:** Do not point Cloudflare production traffic directly to a raw workstation `.exe` without origin TLS, secret validation, and release sign-off.

## 1. Environment Variables (Required when `INKORA_ENV=production`)
- `INKORA_ENV=production`
- `INKORA_PUBLIC_ORIGIN=https://<your-domain>`
- `INKORA_ADMIN=<min-16-char-random-secret>`
- `INKORA_STORAGE=r2` + `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
- `RAZORPAY_KEY_ID=rzp_live_...`, `RAZORPAY_KEY_SECRET=...`, `RAZORPAY_WEBHOOK_SECRET=...`
- `WHATSAPP_APP_SECRET=...`
- Never commit `.env` or `local.key`. Back up `local.key` securely outside git.

## 2. Fail-Closed Guarantees
When `INKORA_ENV=production`:
1. Missing or weak `INKORA_ADMIN` (<16 chars) or missing `INKORA_PUBLIC_ORIGIN` aborts startup.
2. `/api/otp` never echoes raw OTP digits in HTTP JSON responses.
3. Simulated payment failure or non-live Razorpay keys (`rzp_test_` in prod) fail closed.
4. `X-Frame-Options: DENY`, `Strict-Transport-Security`, `Referrer-Policy: no-referrer`, `HttpOnly; SameSite=Strict; Secure` cookies are enforced.

## 3. Reverse Proxy & WAF / Rate Limits
- Route `https://<your-domain>` through Cloudflare Proxy (`Full (Strict)` SSL/TLS) -> `cloudflared` tunnel -> `http://127.0.0.1:4178`.
- Protect `/admin` and `/v1/admin/*` with Cloudflare Zero Trust Access + Admin 2FA.
- Exclude `/v1/webhooks/*`, `/api/upload`, and `/v1/uploads/*` from HTML buffering/Transform Rules so HMAC raw payloads verify cleanly and 100 MB uploads stream without truncation.
- Configure Windows Agents to point `endpoint.txt` to `https://<your-domain>/`.

## 4. Backup & Restore Drill
Run before any schema/deploy cutover:
```bash
node ops/backup-restore-check.cjs
```
Verify SQLite `PRAGMA integrity_check` = `ok`, migration count matches, and `local.key` decrypts existing files.

## 5. Rollback
1. Stop Node process, restore pre-cutover `inkora.db` backup + matching `local.key`.
2. Switch `git checkout` / artifact tag to prior verified commit.
3. Additive migrations in v1.1 never drop v1 tables or overwrite grandfathered snapshots (`is_grandfathered = 1`).
