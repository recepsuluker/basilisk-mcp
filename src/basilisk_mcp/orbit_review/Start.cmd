@echo off
setlocal
cd /d "%~dp0"
where python.exe >nul 2>nul
if errorlevel 1 goto launcher
python.exe -B -X utf8 review.py %*
if errorlevel 1 goto failed
exit /b
:launcher
where py.exe >nul 2>nul
if errorlevel 1 goto failed
py.exe -3 -B -X utf8 review.py %*
if errorlevel 1 goto failed
exit /b
:failed
echo Orbit Review needs Python 3.11 or newer. See README.md.
pause
exit /b 1
