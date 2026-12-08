@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title Hùng HUB - Cài môi trường chạy thử
echo.
echo ============================================================
echo   Hùng HUB - Cài môi trường trên máy mới
echo ============================================================
echo.
echo Script sẽ cài Git/Bun (nếu thiếu), tải dependency, build và chạy test.
echo Cần Internet cho lần cài đầu tiên. Ứng dụng sau đó chạy local-only.
echo.
call "%~dp0scripts\setup-dev.bat"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo [LỖI] Cài môi trường chưa xong. Xem log trong scripts\logs.
  echo Nếu thiếu Git/Bun, cài thủ công rồi chạy lại file này.
  pause
  exit /b %RC%
)
echo.
echo [OK] Môi trường đã sẵn sàng. Mở ứng dụng bằng START-HUNGHUB.bat.
pause
exit /b 0
