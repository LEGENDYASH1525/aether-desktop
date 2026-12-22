@echo off
setlocal
cd /d "%~dp0"
echo Optional Gemini Live. Usage may cost money. Never share your key.
echo Press Enter without a key for local tools only.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "$ErrorActionPreference='Stop'; $k=Read-Host 'Gemini API key (hidden)' -AsSecureString; try { $env:GEMINI_API_KEY=[System.Net.NetworkCredential]::new('', $k).Password; & node.exe server.mjs; exit $LASTEXITCODE } finally { Remove-Item Env:GEMINI_API_KEY -ErrorAction SilentlyContinue; $k.Dispose() }"
if errorlevel 1 pause
