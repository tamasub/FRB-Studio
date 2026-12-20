@echo off
setlocal
cd /d "%~dp0"

pause

if "%~1"=="" (
  echo Usage: export.cmd "https://chatgpt.com/share/6b273db9-7ea8-83ec-94ac-544a90ce9df0" [output-dir]
  exit /b 2
)
pause

if "%~2"=="" (
  node export_chatgpt_share.mjs "%~1" "output"
) else (
  node export_chatgpt_share.mjs "%~1" "%~2"
)

exit /b %errorlevel%

pause