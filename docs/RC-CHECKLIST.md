# Checklist kiểm tra thủ công — bản 1.1.1

Bản **1.1.1** là bản phát hành chính thức. Các mục dưới đây chưa thể xác nhận trong môi trường build (không có iPhone/router/Wi-Fi cửa hàng/VM sạch). Đánh dấu khi đã làm thật tại cửa hàng.

## 1. iPhone Safari + HTTPS
- [ ] Điện thoại cùng Wi-Fi, mở địa chỉ HTTPS trong Cài đặt → Mạng.
- [ ] Safari **không** cảnh báo chứng chỉ; không cần cài profile.
- Cách làm: nhập/token DuckDNS trong Trợ lý tên miền, cấp chứng chỉ thật (staging chỉ để test nội bộ).

## 2. HEIC từ iPhone thật
- [ ] Chọn ảnh HEIC trong ảnh gốc iPhone, xem preview, gửi thành công.
- [ ] File `.heic` gốc nằm đúng thư mục ngày/khách/HHxxxx; thumbnail admin hiển thị.
- [ ] Gửi nhiều ảnh cùng lượt (có ảnh về lệch giây): tất cả nằm trong đúng một thư mục `HHxxxx`, không có tiền tố giờ phút giây.
- [ ] Ảnh HEIC lỗi/quá lớn bị báo rõ, không làm hỏng lượt gửi khác.

## 3. DNS rebinding của router cửa hàng
- [ ] Trên điện thoại khách, tên miền DuckDNS phân giải đúng IP LAN của máy tiệm.
- [ ] Nếu không: kiểm tra router có bật DNS rebinding protection; tắt cho tên miền tiệm hoặc thêm local DNS override.
- Không tự sửa router nếu không rõ; ghi lại IP/tên miền để nhờ hỗ trợ.

## 4. Wi-Fi thật + QR
- [ ] Nhập đúng SSID/mật khẩu, in bảng QR.
- [ ] iPhone và Android quét QR Wi-Fi vào đúng mạng.
- [ ] Quét QR truy cập mở đúng Customer Web.
- [ ] Mã QR cũ vẫn dùng được khi IP LAN đổi (tên miền cố định).

## 5. In bảng QR
- [ ] Xuất PNG 2480×3508 và PDF A4.
- [ ] In thử khổ A4: không cắt chữ, QR đủ lớn, tên thương hiệu đúng.
- [ ] Kiểm tra logo (nếu dùng) không che QR.

## 6. Chạy qua đêm
- [ ] Mở app + Customer Web qua đêm, theo dõi RAM/CPU và log.
- [ ] Sau nhiều lượt gửi, thư viện vẫn mở nhanh; không rò rỉ dung lượng thumbnail.
- [ ] Kiểm tra cảnh báo dung lượng thấp và dọn thùng rác.

## 7. Mất điện thật
- [ ] Tắt điện đột ngột khi đang gửi nhiều ảnh.
- [ ] Mở lại app: DB mở được, không mất ảnh đã hoàn tất, khách bấm Thử lại không tạo ảnh trùng.
- [ ] Kiểm tra file `.part`/`.incoming` được dọn hoặc phục hồi đúng.

## 8. Gia hạn chứng chỉ
- [ ] Giả lập gần hết hạn (hoặc chờ) và xác nhận app tự gia hạn khi còn ≤21 ngày.
- [ ] Nếu lỗi: Dashboard/Toast báo, app retry backoff, token còn hiệu lực.
- [ ] Không cấp lại production liên tục nếu staging/token sai.

## Ghi chú
- Không gửi token DuckDNS, ảnh khách, database hoặc log chứa dữ liệu thật vào issue/chat.
- App chỉ chạy LAN, không mở cổng/port-forward/tunnel.
