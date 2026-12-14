# InkOra V3 · Product review, 14 December 2026

The review covered the public site and the screens accessible in the signed-in Microsoft Edge session. No PrintNiq data, prices, settings or subscriptions were changed. No customer files, account details, codes or merchant-specific links are included here.

| PrintNiq area inspected | Decision for InkOra |
| --- | --- |
| [Homepage](https://printniq.com/), [About](https://printniq.com/about), [registration](https://printniq.com/register), [login](https://printniq.com/login) | Start with area search, QR entry and quick tools. Follow the marketplace with collection steps, a separate merchant invitation, three plan summaries and answers to common questions. Do not display invented adoption metrics. |
| Shop link, closed screen, customer services and support | Put the selected shop, address, map and availability above the order. Closed shops show alternatives. Require an explicit shop choice. Use the existing three-day collection and four-digit pickup rules. |
| Customer quick tools | Keep PDF and common image validation. Add an image capture input, two-image ID layout and a photo sheet preview. A single image can be repeated across a sheet. These tools do not perform OCR, deskewing or certified ID formatting. |
| [Shop settings](https://printniq.com/app/settings) | Seven daily time windows in India time, closed-day switches and a notice. A manual pause still takes precedence over opening hours. No shop-to-shop file forwarding. |
| [Printer configuration](https://printniq.com/app/pricing) | Retain A4 for this release. Support optional duplex prices per printed side, single-sided volume thresholds, one order fee and private cost estimates. Thresholds count selected pages before copies across all groups. |
| [Counter QR](https://printniq.com/app/qr) | Copy a shop link, export a QR PNG or generate A4 portrait and landscape artwork. In a local build the QR points to the same device. A customer-facing domain is required for shop posters in actual use. |
| [Coupons](https://printniq.com/app/coupons) | The server validates percent or fixed discounts, minimum spend, cap, expiry, total and per-customer use. Reservations hold a use. Cancelled or expired reservations release it. Locked quotes retain their price for two minutes. |
| [Agent setup](https://printniq.com/app/printers), [support](https://printniq.com/app/support) | Show merchant activation, assigned printers and configuration links. No third-party software was installed. The InkOra demo uses simulated jobs and a support ticket flow. |
| [Plans](https://printniq.com/app/plan) | Keep InkOra’s own 30-day trial and ₹99 / ₹399 plans. Do not make a purchase or substitute competitor pricing. |
| [Orders](https://printniq.com/app/orders), [queue](https://printniq.com/app/queue), [reports](https://printniq.com/app/reports) | The account reached a plan gate. InkOra's order search, job priority and profit estimates are independent implementations based on the supplied brief. |
| [Referrals](https://printniq.com/app/referrals), [customer outreach](https://printniq.com/app/winback), [supplies](https://printniq.com/app/supplies), sponsor, WhatsApp and merchant services | Reviewed the visible surfaces. Some sections were gated or did not load fully. Defer rewards, promotions, outbound messaging and retail sales in line with the printing MVP. |
| [Contact](https://printniq.com/contact), [terms](https://printniq.com/legal/terms), [refunds](https://printniq.com/legal/refund), [privacy](https://printniq.com/legal/privacy) | Keep InkOra demo-specific notices. Final merchant contracts, refund liability, gateway charges and retention need a separate commercial review. |

## Try the local build

Open the merchant demo and choose Printers & pricing. Save a threshold of ten pages and a reduced rate. Create a coupon with a small minimum. In the same session choose Campus Prints, upload test files and enter the coupon. Compare the estimated and reserved totals, try cancelling before dispatch, then check the queue and report. The shop's input costs must be configured before ordering for meaningful gross profit estimates. Revenue calculations exclude refunds and do not verify offline cash.

## Verification boundaries

The automated suite covers quote rules, tenant permissions, cancellation, deletion, trial activation, renewal, deadlines, reservation limits and page rendering. Browser checks covered the storefront, shop chooser, ID input dialog, owner navigation and QR display. Camera support, QR detection, output dimensions on physical printers and the complete production payment cycle were not hardware-tested. Use synthetic test data only. Supabase, payment provider integration, verified identities, Windows device software and real cloud deployment remain separate work.
