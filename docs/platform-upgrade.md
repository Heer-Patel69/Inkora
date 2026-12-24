# PrintFlix platform release record

## Rollback and release order

Anchor before this upgrade is Git 0a476eb, Pages 6860d749, Render 688e1eb, Supabase migration 202612240002 and signed Windows 0.4.18. Preserve the existing app and launcher backup outside Git. Verify Supabase restore point availability before any destructive repair. No destructive migration is required.

1. Run migrations in order, each in its own transaction. Stop on error and roll back the transaction. Keep any new records and policies if code has to roll back.
2. Deploy the compatible API before publishing clients. If a release fails, return Pages to the last good deployment and Render to its matching backend commit. Keep processing signups awaiting email confirmation with the referral-aware backend. If it must be rolled back, pause new registrations and reconcile pending attributions with owner consent before resuming. Never reassign existing referrals by bulk SQL.
3. Verify HQ access before switching off legacy access. Fail closed if access cannot be verified. Revert a portal client to a known good protected version or put it into maintenance, never reopen internal APIs on public URLs as a fallback. Roll back new DNS entries only if originally absent and no users depend on them.
4. Keep commerce off until pricing, permissions, proofs, accounting and delivery are verified. On failure pause order acceptance, reconcile existing orders by immutable IDs and issue corrective entries. Do not replay gateway events as new charges, rerun dispatch, drop data or restore over live customer records.
5. Verify public QR, privacy headers, release signature, read-only health, authenticated boundaries and a dedicated authorized test through the entire flow before expanding rollout.
