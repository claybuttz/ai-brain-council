@echo off
rem The nightly review on this PC. Windows Task Scheduler runs this file; it can
rem also be double-clicked, or run with --dry for a trial that posts nothing.
cd /d "%~dp0.."
node tools\nightly-local.mjs %*
exit /b %ERRORLEVEL%
