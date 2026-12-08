@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title Hùng HUB - Chạy ứng dụng
set "PATH=%USERPROFILE%\.bun\bin;%PATH%"

if not exist "node_modules\electron\dist\electron.exe" (
  echo Chưa có môi trường. Hãy chạy SETUP-ENVIRONMENT.bat trước.
  pause
  exit /b 1
)
if not exist "dist-electron\main.js" goto build
if not exist "dist-web\index.html" goto build
if not exist "dist-admin\index.html" goto build
goto start

:build
echo Đang build lần đầu...
call bun run build
if errorlevel 1 (
  echo [LỖI] Build thất bại. Xem log và chạy lại SETUP-ENVIRONMENT.bat.
  pause
  exit /b 1
)

:start
echo Đang mở Hùng HUB...
call bun run start
if errorlevel 1 (
  echo.
  echo [LỖI] Ứng dụng thoát với lỗi. Xem %APPDATA%\HungHUB\logs.
  pause
)
exit /b 0
