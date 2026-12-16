@echo off
setlocal
cd /d "%~dp0"
title PrintFlix Agent 4178
set PORT=4178
set INKORA_DATA=./agent-data
where node >nul 2>nul
if not errorlevel 1 goto check
for /f "usebackq delims=" %%G in (`powershell.exe -NoProfile -Command "(Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1).InstallLocation"`) do set "runtime=%%G"
if not exist "%runtime%\dependencies\node\bin\node.exe" goto missing
set "PATH=%runtime%\dependencies\node\bin;%PATH%"
:check
node -e "process.exit(+ (parseInt(process.versions.node) < 24))"
if errorlevel 1 goto missing
for /f "delims=" %%P in ('node -p "require('path').resolve(process.execPath,'../../node_modules')"') do if exist "%%P\pdf-lib" set "NODE_PATH=%%P"
node -e "for(const p of ['lucide','pdf-lib','sharp'])require(p)" >nul 2>nul
if not errorlevel 1 goto run
call npm install --no-audit --no-fund
if errorlevel 1 goto missing
:run
echo PrintFlix demo. Use test files only. Keep this window open.
node -e "const fs=require('node:fs');if(!fs.existsSync('.env'))fs.writeFileSync('.env','INKORA_ADMIN='+require('node:crypto').randomBytes(32).toString('hex')+'\n',{flag:'wx'})"
if errorlevel 1 goto missing
node agent-launch.js %*
if not errorlevel 1 exit /b 0
pause
exit /b
:missing
echo Install Node.js 24 or newer with npm, then reopen this file.
pause




