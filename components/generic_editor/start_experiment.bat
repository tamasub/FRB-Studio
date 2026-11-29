@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
  py -3 start_experiment.py
) else (
  python start_experiment.py
)
if errorlevel 1 pause
