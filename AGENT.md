# InkOra Agent for Windows x64

## First run

Extract the full folder. Run Start-InkOra-Agent.cmd. Keep the local server window open. This starts the loopback backend at http://localhost:4178 and a tray app for the current Windows user. Closing the browser is fine. You need Windows x64, .NET Framework 4.8 and Node 24 with npm or the compatible local runtime. This build is unsigned.

Open Shop owner, Explore demo shop, then Device setup. Campus Prints is paired in simulation mode by the launcher on a fresh installation. Print queue and Overview show progress. Use test documents only. The demo displays its own login codes and accepts simulated payments. Do not publish it online.

Right-click InkOra Agent under the Windows tray overflow for Pause, Resume, Map printers, Installed printers, Pair shop and Exit. Exit waits for the current group to finish. If the server stops, the agent tries again with increasing delays. You can relaunch the command file after a reboot. No startup changes or Windows services are installed.

## Pair a different shop

Open the shop's Device setup. Complete device activation if prompted. Generate a pairing code. On the shop PC choose Pair shop and enter that code within five minutes. Finish all active groups before changing agents. One tray app serves one shop. A manually paired token is stored under %LOCALAPPDATA%\InkOraAgent using Windows account protection. The local Campus simulation uses a separate token in agent-data. Do not share those folders.

## What happens to a job

Only paid, queued jobs are eligible. The server respects active online-capable printers, colour capability, reservations, walk-in busy times and queue priority. The agent handles one group at a time. It downloads only that group's A4 PDF, rendered from the stored source using the chosen ranges, crop, margins, scale, rotation and orientation. The Windows worker uses PDFium in memory. In demo mode it rasterizes each selected page without touching the spooler. In printer mode it uses the Windows driver for A4, copy count and duplex and renders monochrome pages in greyscale. The server erases each completed group's source files through the storage adapter. The order becomes Ready after every group is acknowledged.

An agent missing for 30 seconds blocks new checkout at a paired shop. A lost job lease goes to Review after two minutes. Inspect output before choosing Retry or Confirm complete. The agent never automatically retries uncertain output. An unstarted order remains subject to InkOra's 15-minute demo refund policy. The walk-in screen is simulated. Unrelated Windows print jobs are not imported.

## Controlled physical test only

Real printing is OFF. For a supervised test, manually pair your shop, choose Map printers and select the exact installed Windows printer for each active slot. Recheck mappings after editing printer slots. Exit the tray app, stop the server and relaunch the command file with INKORA_ALLOW_PRINT=1 in the Windows environment. Confirm on the PC only if it is safe to print demo jobs. Do not use PDF, fax, XPS or other file-output queues. The installer never changes Windows defaults. Automatic Campus simulation tokens cannot enable physical printing.

The driver accepting a job does not prove that paper came out. Check physical output and Windows queue status. This prototype does not detect paper jams or provide validated payment capture. Use a dedicated test printer and test files. Turn the flag off and restart both parts afterwards.

## Files and development

The new launcher uses agent-data for its own database. Other launchers are separate. See STUDIO.md for R2 storage and encryption keys. Use node build.js after editing website sources, npm test for regression tests, and agent/build.ps1 in a permitted PowerShell environment to rebuild the EXE with the x64 .NET Framework compiler. Keep pdfium.dll with the executable and retain the bundled third-party licenses. PDFium comes from the Windows x64 pypdfium2 5.13.0 package. The native test uses synthetic PDFs and the test server on loopback port 4849.
