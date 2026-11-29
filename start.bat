@echo off
setlocal
cd /d "%~dp0"
if not exist backend\.venv\Scripts\python.exe (echo Run setup.bat first. & exit /b 1)
backend\.venv\Scripts\python.exe -B scripts\windows_app.py start
exit /b %errorlevel%
