# HTTPS miễn phí cho Customer Web (Safari iPhone)

Mục tiêu: `https://tiemcuaban.duckdns.org:8443` mở trên iPhone **không cảnh báo**, không cần khách cài chứng chỉ, **không mở cổng, không chỉnh router, không đưa app ra Internet**.

Cách nhanh nhất: **Cài đặt → HTTPS/TLS → Mở Trợ lý tên miền**. Trợ lý là cửa sổ riêng, có shortcut **Hùng HUB - Trợ lý tên miền** trong Start Menu.

## 1. Vì sao cần tên miền?

Không thể có chứng chỉ được iPhone tin cậy cho địa chỉ IP nội bộ (`192.168.x.x`) mà không cài chứng chỉ/CA lên từng điện thoại. Let's Encrypt cấp chứng chỉ cho **tên miền thật**. DNS-01 xác minh qua bản ghi TXT, nên không cần mở cổng 80/443 hay port-forward.

DuckDNS là dịch vụ tên miền động miễn phí. Bản ghi A sẽ trỏ về **IP LAN** của máy tiệm; từ ngoài Internet, địa chỉ riêng này không truy cập được.

## 2. Trợ lý tên miền (khuyến nghị)

1. Mở **Cài đặt → HTTPS/TLS → Mở Trợ lý tên miền**.
2. Bấm **Mở duckdns.org**. Đăng nhập bằng Google/GitHub hoặc tạo tài khoản tại trang DuckDNS. Trợ lý **không** tạo tài khoản, không vượt captcha.
3. Trong DuckDNS, tạo tên miền phụ, ví dụ `tiemcuaban` → thành `tiemcuaban.duckdns.org`.
4. Quay lại trợ lý, nhập tên miền phụ + **token DuckDNS**, bấm **Kiểm tra với DuckDNS**.
5. Chọn **IP LAN** (ưu tiên Wi-Fi/Hotspot đang phục vụ khách), bấm **Lưu và cập nhật bản ghi A**.
6. Trợ lý kiểm tra DNS bằng Windows + DNS công cộng. Nếu báo lệch/rebinding, xử lý theo mục 5.
7. Bấm tiếp tục. Trợ lý ghi TXT qua DuckDNS, chờ lan truyền, **chạy Let's Encrypt staging trước**, sau đó xin chứng chỉ thật, cài và bật HTTPS.
8. Màn hình thành công hiện URL, hạn chứng chỉ và QR để thử bằng iPhone.

Token được lưu **mã hóa Windows DPAPI**, không ghi log, không trả qua Customer Web, không nằm trong `settings.json`/repo. Cửa sổ trợ lý dùng preload riêng + pairing token một lần; tiến trình khác không gọi được IPC của trợ lý.

## 3. Cấu hình thủ công (người rành kỹ thuật)

Vẫn dùng được trong **Cài đặt → HTTPS/TLS**:

- Chế độ **Let's Encrypt**, nhập tên miền/email.
- Nhà cung cấp DNS **DuckDNS** (cần token) hoặc **Thêm bản ghi thủ công**.
- Với DNS thủ công, app hiện TXT name/value; thêm tại nhà cung cấp DNS rồi bấm **Tôi đã thêm — Xác minh** trong 15 phút.
- Nút **Dùng môi trường thử (staging)** chỉ để kiểm tra; chứng chỉ staging **không** được cài vào máy chủ.
- Tự gia hạn chỉ chạy khi có token DuckDNS. Với DNS thủ công, gia hạn bằng tay trước khi hết hạn.

## 4. Bản ghi DNS

| Type | Name | Content |
|---|---|---|
| A | `tiemcuaban.duckdns.org` | `192.168.1.5` (IP LAN máy tiệm) |

- Có thể cập nhật bằng API DuckDNS: `https://www.duckdns.org/update?domains=tiemcuaban&token=TOKEN&ip=192.168.1.5&verbose=true`.
- Trợ lý tự làm bước này; không cần mở trang quản lý.
- Nếu IP LAN đổi, app tự cập nhật A record và giữ nguyên tên miền/QR cũ.

## 5. DNS rebinding protection

Một số router chặn tên miền công cộng phân giải về IP riêng. Triệu chứng: DNS công cộng đúng IP LAN nhưng máy/điện thoại không mở được.

Các lựa chọn trong phạm vi máy admin:

- Tắt **DNS rebinding protection** cho tên miền tiệm trên router (chỉ khi bạn quản lý router).
- Thêm local DNS override trên router/Pi-hole để trả tên miền về IP LAN.
- Nếu admin phát Wi-Fi bằng **Windows Hotspot**, có thể đổi DNS của chính máy admin sau khi đồng ý; trợ lý chỉ hướng dẫn, không tự sửa cấu hình hệ thống/router.

Không có cách nào trong app tự vượt qua DNS rebinding mà không thay đổi router — điều này cần xác nhận trên mạng thật của cửa hàng.

## 6. Kiểm tra iPhone thật (thủ công)

- [ ] Safari mở `https://tiemcuaban.duckdns.org:8443` không cảnh báo.
- [ ] Không cần cài profile/chứng chỉ.
- [ ] QR Wi-Fi kết nối đúng mạng.
- [ ] Chọn ảnh HEIC, xem preview, gửi thành công.
- [ ] Ảnh gốc `.heic` nằm trong thư mục lưu.
- [ ] Tắt Wi-Fi giữa chừng → báo lỗi rõ; bật lại → Thử lại không tạo ảnh trùng.
- [ ] Khách khác không xem được dữ liệu của khách trước.

Chưa có iPhone thật/domain thật trong môi trường build; các bước trên là checklist bàn giao.

## 7. Gia hạn & sự cố

- Chứng chỉ 90 ngày; app tự gia hạn khi còn ≤ 21 ngày và có token DuckDNS.
- Token bị thu hồi/tên miền bị xóa → Dashboard/HTTPS báo lỗi; mở trợ lý nhập lại token/tên miền.
- Mất Internet khi gia hạn → app thử lại với backoff; mở app khi có mạng để tiếp tục.
- Không gửi token cho ai; không dán token vào chat/issue.
