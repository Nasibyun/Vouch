@echo off
setlocal
cd /d "%~dp0"
if not exist backend\.venv\Scripts\python.exe (echo Python environment missing. Run setup.bat and see START_HERE.md. & exit /b 1)
backend\.venv\Scripts\python.exe -B scripts\windows_app.py doctor %1
exit /b %errorlevel%
