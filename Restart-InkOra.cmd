@echo off
setlocal
cd /d "%~dp0"
title InkOra - Restart local agent server
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $listener=Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 4178 -State Listen -ErrorAction SilentlyContinue; if($listener){$p=Get-Process -Id $listener.OwningProcess; $meta=Get-CimInstance Win32_Process -Filter ('ProcessId='+$p.Id); if($p.ProcessName -ne 'node' -or $meta.CommandLine -notmatch '(^|\s)agent-launch\.js\s*$' -or (Invoke-RestMethod http://127.0.0.1:4178/agent-version) -ne 'InkOra Agent 1'){throw 'Port 4178 does not belong to InkOra Agent.'}; Stop-Process -InputObject $p -ErrorAction Stop; $p.WaitForExit(5000) | Out-Null}"
if errorlevel 1 goto fail
call Start-InkOra-Agent.cmd --background
exit /b
:fail
echo Could not verify the InkOra server. Close its console before restarting.
pause
