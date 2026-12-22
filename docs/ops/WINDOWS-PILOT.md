# PrintFlix Windows pilot acceptance

Keep P0 open until a shop operator verifies paper output. Record only a short order reference, timestamps, counts, installed versions, approval mode and outcome. Never copy a customer file, tracking link, pickup code, bearer token or private key into a ticket.

## Deployment evidence on 21 December 2026

The application revision is [adc7d3f](https://github.com/Heer-Patel69/Inkora/commit/adc7d3f99f9f7ca174269827cf7a90051d474b79) on staging/printflix-v7. Pages uses its existing direct-upload production branch name main. Render runs staging/printflix-v7. The separate Git main branch is older.

* Pages deployment 42d4472d-b4df-4ca3-9ecf-b8e6cc85b737 and Render deployment dep-dck9rncs728c73amkc20 were live. Public JS, CSS, installer and manifest matched the clean build. The origin reported a connected database. Anonymous enrollment and browser print claims returned 401 and 403.
* The output review migration added candidate registration, shop approval and partial counts. No historical order was converted to an automatic job. The dispatch switch stayed off.
* [Windows CI](https://github.com/Heer-Patel69/Inkora/actions/runs/50721093766) packaged 0.4.10 and passed four tests including a native two-page PDF render, pairing and temporary file cleanup. The Windows runner used a loopback fixture. No physical printer was attached.
* The signed public manifest still serves 0.4.9. Agent 0.4.10 is a candidate only. The private signing key was unavailable in the build workspace. The GitHub protected environment secret was not verified.

## Sign and publish a controlled update

1. On the release host, check out the tested revision. Extract the exact PrintFlix-candidate artifact from the Windows run into release so the file is release/PrintFlixSetup.exe. Verify its origin and run PrintFlixSetup.exe --verify on an isolated Windows PC. Require exit code zero.
2. Use the existing private RSA key paired with the public key in agent/Updater.cs. Inject PRINTFLIX_SIGNING_PEM through a protected release environment and run node agent/sign-release.cjs. Clear the environment variable after use. The manual workflow also expects that secret under printflix-release. If GitHub does not list the workflow on its default branch, use the trusted release host. Never commit a private key or replace the pinned key to get past a signing failure. Windows Authenticode is separate. If required, sign the installer with an approved code-signing identity before making the manifest.
3. Run `node ops/verify-release.cjs release/windows.json release/PrintFlixSetup.exe 0.4.10`. Reject a mismatched package. Copy these two verified files to ops/windows.json and agent/PrintFlixSetup.exe respectively in a single release commit. Keep the previous pair for rollback.
4. Deploy Render first. Compare the served installer SHA-256 to the new manifest before publishing the new Pages bundle. From the repository root run `npm ci`, `npm install --prefix ops/pdf-preview --omit=optional --ignore-scripts`, `npm run build`, `node ops/build-edge.cjs`, and all regression checks below. Upload pages-release.mjs as the PrintFlix Pages module _worker.js with an empty asset manifest, preserving PRINTFLIX, PRINT_DOCS, PF_PUBLIC_KEY and the PF_RELAY secret. Download /updates/windows.json and /download/PrintFlixSetup.exe from printflix.pages.dev and run the verifier against both.
5. Leave a paired 0.4.9 PC idle with its tray open and auto-update on. Wait up to 15 minutes and accept Windows elevation when prompted. Verify 0.4.10, service restart and the original pairing without downloading another installer. If the old signing key is lost, trusted automatic migration from 0.4.9 remains blocked.

## Enroll one verified printer

1. Use a dedicated test shop and an idle, non-virtual network printer. This candidate needs a locally installed A4 queue, readable Windows queue depth, a private IPv4 printer address and IPP on port 631 at /ipp/print with stable printer UUID, accepting-jobs, state, reasons and queue count. USB-only or WSD-only discovery may be insufficient. Check the printer UUID against its admin interface.
2. Pair at [Devices](https://printflix.pages.dev/merchant/devices) using the single-use five-minute code. Verify the PC in that shop. Set the Windows machine environment variable PRINTFLIX_DISPATCH to 1 and reboot the pilot PC when idle so the InkOraPilot service inherits it. A healthy printer can now request registration. Check that it appears disabled. Never approve a UUID you cannot identify.
3. A database operator must authorize the pilot scope. The ordinary staff switch cannot enable dispatch. Confirm the correct shop UUID and that there are no enabled devices outside this pilot. With the global switch still off, set the shop-specific dispatch row to true through an authorized, recorded change in printflix.operation_controls. Sign in as that shop owner and approve only the verified printer. Check the binding against the paired PC before proceeding.
4. In a supervised test window the operator can set the global dispatch control to true only after confirming the sole enabled device belongs to this pilot. Preserve all other controls. An enabled global control alone cannot enroll a printer. Disable global dispatch after testing and disable the printer before unpairing. Revocation stops new work. Inspect existing Windows spool jobs separately.

## Acceptance log

| Test | Evidence required |
| --- | --- |
| Phone | Scan the actual shop QR. Upload a non-sensitive two-page numbered PDF and one image in separate groups. Preview crop, ranges, copies, colour, duplex and price. Select Pay at Shop without activating payment or KYC. |
| Approval | Check auto, manual and risk on both sides of the threshold. No job starts before approval. Use new orders after enrollment. Older counter requests retain their original access path. |
| Dispatch | Verify each approved automatic order gets one compatible printer and no download action. Compare the printed paper to the numbered originals. Verify another shop cannot see, claim or confirm the order. |
| Failure | With paper out or the printer offline before start, test another compatible printer. Disconnect the network after submission, restart the service, and reconnect. Check the Windows queue and paper for exactly one output. Never retry ambiguous output. |
| Printer completion | From 0.4.13, verify automatic Ready on a matching successful IPP job name, impression count and sheet count for the assigned device. Verify that missing or conflicting evidence requires review and cash remains independent. |
| Review | Record only physically counted partial sides. Check both screens retain review, the file is held, and no second job starts. If pages are missing, stop and investigate. Automatic remainder printing is not implemented. Only confirm Ready after checking all pages. |
| Pickup | Confirm live status on both devices, correct requested and verified counts, unpaid Ready, exact cash receipt, rejection of an incorrect pickup code, successful collection, and one matching Sales and Orders entry. |
| Deletion | Check both private R2 prefixes temporary/pay-at-shop/24h/v1/ and in-flight/pay-at-shop/v2/ for the test object after confirmed completion or cancellation. Verify the cleanup receipt for automated orders and no .pftmp file in %ProgramData%\\InkOraPilot\\render. Test delayed deletion and restart. Do not remove active or uncertain documents. |
| Update | Record the old and new versions and successful idle update without reinstallation. |

## Regression commands

Run `npm test`, `node tests/cloud.mjs`, `node tests/mobile-edge.mjs`, `node tests/doc-flow.mjs` and `node ops/verify-release.cjs`. Run migrations in filename order in a disposable Supabase-compatible PostgreSQL instance, then tests/printer-availability.sql, tests/print-documents.sql, tests/pilot-queue.sql and tests/shop-reports.sql. These fixtures replace controls inside rollback transactions. Never run them against a live shop database.
