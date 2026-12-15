@echo off
chcp 65001 >nul 2>&1
cd /d "%~dp0"

echo Starting wb-purge launcher...
where python >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Python not found in PATH. Install Python 3.8+ and check "Add to PATH".
  echo.
  pause
  exit /b 1
)

python "%~dp0wb-purge-gui.py" %*
set "CODE=%ERRORLEVEL%"

echo.
echo ----------------------------------------
if not "%CODE%"=="0" echo Exit code: %CODE%
pause
exit /b %CODE%
