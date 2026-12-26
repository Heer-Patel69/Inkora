# F · Print and Windows evidence, 26 December 2026

Local baseline 98cb8e0, unchanged after QA. All data synthetic. No customer files, machine queues, network, printers, provider accounts, installer execution, migrations on hosted services or live configuration involved. Test traces below are local IDs. No UI screenshots apply to these probes. PRD references under docs/prd/v1.1 are 06_WINDOWS_AGENT_SYNC_PRD.md and 07_PRINTING_ENGINE_TECHNICAL_PRD.md.

| ID | Scope and test | State and gate |
|---|---|---|
| F-P01 | Pay at Shop and tenant separation. tests/print-documents.sql, tests/pilot-queue.sql exercise stored procedures for duplicate claims, wrong device/shop, expired lease, start replay, held review, partial output, cancelled and terminal cleanup, stock dedup and evidence rejection. | Verified locally against migrated PGlite with simulated roles. No external identities. |
| F-P02 | Queue aging. tests/f-print-aging.sql calls actual pf_dispatch with equal-age jobs for 1 and 10 sides. The 10-side job wins. On expiring its pre-start lease and aging the single side 60 seconds, the single side wins. | Verified behavior. **Failed short-first promise** in src/showroom.js and src/shop-i18n.js. supabase/migrations/202612210005_queue_isolation.sql orders capped pages plus age/6 descending. Characterization test passing records the discrepancy. Review policy before any change. If short-first is required, deliver a new audited function migration and update the test. No dispatch policy changed. |
| F-P03 | ops/files-edge.mjs and 202612210002_print_cleanup.sql. tests/f-print-edge.mjs closed transport tests commit after storage, uncertain 503 retention, definitive 409 cleanup, private read, hold before start, no proof from spool review, two-key removal on fixture approval, and no removal receipt on storage failure. | Verified locally, 3/3. Actual R2 lifecycle, removal latency and retry of a failed receipt remain unverified. Check PRINT_DOCS rules for draft prefix and in-flight retention independently. Never expire unresolved holds as drafts. |
| F-P04 | agent/Service.cs and Monitor.cs. tests/f-print-journal.cs reopens an isolated winsqlite3 journal. Interrupted Preparing and Submitting enter review, duplicate attempt denied, synthetic DPAPI evidence deduplicated and scoped, abandoned GUID render removed, unrelated file preserved. | Verified locally. Actual service crash, local ACL and spooler behavior blocked until isolated Windows acceptance. |
| F-P05 | tests/PrinterCompletion.cs validates synthetic matching and localized IPP results, errors, duplicate records, incorrect sheet/impression counts and time bounds. tests/OrderAlerts.cs tests coalescing, mute, shop switch, stale, offline, Ready and generic messaging. | Verified locally. Actual automatic Ready, notifications, driver and hardware failover unverified. |
| F-P06 | ops/verify-release.cjs validated current 0.4.19 pilot manifest and package digest, negative checks on version and truncated payload. Prior archive 688e1eb package and 0.4.18 manifest verified using current pinned key. | Verified artifact integrity only. Installed rollback blocked. agent/Updater.cs requires a strictly newer version. Freeze rollout on anomaly. A rollback of the feed does not downgrade installed clients. Verify a separately approved, newer signed corrective build on a disposable machine before resuming. Keep journal and pairing intact. |
| F-P07 | Physical pilot gate. Use approved isolated shop, Windows service, paired test printer, synthetic numbered sheets, no external payment. QR upload, two groups with page ranges, mixed colour, copies, duplex, supported media and orientations, confirm quotes and Pay at Shop, accept, claim, compare sequential output, verify Ready evidence, collect once, reconcile private removal plus local temp cleanup. | Blocked. Require explicit authorization and physical sheet count, device report, timestamps, redacted job trace and deletion receipts. Check fallback TTL on a separate abandoned draft. Test disconnect before start and ambiguous post-start on separate attempts, no retries after possible spool, retain review until evidence. No printed, paid or deleted live outcomes asserted. |

## Reproduction

Use the release checkout, Node 24 and disposable migrated PGlite. The local harness is outside source control. It creates auth schema stubs and applies sorted migrations to a new in-memory database. All SQL fixtures roll back. The earlier draft of F-P02 used a wrong action name and was corrected to pf_owner_counter_action before the recorded successful run.

```powershell
node ../PrintFlix-Backups/pre-availability-1222-1325/db.mjs tests/print-documents.sql tests/pilot-queue.sql
node ../PrintFlix-Backups/pre-availability-1222-1325/db.mjs tests/f-print-aging.sql
node --test tests/f-print-edge.mjs
node ops/verify-release.cjs ops/windows.json agent/PrintFlixSetup.exe 0.4.19
node -e "const verify=require('./ops/verify-release.cjs'),read=p=>require('child_process').execFileSync('git',['show','688e1eb:'+p],{maxBuffer:8388608});verify(JSON.parse(read('ops/windows.json')),read('agent/PrintFlixSetup.exe'),'0.4.18');console.log('Prior version OK')"
$dir=New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString('N')))
$framework="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$refs=@("System.ServiceProcess","System.Runtime","System.Runtime.WindowsRuntime","System.Runtime.InteropServices.WindowsRuntime","System.Web.Extensions","System.Security","System.Drawing","System.Windows.Forms","Microsoft.VisualBasic","System.Net.Http","System.Threading.Tasks","System.IO") | ForEach-Object { "/reference:$framework\$_.dll" }
foreach($entry in 'VerifyJournal','PrinterCompletion','VerifyCounter'){
 $out=Join-Path $dir.FullName "$entry.exe"
 & "$framework\csc.exe" /nologo /codepage:65001 /main:$entry /reference:System.Management.dll /reference:System.Xml.Linq.dll /platform:x64 /optimize+ /nowarn:0649 /out:$out $refs agent\Agent.cs agent\Pdf.cs agent\Service.cs agent\Desktop.cs agent\Bridge.cs agent\PrinterMeters.cs agent\Monitor.cs agent\Updater.cs agent\Brand.cs tests\f-print-journal.cs tests\OrderAlerts.cs tests\PrinterCompletion.cs
 if($LASTEXITCODE){throw "Cannot compile $entry"}
 & $out
 if($LASTEXITCODE){throw "Failed $entry"}
 Remove-Item -LiteralPath $out
}
Remove-Item -LiteralPath $dir.FullName
```

All three C# probes passed without parameters. Never pass meter arguments to VerifyCounter in this suite. No signed artifact generated or deployed. Only the three new test files and this report are added in this QA slice. No rollback or production migration required for these tests. No performance or cost conclusions.
