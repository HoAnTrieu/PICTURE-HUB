@echo off
chcp 65001 >nul
setlocal
title Hùng HUB - Build release
echo.
echo ============================================================
echo   Hùng HUB - Build installer + ZIP triển khai
echo ============================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-release.ps1" %*
set "RC=%ERRORLEVEL%"
echo.
if not "%RC%"=="0" (
  echo [LỖI] Build thất bại. Xem log trong scripts\logs.
) else (
  echo [OK] Đã tạo installer và ZIP trong thư mục dist\.
)
echo.
pause
exit /b %RC%
