# Implementation status — PRD 00 (in progress)

Baseline: 8da80e80468ed88c2920df6ffa4e7439e64aa9f5. Branch: implementation/prd-00-contract.

## Increment 00-A: API transport compatibility
- Added versioned JSON success/error envelope and bounded correlation IDs.
- Existing clients keep their original response shapes by default; opted-in clients send X-Inkora-Contract: inkora-v1.1. JSON v1 responses are wrapped; binary responses are unchanged.
- Added JSON Schema and four focused unit tests to the existing test command.
- No production deploy or provider activation. Rollback: revert this commit.

## Gates not yet complete
- Full Node >=24 application regression and HTTP-level integration tests.
- OpenAPI route DTO schemas and generated/validated browser and Windows Agent consumers.
- Unified canonical domain state, tenant scoped persistence, quote/payment/queue/entitlement contracts and compatibility adapters.
- Event sequencing, migrations, multi-channel parity tests and measured latency.
- Do not begin PRD 01 until PRD 00 is complete and its applicable acceptance tests pass; provider and hardware validation remain explicit release gates.

Local focused unit tests were run in Node 22 on the standalone module, 4/4 passing; the application's required Node >=24 suite was not run because the repository could not be cloned into the execution environment.
