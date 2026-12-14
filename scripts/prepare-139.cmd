@echo off
setlocal
cd /d "%~dp0.."
if exist release\candidate-139\latest.yml (
  echo Candidate already built. Run node scripts\stage-139.mjs to stage a fresh Sandbox test.
  exit /b 0
)
echo Building Maelstrom VTT 1.3.9 in release\candidate-139. No publishing or host installation.
call node_modules\.bin\electron-builder.cmd --win nsis --publish never --config.directories.output=release/candidate-139 > release\139-native-build.log 2>&1
if errorlevel 1 goto failed
type release\139-native-build.log
echo Running isolated NSIS macro checks...
node scripts\check-nsis-native.mjs > release\139-native-tests.log 2>&1
type release\139-native-tests.log
exit /b %errorlevel%
:failed
type release\139-native-build.log
exit /b 1
