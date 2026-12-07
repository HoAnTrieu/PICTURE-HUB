@echo off
chcp 65001 >nul
setlocal
title Hùng HUB - Kiểm tra và cài đặt
echo.
echo ============================================================
echo   Hùng HUB - Kiểm tra máy và cài đặt tại cửa hàng
echo ============================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0check-and-install.ps1" %*
set "RC=%ERRORLEVEL%"
echo.
if not "%RC%"=="0" (
  echo [LỖI] Kiểm tra/cài đặt chưa hoàn tất. Xem log trong scripts\logs.
  echo Không đóng cửa sổ này trước khi chụp lại thông báo lỗi.
) else (
  echo [OK] Đã hoàn tất kiểm tra/cài đặt.
)
echo.
pause
exit /b %RC%
