# PrintFlix 0.4 Windows pilot

Extract the entire ZIP into a new writable folder on Windows 10/11 x64. Use Node 24 with npm and .NET Framework 4.8. Open Start-PrintFlix-Agent.cmd and leave its window open. The launcher uses available dependencies or attempts npm install. First use may require internet. The website and backend run on the same PC at http://localhost:4178/ and the shop dashboard at /merchant. Use campus@demo.local and the local demo code. Visit /s/campus with a separate browser profile for the customer. Use synthetic documents only.

The launcher creates a random local admin key on first run. Copy-Admin-Key.cmd copies it to the clipboard. Keep .env and agent-data private. Never send them with a build. Only run one backend on this port. The local demo OTP and mock payments are unsuitable for public use.

## Optional background service

The regular launcher starts the tray demo. For service testing, exit the tray, keep the backend open and generate a fresh code under Device setup. Run agent/PrintFlixSetup.exe, review the prompt and enter the code within five minutes. Setup requests administrator permission for the automatic LocalService registration. Check last seen on the dashboard. Run setup again to remove it and revoke the PC in the dashboard. History and licenses are retained. The service simulates printing and needs the separate local backend. The installer and agent are unsigned. Setup payload verification and a native simulated job were tested. Installation, restart, hardware output and actual storefront use remain unverified.

Keep live payments and physical printing off. R2 was checked with a mock. Local SQLite is the default. Read TASKS.md for release blockers. No keys, installed dependencies or customer data are bundled.

## Reproduce checks

From this directory with dependencies installed, run node build.js and npm test. Run node audit/check.cjs from a clean copy without .env. Rebuild Windows binaries using agent/build.ps1 on Windows x64. PrintFlixSetup.exe --verify checks the embedded payload without installing it. TESTS.txt and AUDIT.txt contain local check results. Frontend checks render markup in a VM. They do not validate visual quality or browser interactions.
