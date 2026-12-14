@echo off
setlocal
cd /d "%~dp0"
echo ========================================================================
echo   Maelstrom VTT - Automated Release Qualification Suite
echo ========================================================================
echo.
call npm run qualify
set "RC=%ERRORLEVEL%"
echo.
if exist "docs\release-qualification\latest\report.html" (
  echo Opening consolidated qualification report in your browser...
  start "" "docs\release-qualification\latest\report.html"
)
if not "%RC%"=="0" (
  echo.
  echo Release Qualification BLOCKED (exit code %RC%). See report.html / report.md.
  pause
  exit /b %RC%
)
echo.
echo Release Qualification PASSED!
pause
exit /b 0
