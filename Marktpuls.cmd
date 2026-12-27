@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Marktpuls braucht Node.js ab Version 22.12.
  pause
  exit /b 1
)
if not exist "node_modules\fast-xml-parser" (
  call npm.cmd ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
set PORT=4178
node.exe -e "fetch('http://127.0.0.1:4178/').then(r=>r.text()).then(t=>process.exit(t.includes('Marktpuls')?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  start "" "http://127.0.0.1:4178/"
  exit /b 0
)
echo Marktpuls startet. Dieses Fenster zum Beenden schliessen.
set MARKTPULS_OPEN=1
node.exe --env-file-if-exists=.env server.mjs
if errorlevel 1 pause
