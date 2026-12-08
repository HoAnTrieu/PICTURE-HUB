# Hướng dẫn sử dụng Photohub

Dành cho nhân viên cửa hàng. Ảnh trong tài liệu là dữ liệu mẫu.

## 1. Mở tiệm mỗi ngày

1. Mở **Photohub** trên máy tính tiệm.
2. Kiểm tra Dashboard: **Đang nhận ảnh**, Customer Web **Đang chạy**, HTTPS **Hợp lệ** (nếu đã cấu hình).
3. Kiểm tra dung lượng ổ ảnh; nếu “Sắp đầy”, dọn thùng rác hoặc đổi ổ.
4. Điện thoại khách kết nối Wi-Fi; bảng QR đã in sẵn.

## 2. Khách gửi ảnh

Khách quét QR Wi-Fi → quét QR trang gửi ảnh → nhập SĐT → (khách mới nhập tên) → chọn ảnh → Gửi.

- Khách cũ được chào tên, không phải nhập lại hồ sơ.
- Ảnh được giữ nguyên chất lượng, kể cả HEIC iPhone.
- Khách có thể bỏ ảnh chọn nhầm trước khi gửi.
- File không phải ảnh (ICO, SVG, PDF, tài liệu, video, file 0 byte, quá lớn) bị chặn ngay; app hiện tên file + lý do. File hợp lệ trong cùng lượt vẫn gửi bình thường.
- Mất mạng: khách bấm **Thử lại**; ảnh đã gửi không bị gửi trùng.

## 3. Thông báo ảnh mới

Khi khách gửi xong, góc phải desktop hiện thẻ ảnh mới (tối đa 3 thẻ xếp chồng):

- Thumbnail, tên, SĐT, số ảnh, giờ, mã lượt gửi.
- Bấm **Xem ngay** để mở lượt gửi; thông báo tự đánh dấu đã đọc và badge giảm ngay.
- Nút **X** đóng thẻ và đánh dấu đã đọc. Rê chuột vào thẻ để tạm dừng tự ẩn.
- Chuông thông báo có **Đã đọc tất cả**, **Xóa đã đọc**, **Xóa tất cả**; xóa thông báo không xóa lượt gửi hay ảnh.
- Âm thanh đổi trong Cài đặt → Thông báo & âm thanh.

## 4. Xử lý lượt gửi

Vào **Lượt gửi ảnh**:

1. Lọc **Mới / Đang xử lý / Hoàn thành**, tìm theo tên/SĐT/mã.
2. Bấm một dòng để mở chi tiết.
3. Đổi trạng thái, ghi chú nội bộ, mở thư mục.
4. Ảnh nhập từ Explorer chưa rõ chủ → bấm **Gán khách hàng**.

## 5. Thư viện ảnh

- Tìm theo tên file, khách, SĐT, mã lượt; lọc khách/định dạng/ngày; sắp xếp.
- Bấm ảnh để xem lớn; dùng mũi tên trái/phải.
- Chọn nhiều ảnh (Shift để chọn dải) → Xuất, Sao chép đường dẫn, hoặc chuyển **Thùng rác**.
- Thùng rác cho phục hồi; “Dọn thùng rác” xoá vĩnh viễn file.
- Nút mở Explorer/app ngoài dùng file gốc.

## 6. Khách hàng (Mini CRM)

- Hồ sơ tự tạo từ SĐT; xem lịch sử, tổng ảnh, lần đầu/gần nhất.
- Sửa tên/email/ghi chú; gắn nhãn **Thân thiết**.
- Hợp nhất hồ sơ trùng: chọn hồ sơ đích, lịch sử được chuyển sang.
- **Xuất CSV** để lưu hoặc gửi cho kế toán.

## 7. QR & bảng in

1. Nhập SSID/mật khẩu Wi-Fi.
2. Tùy chỉnh tiêu đề, mô tả, dòng giới thiệu, tên studio, 3 điểm nổi bật, ghi chú chân bảng, nhãn địa chỉ, logo và màu nhấn.
3. Nhấn **Lưu** → xem trước bảng A4.
4. Xuất **PNG** hoặc **PDF** (không còn nút In; in trực tiếp từ file PNG/PDF).
5. Khi đổi tên thương hiệu, bảng QR cập nhật theo; URL không đổi.

## 8. Thùng rác & dung lượng

- Ảnh xoá nằm trong **Thư viện → Thùng rác**, phục hồi được.
- Dọn thùng rác để giải phóng ổ.
- Dashboard cảnh báo khi ổ sắp đầy; đổi thư mục trong Cài đặt → Lưu trữ ảnh.

## 9. Cài đặt quan trọng

- **Thương hiệu**: đổi tên, xem trước desktop/điện thoại/bảng QR, khôi phục mặc định.
- **Mạng & Customer Web**: xem IP/URL, tạm dừng nhận ảnh, giới hạn dải mạng.
- **HTTPS/TLS**: cấu hình Let's Encrypt (xem DEPLOYMENT/HTTPS-SETUP).
- **Sao lưu & khôi phục**: chọn thư mục, sao lưu ngay, khôi phục khi cần.
- **Khởi động & Tray**: tự chạy cùng Windows, thu nhỏ xuống khay.
- **Nhật ký & chẩn đoán**: xem lỗi, sao chép thông tin khi cần hỗ trợ.

## 10. Khi có sự cố

- Không thấy ảnh: kiểm tra Wi-Fi khách, thông báo, bấm Làm mới, kiểm tra thư mục ảnh.
- Điện thoại không mở trang: kiểm tra firewall Private, IP LAN, cùng Wi-Fi.
- Ứng dụng báo HTTPS lỗi: xem Cài đặt → HTTPS, kiểm tra domain/token.
- Không tự xoá database/thư mục ảnh để “sửa lỗi”; gọi hỗ trợ và gửi file log.

## 11. Trợ lý tên miền (HTTPS miễn phí)

1. **Cài đặt → HTTPS/TLS → Mở Trợ lý tên miền** (hoặc Start Menu → *Photohub - Trợ lý tên miền*).
2. Làm theo 8 bước: mở DuckDNS → đăng nhập → tạo tên miền phụ → nhập token → chọn IP LAN → kiểm tra DNS → cấp chứng chỉ → nhận QR.
3. Token DuckDNS lưu mã hóa trên máy; không gửi cho ai. Không cần mở cổng/router.
4. App tự cập nhật bản ghi A khi IP đổi và tự gia hạn khi còn ≤ 21 ngày.
5. Nếu DNS báo lỗi rebinding: xem `docs/TROUBLESHOOTING.md` hoặc nhờ người quản lý router.
