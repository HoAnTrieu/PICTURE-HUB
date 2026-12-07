# Xử lý sự cố

## Kết nối & mạng

**Điện thoại không mở được trang**
- Điện thoại và máy tính có cùng Wi-Fi/LAN không?
- Firewall Windows: app phải được cho phép ở **Private**, không phải Public.
- Router có bật **AP isolation/client isolation** không? Tắt để client thấy máy chủ.
- IP LAN có đổi? Xem Cài đặt → Mạng; in lại QR nếu cần.
- Cổng 8443 có bị app khác chiếm? Dashboard/Settings báo lỗi; đổi cổng.
- Thử `https://<IP>:8443` trực tiếp trên điện thoại (bỏ qua cảnh báo nếu self-signed).

**Mất kết nối LAN**
App kiểm tra mỗi 20 giây và hiện toast khi mất/đổi IP. Kết nối lại Wi-Fi, kiểm tra dây mạng, rồi mở Cài đặt → Mạng.

**IP thay đổi**
Đặt DHCP reservation theo MAC máy tính. App tự cập nhật URL; với self-signed, chứng chỉ được tạo lại; với domain, QR vẫn dùng domain.

## HTTPS / chứng chỉ

**iPhone cảnh báo chứng chỉ**
- Chưa cấu hình Let's Encrypt hoặc cấp thất bại.
- Domain phải trỏ A record về đúng IP LAN; token Cloudflare đủ quyền; DNS đã propagate.
- Router DNS rebinding protection có thể chặn domain → IP riêng.
- Kiểm tra giờ hệ thống Windows/iPhone đúng.
- Self-signed **không** dùng được cho khách thật.

**Gia hạn thất bại**
Token hết hạn/quyền; DNS provider lỗi; app phải đang mở. Xem log `%APPDATA%\HungHUB\logs`.

## Upload

**Ảnh kẹt / lỗi giữa chừng**
- Khách bấm **Thử lại**; server gửi tiếp theo offset, không gửi trùng.
- File quá lớn: giảm/khôi phục giới hạn trong Cài đặt → Giới hạn gửi ảnh.
- Ảnh sai định dạng/giả đuôi bị từ chối; nhờ khách chọn ảnh khác.
- Ổ đầy: dọn thùng rác/đổi ổ; app cảnh báo.

**HEIC không preview**
- File >48 MB hoặc HEIC lỗi decoder.
- Ảnh vẫn được lưu gốc nếu upload thành công; thumbnail có thể là placeholder.
- Thử ảnh HEIC nhỏ hơn hoặc chuyển JPG.

**Ảnh bị đánh dấu “Trùng”**
Hệ thống phát hiện nội dung giống nhau (SHA-256) nhưng **không tự xoá**. Kiểm tra và tự quyết định giữ/xoá.

## Thư viện & đồng bộ

**Ảnh ngoài Explorer không xuất hiện**
- Kiểm tra đúng thư mục lưu; bấm Đồng bộ ngay trong Cài đặt → Đồng bộ.
- Watcher có thể chậm 1–2 giây sau khi copy xong.
- File định dạng lạ/không phải ảnh bị bỏ qua.

**Ảnh biến mất khỏi thư viện**
File bị xoá/di chuyển ngoài app → trạng thái **Bị thiếu file**. Hồ sơ/lịch sử vẫn còn; khôi phục file vào đúng đường dẫn hoặc dùng sync.

**Thư viện chậm**
- Kiểm tra ổ đĩa (HDD/ổ mạng chậm), dung lượng trống.
- Thumbnail lần đầu sẽ được tạo dần; lần sau nhanh hơn.
- Đóng bớt app nặng khác; thử lọc theo ngày/khách.

## Dữ liệu & backup

**Khôi phục lỗi**
- File ZIP phải do Hùng HUB tạo, còn manifest + database.
- Không giải nén/sửa ZIP.
- App giữ database cũ `*.pre-restore`; liên hệ hỗ trợ trước khi xoá.

**Muốn chuyển máy**
1. Sao lưu kèm ảnh gốc (hoặc copy thư mục ảnh).
2. Cài app trên máy mới.
3. Khôi phục ZIP; nếu ảnh ở ổ khác, chọn đúng thư mục trong Cài đặt.
4. Cấu hình lại HTTPS/firewall/QR nếu IP/domain đổi.

## Ứng dụng

**Không mở / trắng trang**
- Kiểm tra Task Manager còn tiến trình cũ; End task rồi mở lại.
- Xem log; thử khởi động lại Windows.
- Không xoá `%APPDATA%\HungHUB` trước khi sao lưu.

**Cổng bị chiếm**
Đổi cổng trong Cài đặt → Mạng; thêm firewall rule Private cho cổng mới; in lại QR (URL đổi).

**Tray không thấy**
Mở app lại; kiểm tra khay hệ thống “Show hidden icons”; tắt “Thu nhỏ xuống System Tray” nếu không muốn.

## Gửi hỗ trợ

Gửi kèm:
- Phiên bản app (Cài đặt → Giới thiệu).
- Ảnh chụp lỗi.
- File log gần nhất trong `%APPDATA%\HungHUB\logs`.
- Thông tin mạng: IP LAN, domain (không gửi token/mật khẩu).
