@echo off
setlocal DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24+ or use the prebuilt Windows x64 ZIP.
  goto failed
)
call npm.cmd ci --no-audit --no-fund
if errorlevel 1 goto failed
call npm.cmd run build
if errorlevel 1 goto failed
node plugin.mjs install
if errorlevel 1 goto failed
popd
pause
exit /b 0
:failed
popd
pause
exit /b 1
