@echo off
setlocal
node "%~dp0bin\wb-purge.js" %*
set "CODE=%ERRORLEVEL%"
endlocal & exit /b %CODE%
