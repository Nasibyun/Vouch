@echo off
setlocal
pushd "%~dp0"
where npm.cmd >nul 2>&1 || (echo Install Node.js 24 LTS first. See START_HERE.md. & goto :fail)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || (echo Install Node.js 24 LTS first. & goto :fail)
where py >nul 2>&1
if errorlevel 1 (
    python -c "import sys; sys.exit(not (sys.version_info >= (3,12)))" || (echo Install Python 3.13 first. & goto :fail)
    python -m venv backend\.venv || goto :fail
) else (
    py -3.13 -m venv backend\.venv || (echo Install Python 3.13 first. & goto :fail)
)
backend\.venv\Scripts\python.exe -m pip install --disable-pip-version-check -r backend\requirements.txt || goto :fail
pushd frontend
call npm.cmd ci
if errorlevel 1 (popd & goto :fail)
call npm.cmd run build
if errorlevel 1 (popd & goto :fail)
popd
if not exist backend\.env copy backend\.env.example backend\.env >nul
echo Setup complete. Edit backend\.env, then run doctor.bat and start.bat.
popd
exit /b 0
:fail
echo Setup failed. See START_HERE.md for troubleshooting.
popd
exit /b 1
