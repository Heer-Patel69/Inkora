@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop';$entry=Get-Content -LiteralPath '.env' | Where-Object { $_.StartsWith('INKORA_ADMIN=') } | Select-Object -First 1; if(!$entry){throw 'Admin key missing'};Set-Clipboard -Value ($entry.Substring(13).Trim())"
if errorlevel 1 pause
