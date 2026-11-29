@echo off
setlocal
cd /d "%~dp0"
if not exist backend\.venv\Scripts\python.exe (echo No InvoiceIQ environment found. & exit /b 0)
backend\.venv\Scripts\python.exe -B scripts\windows_app.py stop
exit /b %errorlevel%
