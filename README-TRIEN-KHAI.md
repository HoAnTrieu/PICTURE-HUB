# Photohub — Cài đặt tại cửa hàng

## 3 bước

1. **Chạy `scripts\check-and-install.bat`**. Script kiểm tra Windows, dung lượng, cổng 8443, quyền ghi dữ liệu, runtime và thêm rule firewall **Private**, rồi mở installer.
2. Bấm **Install** (chọn thư mục cài nếu muốn). Bản cài per-user, không cần Administrator để chạy.
3. Mở **Photohub** → làm theo wizard: chọn thư mục ảnh → đặt tên thương hiệu → kiểm tra mạng/HTTPS. Cho phép firewall **Private** nếu Windows hỏi.

## Sau khi cài

- Dashboard phải báo **Đang nhận ảnh** và Customer Web **Đang chạy**.
- Vào **QR & bảng in**: nhập Wi-Fi, in bảng QR (PNG/PDF).
- Thử gửi 1 ảnh từ điện thoại cùng Wi-Fi. Ảnh sẽ nằm trong thư mục ngày/khách/lượt.
- Cài đặt → HTTPS/TLS nếu muốn dùng Let's Encrypt cho iPhone (xem `docs\HTTPS-SETUP.md`), hoặc mở **Trợ lý tên miền** từ Settings/Start Menu.
- Start Menu có thêm shortcut **Photohub - Trợ lý tên miền** để chạy riêng.
- Cài đặt → Sao lưu & khôi phục: chọn thư mục backup, bấm Sao lưu ngay.

## Lưu ý

- Không mở cổng 8443 ra Internet; chỉ mạng nội bộ.
- Bản cài chưa ký số: SmartScreen có thể cảnh báo lần đầu → More info → Run anyway.
- Không xoá `%APPDATA%\HungHUB` hoặc thư mục ảnh khi chưa sao lưu.
- Nếu iPhone cảnh báo HTTPS: chưa cấu hình được chứng chỉ hợp lệ; xem hướng dẫn HTTPS.
- Hỗ trợ: gửi log trong `%APPDATA%\HungHUB\logs` cùng ảnh chụp lỗi (không gửi token/mật khẩu).

Chi tiết: `docs\DEPLOYMENT.md`, `docs\TROUBLESHOOTING.md`.
