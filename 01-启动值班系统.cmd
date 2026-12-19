@echo off
setlocal
title T01 Duty
cd /d "%~dp0T01"
if not exist "native\python\python.exe" goto fallback
"native\python\python.exe" -X utf8 -B server.py --open
if errorlevel 1 goto error
exit /b
:fallback
call "%~dp0run.cmd"
exit /b %errorlevel%
:error
echo T01 could not start. Check the messages above or see README.md.
pause
