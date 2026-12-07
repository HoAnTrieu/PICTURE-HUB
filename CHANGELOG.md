# Changelog

## [1.0.0] - 2026-12-08

### Added
- Admin Desktop: dashboard, biểu đồ ngày/tuần/tháng/tuỳ chọn, realtime popup, lượt gửi, thư viện virtualized, thùng rác, Mini CRM, hợp nhất hồ sơ, xuất CSV.
- Customer Web tối ưu điện thoại: nhận diện SĐT, chào khách quen, chọn/xem trước/bỏ ảnh, upload chunk resume, mã lượt gửi.
- Upload ảnh gốc (JPG/PNG/WebP/AVIF/TIFF/HEIC), preview HEIC bằng libheif WASM.
- Tùy chỉnh thương hiệu với live preview, khôi phục mặc định, không ảnh hưởng dữ liệu/URL/chứng chỉ.
- QR Wi-Fi + QR HTTPS, bảng in A4, xuất PNG/PDF.
- HTTPS Let's Encrypt DNS-01 (Cloudflare/thủ công), tự gia hạn/cảnh báo hạn; self-signed dự phòng.
- Đồng bộ hai chiều với Windows Explorer; ảnh thiếu không xoá hồ sơ/lịch sử.
- Backup/restore streaming, System Tray, khởi động cùng Windows, first-run wizard, logs/chẩn đoán.
- Installer NSIS per-user, script setup/check/build-release, gói triển khai ZIP.

### Fixed
- Rò rỉ bộ nhớ: blob URL/File ở Customer Web, dữ liệu drawer admin, timer, session/WebSocket, thumbnail queue.
- Backup restore cũ nạp cả ZIP vào RAM; thay bằng streaming, chống zip-slip, thay DB an toàn.
- Sync rename/move, đổi storage root giữa lúc quét, cập nhật hash khi file đổi.
- Các nút không phản hồi, thiếu trạng thái lỗi, onboarding/HTTPS, self-signed khi đổi domain.

### Security
- Admin API loopback-only; LAN allowlist; rate limits; CSP; path traversal/upload validation; XSS brand.
- Giới hạn preview HEIC, body JSON, kết nối WS, dọn token hết hạn.
