# Local verification

Windows integration build 0.4.2, before transfer. Node 26.15.0. Synthetic data only.

- Existing baseline suite passed 39 tests.
- Final node --test tests/*.js passed 42 tests, 0 failures and 0 skipped. Includes the new activation, signed staging callback, settlement reversal, reward boundaries and agent tests.
- tests/dom-check.cjs rendered 26 routes, 18 owner tabs and 10 admin sections in English, Hindi and Gujarati with jsdom. No detected errors. These are DOM smoke checks, not proof of every action or native localization.
- Setup --verify exited 0 locally. The setup upload was interrupted. Rebuild before repeating the suite.
- Microsoft Edge did not launch for the layout test. No mobile hardware, real KYC, payments, bank payouts or physical printing were verified.

The draft-only missing-artifact response and documentation were added after the Windows session ended. See STAGING.md for remaining launch gates.
