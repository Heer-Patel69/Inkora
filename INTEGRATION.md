# InkOra 0.3 | Integration notes

Use Start-InkOra.cmd or npm start to run the separate V3 preview at http://localhost:4175. The code keeps the session and trial cookie names separate by port.

Edit src and run node build.js to regenerate public/app.js and public/style.css. Run npm test after changes. The local UI has English, Gujarati and Hindi options. Merchant-entered content, names, some technical messages and administration remain in their original language. Default distances, waits, locations and shops are illustrative. With location permission the browser calculates straight-line distances. Map tiles load from OpenStreetMap when Map is selected. Review provider capacity and terms before commercial rollout.

## Replacing the demo API

The site calls a single same-origin JSON interface through api() in src/core.js. Keep this interface when implementing a Supabase-backed API. Each call is a POST to /api/{action} with X-InkOra set to 1. Upload sends raw file bytes. Return JSON with an error field for failures. Server.js is the local reference implementation and the tests exercise the contract.

| Actions | Backend responsibilities |
| --- | --- |
| state | Return public shops and only the signed-in user's orders, permitted shop, queue and tickets. Expose directory and audit to authorized admins only. |
| otp, verify, logout | Replace test codes with Supabase Auth phone and merchant email verification. Remove the demo sign-in button, inline codes and test-only credentials. |
| upload, remove | Validate files and store them in a private bucket under a unique owner-scoped path. Return an opaque id and page count. Purge on cancellation, expiry and confirmed output. |
| reserve | In one transaction authenticate the customer, validate file ownership, calculate integer paise, check capacity and reserve for two minutes using a unique request ID. |
| pay, renew | Create a provider checkout server-side. Return checkoutUrl for a supported Razorpay hosted checkout. For subscriptions, use the selected plan and extra slots, with a separate billing ledger. |
| cancel, pickup, next, pause, connect | Recheck shop membership and permissible state transitions. Audit changes and rate-limit pickup attempts. |
| printers, settings, walk | Restrict to shop membership. Replace simulated walk-in logging with paired device events. Validate coordinates and active slots. |
| ticket, reply, admin, ban | Enforce ticket visibility, admin roles and server-side audit records. Replace the preview admin key with real permissions. |

Keep service credentials and Razorpay secrets on the server. The hosted-checkout redirect hook is in src/details.js. It does not create a payment. Implement backend order creation, signature checks, idempotent webhook handling, captured amount and currency verification, refund reconciliation, KYC and settlement. Send customers back to /orders/{id} and owners to /merchant. Never dispatch based on the redirect. Keep pending checkout records for reconciliation even when the capacity reservation expires. Disable demo payments, fake printer completion, demo charges and trial controls before accepting real customers.

Use tenant policies for shop memberships, storage, orders and support tickets. A real Windows agent must handle pairing, heartbeat, printer discovery, signed downloads, spooling, durable job claims, uncertain output and file cleanup. This release does not include that agent. See README.md for remaining operational constraints.

## Version 3

See REVIEW.md for the feature comparison, local exercise and limits. The updated server requires commerce.js for schedule checks, rates and coupon validation. Merchant pages use hours, rates, coupon, toggleCoupon and estimate in addition to the V2 actions. Invoice totals use paise. Schedule times use Asia/Kolkata. All receipts and device events are simulations. QR camera recognition requires BarcodeDetector support. Paste an InkOra storefront URL if unavailable.
