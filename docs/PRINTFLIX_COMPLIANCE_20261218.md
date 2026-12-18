# PrintFlix compliance release — 18 December 2026

## Current status
Public business identity, service notices, contact intake, staff enquiry review and append-only compliance drafts. Business address as provided, not represented as a registered address. The verified sender is printflix1036@gmail.com. Domain printflix.in is not yet bound to the Pages project. All online payment and wholesale checkout switches remain disabled.

## Cashfree onboarding checklist
- [x] Business description, contact and address, pricing plans and public policy navigation.
- [x] Clear pilot service availability and no claim of Cashfree approval.
- [ ] Connect owned custom domain and verify HTTPS; confirm legal entity, registered address, registration and tax details where applicable, grievance officer.
- [ ] Founder and qualified legal review of contractual terms and translated policies.
- [ ] Cashfree merchant KYC, business website audit and confirmed payment gateway activation.
- [ ] Separately confirm Easy Split, Subscriptions and Payouts eligibility, settlement intervals, platform fees and tax treatment.
- [ ] Server-validated checkout, signed webhooks, idempotency, payment status reconciliation, refund and vendor settlement integration. No provider payment-success response from browser can dispatch a print.
- [ ] Verify private R2 tenant-bound file access and cleanup on real orders. Existing cloud checkout remains disabled.
- [ ] Verify vendor verification and masked provider references. No UPI PINs; avoid permanent full banking numbers; encrypted sensitive values and redacted logs if needed.
- [ ] End-to-end sandbox checkout, refund, duplicate webhook, subscription mandate, renewal, cancellation and settlement tests.

Official references: https://www.cashfree.com/contact-us/ ; https://www.cashfree.com/docs/api-reference/payments/latest/split/easy-split-overview ; https://www.cashfree.com/easy-split/split-payment-gateway/

## Policy proposal (NOT EFFECTIVE; founder and legal review required)
Existing v2 draft is retained as historical source. Current public pages describe the hosted pilot only. Before publication, decide contracting party, identity and registration; complaints officer, support response cadence; orders and refunds; jurisdiction and statutory rights; exact retention windows, records and grievance process. The draft/history module stores proposals without publishing them.

- Printing: confirm order price/merchant, page count, copies, colour, duplex, pickup estimate; cancellation before confirmed dispatch if supported; failed and partial printing reconciliation using confirmed output; duplicate payment verification; incorrect upload and quality dispute remedies; provider-driven original-method refunds with disclosed processing estimate.
- Subscriptions: 30-day trial, monthly 99/499/1199/1999 INR, exact first charge date and billing cadence, explicit mandate consent and authorization fee disclosure, backend validated fixed/percentage coupon, upgrade/downgrade and proration, configurable grace period, failed charge treatment, cancellation and refund eligibility, advance pricing notice. Do not enable until verified.
- Marketplace: publish SKU, quantity, MOQ, seller, serviceability, tax and shipping totals, estimate and return/damage/shortage process, supplier responsibility; coming soon until operational.
- Payments: backend quote, explicit customer assent, verified payment status and reconciliation, payment provider reference, vendor verification, approved fee and settlement schedule, refund and adjustment rules, partner commission rules.
- Privacy: describe actual data categories and purpose, processors, retention schedule, customer document deletion and no training use, location consent, optional cookies, KYC handling, masked account references, access correction and deletion. Verify actual production pipelines first.
- Consent history: never replace an existing agreement or mandate silently; on publication use immutable policy version with effective date and capture actor, version, consent timestamp and purpose. Existing consent evidence is not migrated or rewritten.

## Admin scope
Staff-only enquiry inbox, status review and append-only proposals/audit entries. Draft topics include business identity, footer, policy, plans/trial, coupons/grace, refunds, payment switches and future consent records. No direct draft publishing, financial configuration changes, or consent rewriting implemented. Implement approval/consent workflows when policy terms and payments are approved.
