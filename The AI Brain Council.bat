@echo off
cd /d "%~dp0"
if not exist .env (
  echo No .env yet. Copy .env.example to .env and paste in your API keys first.
  pause
  exit /b 1
)
start "" http://localhost:4747
node serve.mjs
pause
