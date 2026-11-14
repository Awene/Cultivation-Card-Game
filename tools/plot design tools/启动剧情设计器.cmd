@echo off
setlocal
cd /d "%~dp0plot-designer"
where py >nul 2>nul
if not errorlevel 1 (
  py -3 server.py --open
) else (
  python server.py --open
)
if errorlevel 1 (
  echo Please check Python 3 installation or whether port 8768 is occupied.
  pause
)
