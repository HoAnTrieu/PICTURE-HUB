@echo off
chcp 65001 >nul
setlocal
title Hùng HUB - Thiết lập môi trường phát triển
echo.
echo ============================================================
echo   Hùng HUB - Thiết lập môi trường phát triển
echo ============================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-dev.ps1" %*
set "RC=%ERRORLEVEL%"
echo.
if not "%RC%"=="0" (
  echo [LỖI] Thiết lập thất bại. Xem log trong thư mục scripts\logs.
  echo Không đóng cửa sổ này trước khi chụp lại thông báo lỗi.
) else (
  echo [OK] Thiết lập hoàn tất.
)
echo.
pause
exit /b %RC%
