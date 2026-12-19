@echo off
setlocal
cd /d "%~dp0T01"
python -B -X utf8 server.py --open
if errorlevel 1 pause
