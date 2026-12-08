# Bảo mật Photohub

## Mô hình

- Ứng dụng chạy cục bộ trên máy Windows của tiệm; không có cloud.
- Customer Web và Admin Desktop dùng chung một tiến trình Electron.
- Khách chỉ có quyền: xem thông tin công khai (brand/tên), nhận diện SĐT, tạo hồ sơ, gửi ảnh, xem mã lượt gửi của chính uploadId.
- Admin API chỉ chấp nhận request từ **loopback** (máy chủ). Truy cập từ IP LAN bị trả 403.
- Public API chỉ chấp nhận client trong dải mạng riêng/LAN cấu hình; chặn IP public và chặn host lạ (giảm DNS rebinding).

## Kiểm soát chính

| Khu vực | Biện pháp |
|---|---|
| Upload | Giới hạn số file/ dung lượng; magic-byte sniffing; tên file sanitize; lưu ngoài root bị chặn; chunk offset; SHA-256 |
| Path traversal | `safeJoin`/resolve + prefix check; không dùng tên khách/brand làm path trực tiếp |
| XSS | Brand validate + React escape + escape HTML poster; CSP chặt; không `unsafe-eval` |
| Admin | Loopback-only API; contextIsolation; preload API tối thiểu; IPC chỉ trong app |
| LAN | IP allowlist/private ranges; firewall chỉ Private; không port-forward |
| HTTPS | TLS server; HSTS khi cert hợp lệ; ACME DNS-01; private key quyền 0600 |
| Rate limit | identify/register/upload/preview/status; preview HEIC tối đa 2 đồng thời |
| Realtime | WS giới hạn 100 client, heartbeat; chỉ brand/paused gửi cho client không phải admin |
| Dữ liệu | SQLite WAL; backup/restore kiểm tra integrity; DB cũ giữ `.pre-restore` |
| Secrets | Token/cert nằm trong `%APPDATA%\HungHUB`; không trả qua public API; không log token |

## Những gì KHÔNG phải xác thực

Số điện thoại chỉ để nhận diện hồ sơ, **không** phải mật khẩu. Người biết SĐT có thể thấy tên chào và gửi ảnh vào hồ sơ đó. Không dùng Customer Web để xem dữ liệu riêng tư hay lịch sử ảnh.

## Token DuckDNS & trợ lý tên miền

- Token chỉ nhập trong app chính hoặc app con; lưu mã hóa bằng **Windows DPAPI (safeStorage)**, không nằm trong `AppSettings`, không trả qua IPC công khai/Customer Web, không ghi log.
- App con dùng preload tối thiểu, pairing token một lần trong `additionalArguments`; main chỉ chấp nhận IPC từ đúng `webContents` + token. Cửa sổ khác/tiến trình khác không giả mạo được.
- Các thao tác ghi DNS/ACME chỉ gọi `www.duckdns.org` và Let's Encrypt (kèm DNS công cộng để kiểm tra), không có Cloudflare/telemetry/dịch vụ khác.
- `openExternal` chỉ mở duckdns.org/letsencrypt.org.
- Khi nghi lộ token: thu hồi/tạo token mới trên DuckDNS, mở trợ lý nhập lại; không dán token vào chat/issue.

## Khuyến nghị triển khai

- Dùng domain HTTPS hợp lệ cho khách; self-signed chỉ dev.
- Không mở cổng 8443 ra Internet; chỉ Private network.
- Đặt mật khẩu Windows, bật BitLocker cho ổ chứa ảnh nếu có dữ liệu nhạy cảm.
- Sao lưu định kỳ; bảo vệ file backup (có thể chứa thông tin khách).
- Không chia sẻ token DuckDNS; thu hồi/tạo token mới nếu nghi lộ.
- Kiểm tra log khi có truy cập bất thường.

## Báo lỗ hổng

Đây là phần mềm nội bộ, không có chương trình bug bounty công khai. Gửi báo cáo riêng cho chủ repo (HoAnTrieu) qua kênh liên hệ của tiệm/GitHub private; **không** tạo issue công khai chứa token, mật khẩu, ảnh khách hoặc PII. Kèm phiên bản, bước tái hiện, mức ảnh hưởng; không gửi dữ liệu khách thật.

## Giới hạn đã biết

- Chưa có audit bên thứ ba; chưa ký số installer.
- ACME/DNS provider phụ thuộc mạng ngoài khi cấp/gia hạn.
- Chưa kiểm chứng trên iPhone thật/VM Windows sạch trong môi trường build.
- Screen reader/accessibility chưa audit toàn diện.
