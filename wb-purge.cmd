@echo off
chcp 65001 >nul 2>&1
setlocal
node "%~dp0bin\wb-purge.js" %*
set "CODE=%ERRORLEVEL%"
rem 无参数双击时停留窗口；带参数（命令行/CI）直接返回，不阻塞管道。
if "%~1"=="" (
  echo.
  echo ----------------------------------------
  if not "%CODE%"=="0" echo Exit code: %CODE%
  pause
)
endlocal & exit /b %CODE%
