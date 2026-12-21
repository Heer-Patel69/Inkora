# PrintFlix WhatsApp sandbox

This is a single test-number Worker. It cannot create orders, accept money, submit pages to a printer or onboard a shop. It leaves the existing website, Windows Agent and production data paths independent.

## Environment

Deploy ops/whatsapp.mjs as whatsapp.mjs with pdf-lib 1.17.1 dist/pdf-lib.esm.min.js as pdf.mjs. Preserve existing secret bindings when updating. Bind TEST_RECEIPTS only to an isolated private staging R2 bucket. Never bind a customer document store. Use a separate Meta test number and a single approved tester.

| Binding | Value |
|---|---|
| WA_VERIFY_HASH | Existing lowercase SHA-256 hex of the verification token. The original token goes in Meta. Do not paste the hash in Meta. |
| WHATSAPP_APP_SECRET | Meta app secret for this exact app, stored as a Cloudflare secret |
| WA_TEST_WABA_ID | Test WhatsApp Business Account ID |
| WA_TEST_PHONE_ID | Test phone number ID, distinct from the displayed phone number |
| WA_TEST_RECIPIENT | Approved tester phone in international digits only, stored as a secret |
| WA_TEST_TOKEN | Meta API access token for the test phone, stored as a secret. Remove when done |
| WA_TEST_SHOP | Public shop handle after /s/ for reading rates. Only use a shop authorized for testing |
| WA_TEST_MODE | Set to sandbox last, once the operator has verified that the phone and WABA are test resources |

In the Meta test app, set the callback to the Worker HTTPS origin plus /v1/webhooks/whatsapp and subscribe to messages. The same app must be subscribed to the test WABA. Never switch a real shop's number to this test Worker. Do not enable history sync, real shop onboarding or online payments.

## Verification

1. Run node tests/whatsapp-sandbox.mjs after installing the locked dependencies. The test stubs external APIs. Check GET /healthz for configuration presence only. It does not verify the credentials.
2. From the approved tester send PF TEST. Send a non-sensitive unlocked PDF up to 2 MiB and 100 pages. The sandbox counts pages and offers mono and colour for A4 single-sided, one copy. Choose Pay at Shop to acknowledge the test quote only. Price is rechecked on the public shop API. No billable sale or pickup is represented.
3. Check wrong sender isolation, status-only notifications, duplicate delivery and stale button expiry. Compare the quote with the shop rates. Record delivery in the test chat. An API acknowledgement alone does not establish delivery.
4. The Worker keeps an opaque keyed receipt under wa-test/receipts/ before acting. It does not write message content or PDFs to storage. On ambiguous failure it suppresses automatic resend. Use a fresh synthetic event after review. When the test ends turn off WA_TEST_MODE, revoke the temporary token, then reconcile and remove only sandbox receipts once the replay window has passed. Receipt removal is not scheduled.

To roll back, disable the mode, revert to the previous verified Worker version and check the original verification binding. Reapply only approved secrets if needed. Never commit credentials.
