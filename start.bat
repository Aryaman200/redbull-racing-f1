@echo off
title RedBull racing F1
cd /d "%~dp0"

rem Already running? Just open it.
curl -s -o nul http://localhost:5175
if not errorlevel 1 (
  start "" http://localhost:5175
  exit /b 0
)

where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed. Get it from https://nodejs.org and run this again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installing, first time only...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

echo Close this window to stop the site.
call npm run dev -- --open --strictPort
pause
