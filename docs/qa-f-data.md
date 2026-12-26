# Bundle F · PostgreSQL evidence · 26 December 2026

Trace IDs below refer to local synthetic runs. Baseline `98cb8e0` includes C, B, D and E. A is a separate checkout at `b019f78`. No production migrations, provider calls, file uploads or device jobs. The only new database test is [tests/f-data.cjs](../tests/f-data.cjs). No migration, feature flag, secret or service change is required.

## Reproduction

Windows x64, Node 26.15.0, PostgreSQL 17.12, isolated test dependencies `pg` and `@embedded-postgres/windows-x64`. Run from the QA checkout with those packages on NODE_PATH. The two runs must be sequential. Each uses an independent, randomly password-protected local cluster on loopback port 56496. It stops before copying the data directory and starts the copy separately. No connection URL is accepted.

```powershell
$env:NODE_PATH=(Resolve-Path ../PrintFlix-Backups/bundle-a-pg/node_modules).Path
node --check tests/f-data.cjs
node tests/f-data.cjs ../PrintFlix-A
node tests/f-data.cjs ../PrintFlix-A --late
```

All three commands exited 0. **F-ORDERED** loaded all 33 migrations in filename order. **F-LATE** loaded 32 current migrations and created real fixture stock, reservations and cash collection before applying candidate `202612260002_bundle_a.sql`. Both reran `tests/security.sql`, `tests/retail.sql` and `tests/printer-availability.sql` before the races. The first development run encountered a duplicate singleton relay fixture. Reusing one synthetic relay across A and D resolved this. Both completed runs removed their own clusters. The stopped failed fixture remained in local temporary storage after cleanup was denied.

| ID | Boundary and evidence | Result for both traces | Limits |
|---|---|---|---|
| F-D1 | `pf_retail`, `pf_move_stock`, `tests/retail-race.cjs` and `f-data.cjs` | Verified locally. Four published → exactly five. Two anonymous requests for the final unit produced one reservation and a stock rejection. Same request replay returned the original receipt. Another authenticated shop saw no orders and could neither collect nor cancel. Two concurrent collections left one 100-paise cash event, zero stock and zero print jobs. | Two live database sessions. Contention confirmed from PostgreSQL lock data. No physical pickup, gateway or UI-to-DB test. |
| F-A1 | A trial setup from `tests/bundle-a.sql` with B claims and sessions from `tests/security.sql`. Stored functions `pf_membership`, `pf_plan_admin`, `reserve_wa` | Verified locally. Early activation and owner privilege escalation denied. Trial reports 30 days, 39900 paise/month, 100 available, zero due, no auto-debit. After 99 live reservations, one contender reserved slot 100, the other got limit. Same origin replay remained reserved with 100 total holds. | Synthetic identity and relay fixtures. Candidate schema compatibility only. No live WhatsApp, billing, Auth or activated plan. |
| F-DB1 | Cold restore into a distinct directory, after all migrations and races | Verified locally. One collected sale, one cash receipt, zero stock, 100 active holds, zero prints and no anonymous retail order table read privilege before and after restore. | Hosted staging recovery, point-in-time recovery, RPO/RTO and a production backup remain unverified. Restore is a consistency check, not a full row-by-row audit or downgrade. |

Do not use fixture SQL or copied test databases in production. Keep A isolated pending app integration, policy approval and hosted staging restore. On discrepancy stop the rollout, preserve reservations and ledgers, compare actual database records with the backup and repair through a reviewed forward migration. Never replay a collection. This run measured no traffic capacity or provider costs.
