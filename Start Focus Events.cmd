@echo off
rem Double-click to run Focus Events at http://localhost:8765/
rem (needed once to install it as an app; after that it also works offline)
start "" "http://localhost:8765/"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Root "%~dp0." -Port 8765
