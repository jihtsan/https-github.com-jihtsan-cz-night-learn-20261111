@echo off
cd /d "%~dp0"
node -e "require('node:sqlite')" >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 to use SQLite. Opening the browser-only version.
  start "" "web\index.html"
  exit /b
)
node server.mjs --open
if errorlevel 1 pause
