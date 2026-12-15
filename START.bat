@echo off
cd /d "%~dp0"
echo Starting ImpactCast on http://localhost:5174  (close this window to stop)
start "" http://localhost:5174
where node >nul 2>nul && (node scripts\serve.mjs 5174) || (python -m http.server 5174)
pause
