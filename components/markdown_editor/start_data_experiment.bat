@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
  py -3 "..\data_source\local_host.py"
) else (
  python "..\data_source\local_host.py"
)
if errorlevel 1 pause
