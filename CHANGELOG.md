# Changelog

## [1.1.1] - 2026-12-09

### Added
- Bảng QR có thêm tùy chỉnh: dòng eyebrow, tên studio + mô tả, 3 điểm nổi bật (tiêu đề/mô tả), ghi chú chân bảng, nhãn địa chỉ; logo/màu nhấn vẫn giữ.
- Đổi nhận diện mặc định sang **Photohub**; icon chữ **PH** đen trên nền vàng; migration tên mặc định cũ “Hùng” sang Photohub một lần.

### Fixed
- **Thư mục lưu ảnh**: bỏ tiền tố giờ phút giây (`HHMMSS_`); toàn bộ ảnh của một lượt gửi nằm chung thư mục `ngày/khách/HHxxxx`, kể cả khi các file về lệch giây hoặc qua nửa đêm.
- Chuông thông báo: nút X/Đóng, click ngoài, Escape; portal phủ toàn cửa sổ.
- Ring dung lượng cố định 84×84, không méo khi resize/đường dẫn dài.
- Bỏ nút **In** khỏi QR studio (PNG/PDF vẫn còn).
- Logo chữ không còn cắt chân chữ “g/y” do line-height.
- Ẩn/xóa submission không có file (0 ảnh/0 B) khỏi danh sách, dashboard, thông báo; prune sau 1 ngày.
- Dọn file `.tmp` còn sót khi tạo thumbnail lỗi/timeout; prune file mồ côi sau 1 ngày.
- Đồng bộ Explorer nhận diện đúng thư mục `HHxxxx` không có tiền tố thời gian; bỏ `stat` lặp khi ingest file mới.

### Notes
- Bản phát hành chính thức thay thế chuỗi RC. Installer chưa ký số; các mục iPhone/router/Wi-Fi/HEIC thật vẫn cần xác nhận tại cửa hàng theo `docs/RC-CHECKLIST.md`.

## [1.1.1-rc.3] - 2026-12-08

### Fixed
- **Bell popover:** thêm nút X/Đóng, đóng khi bấm ngoài và Escape; render qua portal để overlay phủ toàn cửa sổ.
- **Storage card:** cố định kích thước ring 84×84, không co giãn khi cửa sổ hẹp/đường dẫn dài; đường dẫn ellipsis.
- **Bell header:** rộng tối đa 380px (theo viewport), tiêu đề không xuống dòng.

## [1.1.1-rc.2] - 2026-12-08

### Fixed
- Loại source map khỏi `dist-electron` và mọi `*.map` khỏi app.asar/installer; tránh đóng gói source/debug metadata thừa.
- Giữ nguyên các fix RC1 (static server, WebP EBUSY, lỗi từng file, local-only).

### Notes
- Pre-release RC2 thay thế RC1; không phải bản chính thức. Chưa kiểm chứng trên Windows Sandbox/VM sạch/iPhones thật; xem `docs/RC-CHECKLIST.md`.

## [1.1.1-rc.1] - 2026-12-08

### Fixed
- Nâng `@fastify/static` 8.3.0 → 11.0.0 để vá lỗ hổng path traversal/route-guard (high) trong static server.
- **Upload WebP bị EBUSY** trên Windows: validate bằng buffer trước khi rename file tạm; thêm test hồi quy.
- Hiển thị lý do lỗi từng file trong danh sách upload (trước đây chỉ có trạng thái “Lỗi”).
- Bỏ chuỗi thương hiệu hard-code còn lại trong trợ lý tên miền/IPC; dùng tên thương hiệu cấu hình hoặc “ứng dụng chính”.
- RC packaging: build sạch, deploy ZIP + installer + SHA256SUMS; không đóng gói dev dependency.

### Notes
- **Pre-release RC1**, không phải bản phát hành chính thức.
- Các advisory còn lại thuộc `electron-builder`/`node-tar` (dev/build), không có trong app.asar; không chặn bản cài.
- Chưa kiểm chứng trên Windows Sandbox/VM sạch; xem `docs/RC-CHECKLIST.md` cho phần thủ công.

## [1.1.1-beta.1] - 2026-12-08

### Added
- Gói **source test ZIP** chạy trên máy Windows mới: `SETUP-ENVIRONMENT.bat` cài Git/Bun/dependency, build và test; `START-HUNGHUB.bat` mở app.
- `TESTER-GUIDE.md` cho người test: checklist upload/thông báo/file lỗi/DuckDNS, cảnh báo không gửi token/dữ liệu thật.

### Notes
- Bản prerelease để test, không phải bản phát hành cuối; không thay đổi chức năng so với 1.1.0.
- Installer beta chưa ký số; chỉ dùng cho máy test.
- Script setup dùng Internet một lần để cài toolchain/dependency; app chạy local-only.

## [1.1.0] - 2026-12-08

### Added
- **Trợ lý tên miền DuckDNS**: app con một cửa sổ, mở từ Settings hoặc shortcut riêng; hướng dẫn tạo tài khoản/tên miền, kiểm tra token thật, chọn IP LAN, cập nhật bản ghi A, kiểm tra DNS công cộng, cảnh báo DNS rebinding.
- HTTPS tự động: ghi TXT qua DuckDNS, chờ lan truyền, chạy Let's Encrypt **staging trước** rồi production, cài chứng chỉ, cập nhật URL/QR; tự cập nhật A khi IP đổi, tự gia hạn ≤21 ngày với retry backoff.
- Token DuckDNS lưu mã hóa Windows DPAPI (safeStorage), không đi qua IPC công khai, không log.
- App con dùng preload riêng + pairing token một lần; chỉ nhận IPC từ cửa sổ đã ghép cặp.
- Shortcut Start Menu “Hùng HUB - Trợ lý tên miền” (`--domain-wizard`).
- Lịch sử thông báo: xóa từng thông báo, xóa đã đọc, xóa tất cả; nút X trong chuông và trang lịch sử.

### Fixed
- **Thông báo không tắt sau khi xem**: popup mở/đóng giờ đánh dấu đã đọc và cập nhật badge ngay; hỗ trợ tối đa 3 popup xếp chồng, tạm dừng auto-hide khi rê chuột, không đóng nhầm.
- **File sai loại không báo lỗi**: một allowlist chung, client chặn ngay ICO/SVG/PDF/0 byte/quá lớn, server kiểm magic bytes + decode ảnh; file lỗi hiện tên + lý do + gợi ý, file hợp lệ cùng lượt vẫn gửi; log `upload.reject`.
- **Chứng chỉ staging cũ bị nhận nhầm là hợp lệ**: nhận diện issuer `(STAGING)`/`Fake LE`, đánh dấu không an toàn và cảnh báo; luồng mới không cài staging.
- Server chỉ bind IP LAN/Wi-Fi, không còn `0.0.0.0`; đổi IP sẽ rebind và cập nhật DuckDNS.
- Bỏ Cloudflare API (outbound ngoài phạm vi local-only); `openExternal` giới hạn DuckDNS/Let's Encrypt.
- Script không tự tải VC++/Bun/Git từ Internet; chỉ cảnh báo và yêu cầu cài thủ công.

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
