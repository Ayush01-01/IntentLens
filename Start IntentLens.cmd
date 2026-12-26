@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22.12 or newer from https://nodejs.org/ and reopen this file.
  pause
  exit /b 1
)
if not exist "node_modules\next\dist\bin\next" (
  echo Installing dependencies for the first launch...
  call npm.cmd ci --no-fund --no-audit
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
echo Open the Local address printed below in your browser. Keep this window open.
call npm.cmd run dev -- --hostname 127.0.0.1
if errorlevel 1 pause
