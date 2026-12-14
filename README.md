# InkOra local marketplace

This is a local full-stack demonstration. Use invented contact details and disposable test documents. Do not expose the server to the internet. The logins show their own code so anyone using the demo can enter any account.

## Run

For the latest Windows build, clone this repository, run `npm install` with Node.js 24 or later, then open **Start-InkOra-Agent.cmd**. Open [the owner dashboard](http://localhost:4178/merchant) and choose **Explore demo shop**. See [AGENT.md](AGENT.md) for pairing and [STUDIO.md](STUDIO.md) for optional R2 storage. Physical printing and payment capture are off by default.

To enable local admin access, copy `.env.example` to `.env` before starting the server and set `INKORA_ADMIN` to a unique random value. Keep this file private. Databases, print uploads, pairing keys and admin credentials are excluded from Git.

### Earlier standalone preview

Extract the ZIP. On Windows double-click Start-InkOra.cmd. This checks for Node.js 24+, installs missing packages using npm when necessary, and opens http://localhost:4175 in the default browser. Leave the terminal open. Ctrl+C stops the server.

For a portable setup use Node.js 24 or newer with npm and run the following in the project folder.

```
npm install
npm test
npm start
```

Set INKORA_ADMIN to a local test key before starting to enable /admin. When using npm start, set PORT to change the loopback port. The Windows launcher selects 4175. INKORA_DATA selects the private local data directory. Only the public folder contains web assets. Never distribute the local-data directory, which includes session data, SQLite records and the encryption key.

## Try it

1. Choose Campus Prints. Upload a sample PDF, JPG or PNG. Use Custom to select colour pages within the print range. Add a group for a different copy count.
2. Review, sign in using any test Indian mobile number and enter the displayed demo code. Confirm the two-minute quote with Pay · Demo. No money moves.
3. In another browser window open Shop owner → Explore demo shop. This selects Campus Prints. Other seed logins use their slug plus @demo.local, e.g. pixel@demo.local or quick@demo.local.
4. The simulator waits about 13 seconds for cancellation, then takes at least six seconds per group. The marketplace estimates are sample values. Check My orders for the four-digit code and enter it in the owner's Orders view once Ready.
5. Test the owner pause control, shop rate changes, QR, walk-in simulation and subscription slots. A newly registered shop starts offline until its first demo device connection. Its local QR link only works on this computer.
6. Request support from an order, then respond from the owner's Support view. Admin access allows ticket resolution and shop suspension.

## Implementation and limits

- Plain browser JS and CSS, custom SVG artwork and Lucide icons. A Node HTTP API uses local SQLite transactions. The demo stores uploaded bytes with AES-256-GCM in SQLite. The key resides alongside the database. No remote file retrieval is exposed. Document previews use local browser object URLs. PDF parsing uses pdf-lib, images use sharp, QR uses qrcode or a bundled-runtime ReportLab fallback.
- Server recalculates prices in paise, validates page ranges and group bytes, and binds reservations to an authenticated demo customer. Draft uploads expire after one hour. The running process removes file rows on simulation success, cancellation or expiry. Metadata remains. This is not a guarantee of secure physical erasure.
- Simulation uses group FIFO, compatible slots, walk-in busy times, a two-minute walk-in window, a 13-minute override and a 15-minute first-start deadline measured from demo payment for the order. Print Next is an owner override. Estimates assume four seconds per page plus sample backlog. Hardware speed, partial print failures, recovery, real walk-in observation and strict spooler priority remain unverified.
- Billing simulates 30-day increments. Gateway fees, penalties, settlement, taxes, mandates, reminder delivery, grace handling and commercial terms are unresolved. Demo refunds are full and simulated. A browser cookie approximates a trial device and can be reset.
- Before a real pilot, replace demo access with verified SMS/email identities, merchant verification, secure sessions and device credentials. Implement provider onboarding, verified webhooks, refund and payout reconciliation, and KYC. Implement and test a signed Windows agent with job journal, printer telemetry, offline logging, fault recovery and confirmed deletion. Add TLS, wildcard shop domains, private managed storage with separate key management, upload scanning and isolated rendering. Review retention, dispute and legal policies. No real Windows agent, public hosting, payment processing or notification vendor is included.
- Automated tests use temporary data and loopback ports 4827 and 4832. The view test executes the frontend templates with a minimal DOM stub. It does not test a browser engine, keyboard interactions or actual viewport layout.

