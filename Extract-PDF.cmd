@echo off
setlocal
python.exe -I -B -X utf8 "%~dp0skills\pdf-to-kpack\scripts\pdf_picker.py" "%~1"
if errorlevel 1 pause
