@echo off
setlocal
cd /d "%~dp0"
set "GEMINI_API_KEY="
set "GOOGLE_API_KEY="
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 LTS or newer from https://nodejs.org/ then try again.
  pause
  exit /b 1
)
node.exe server.mjs
if errorlevel 1 pause
