# Hùng HUB — bản chạy thử trên máy mới

Đây là **bản prerelease để test**, không phải bản phát hành cuối. Không có dữ liệu khách thật, token, chứng chỉ hay database trong ZIP.

## Yêu cầu

- Windows 10 1809+ / Windows 11, 64-bit.
- Internet cho lần cài đầu (tải Git/Bun/dependency/Electron).
- Khoảng 2 GB trống; không cần cài Node.js/Python/Visual Studio.
- Không cần quyền Administrator nếu dùng winget/Bun per-user. Nếu cài Git cần quyền, chạy file BAT bằng **Run as administrator**.

## Cài và chạy

1. Giải nén ZIP ra thư mục thường, ví dụ `D:\HungHUB-Test` (không giải nén vào Program Files).
2. Nháy đúp **`SETUP-ENVIRONMENT.bat`**.
   - Script kiểm tra Windows, cài Git/Bun nếu thiếu, tải dependency, build và chạy test.
   - Lần đầu có thể mất 3–10 phút tùy mạng.
3. Nháy đúp **`START-HUNGHUB.bat`** để mở app.
4. Làm theo wizard lần đầu: chọn thư mục ảnh, đặt tên tiệm, kiểm tra mạng.
5. Trên điện thoại cùng Wi-Fi, mở địa chỉ trong **Cài đặt → Mạng** hoặc quét QR.
6. Nếu Windows Firewall hỏi, chọn **Private networks**.

## Test nhanh

- Gửi 1 ảnh JPG/PNG từ điện thoại → popup + thông báo + badge.
- Bấm **Xem ngay** → badge giảm, thông báo đã đọc; bấm X trên popup cũng giảm badge.
- Chọn file `.ico`/`.pdf` → app báo lỗi ngay, không upload; gửi kèm ảnh hợp lệ vẫn nhận ảnh.
- Gửi HEIC từ iPhone → preview + lưu file gốc.
- Cài đặt → HTTPS/TLS → **Mở Trợ lý tên miền** → test DuckDNS bằng token riêng (không gửi token cho ai).
- Khởi động lại app → lịch sử thông báo/trạng thái đã đọc còn nguyên.
- Đóng app, mở lại → dữ liệu trong `%APPDATA%\HungHUB` và thư mục ảnh còn nguyên.

## Lưu ý bảo mật

- **Không** dán token DuckDNS vào chat/issue/screenshot. Nhập trực tiếp trong Trợ lý tên miền.
- Ứng dụng chỉ chạy trong LAN; không mở cổng, không chỉnh router, không tunnel.
- Bản test chưa ký số: SmartScreen có thể cảnh báo lần đầu.
- Đây là bản prerelease; báo lỗi kèm phiên bản, bước tái hiện và log trong `%APPDATA%\HungHUB\logs` (không gửi ảnh khách thật).

## Gỡ / xóa dữ liệu test

- Đóng app, xóa thư mục giải nén.
- Dữ liệu test nằm ở `%APPDATA%\HungHUB` và thư mục ảnh đã chọn; chỉ xóa sau khi đã sao lưu.
