@echo off
setlocal
cd /d "%~dp0plot-designer"
where py >nul 2>nul
if not errorlevel 1 (
  py -3 server.py
) else (
  python server.py
)
if errorlevel 1 (
  echo Plot designer stopped with an error. See the message above.
  pause
)
