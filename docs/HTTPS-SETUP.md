# HTTPS hợp lệ cho Customer Web (Safari iPhone)

Mục tiêu: `https://anh.tiem.vn` mở trên iPhone **không cảnh báo**, không cần khách cài chứng chỉ, không mở dịch vụ ra Internet.

## 1. Chuẩn bị

- Tên miền do bạn quản lý, ví dụ `anh.tiem.vn`.
- DNS tại **Cloudflare** (khuyến nghị) hoặc nhà cung cấp hỗ trợ thêm bản ghi TXT thủ công.
- Máy tính tiệm có IP LAN cố định (DHCP reservation), ví dụ `192.168.1.5`.
- Cổng HTTPS, mặc định **8443**.

## 2. Bản ghi DNS

Tạo bản ghi:

| Type | Name | Content | Proxy |
|---|---|---|---|
| A | `anh.tiem.vn` | `192.168.1.5` | DNS only (bật/tắt proxy đều được, DNS-01 không phụ thuộc) |

- DNS phải trả về **IP LAN** khi điện thoại trong Wi-Fi truy vấn.
- Nếu router bật **DNS rebinding protection**, tên miền trỏ về IP riêng có thể bị chặn. Tắt tính năng này cho tên miền của tiệm, hoặc cấu hình DNS nội bộ (Pi-hole/router) trả bản ghi A về IP LAN.
- Không cần mở port 80 hay 443 ra Internet.

## 3. Cloudflare API token

Vào Cloudflare → My Profile → API Tokens → Create Token → Custom token:

- Permissions:
  - `Zone → Zone → Read`
  - `Zone → DNS → Edit`
- Zone Resources: chỉ chọn zone của tên miền tiệm.
- TTL: tuỳ bạn; token hết hạn thì cần cập nhật trong app.

Dán token vào **Cài đặt → HTTPS/TLS → Cloudflare API Token**. Token lưu cục bộ trên máy, không gửi lên cloud khác.

## 4. Cấp chứng chỉ trong app

1. Cài đặt → HTTPS/TLS.
2. Chọn **Let's Encrypt**.
3. Nhập tên miền `anh.tiem.vn`, email liên hệ.
4. Chọn **Cloudflare (tự động)**, dán token.
5. Lưu cấu hình → **Cấp / gia hạn tự động**.
6. App tạo TXT `_acme-challenge.anh.tiem.vn` qua Cloudflare, xác minh DNS-01, nhận chứng chỉ, khởi động lại HTTPS server.
7. Trạng thái phải hiện **Hợp lệ** kèm số ngày còn lại.

Nếu lỗi, xem `error` trong app và log tại `%APPDATA%\HungHUB\logs`. Lỗi thường gặp:

- Token thiếu quyền Zone/DNS.
- Domain chưa nằm trong Cloudflare zone.
- DNS vừa tạo chưa propagate (thử lại sau 1–2 phút).
- Tên miền viết sai hoặc có `www`/wildcard chưa hỗ trợ.

## 5. DNS thủ công (không dùng Cloudflare)

1. Chọn **Thêm bản ghi thủ công**.
2. Bấm cấp chứng chỉ; app hiển thị tên TXT + giá trị.
3. Thêm bản ghi vào DNS nhà cung cấp.
4. Quay lại app → **Tôi đã thêm — Xác minh**.
5. Giữ cửa sổ app mở đến khi hoàn tất. Cách này cần lặp lại khi gia hạn.

## 6. Gia hạn & cảnh báo

- App tự kiểm tra định kỳ, gia hạn khi chứng chỉ còn **≤ 21 ngày** (cần auto-renew bật và token còn hiệu lực).
- Dashboard/Settings hiển thị hạn; app cảnh báo khi gần hết hạn.
- Nếu app tắt nhiều ngày, mở lại app sẽ kiểm tra và gia hạn.

## 7. Self-signed (chỉ để thử)

Khi chưa có domain/token, app dùng chứng chỉ tự ký để dev nội bộ. iPhone sẽ cảnh báo và **không đạt yêu cầu bàn giao**. UI luôn hiện cảnh báo đỏ trong trạng thái này.

## 8. Kiểm tra iPhone thật

- [ ] Safari mở `https://anh.tiem.vn:8443` không cảnh báo.
- [ ] Không cần cài profile/chứng chỉ.
- [ ] QR Wi-Fi kết nối đúng.
- [ ] QR truy cập mở đúng trang.
- [ ] Gửi ảnh HEIC, preview, nhận mã lượt gửi.
- [ ] Thử tắt Wi-Fi giữa chừng, bật lại, bấm Thử lại; không tạo ảnh trùng.
- [ ] Kiểm tra ảnh gốc `.heic` trong thư mục lưu.

## 9. Bảo mật

- Không đưa token/DNS API key vào QR, README, ảnh chụp hay log.
- Không mở cổng 8443 ra Internet.
- Chỉ cho phép dải mạng nội bộ trong Cài đặt → Mạng.
- Chứng chỉ và token nằm trong `%APPDATA%\HungHUB`, cần quyền tài khoản Windows của tiệm.
