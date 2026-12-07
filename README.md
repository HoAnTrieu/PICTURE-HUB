# Hùng HUB

Phần mềm tiếp nhận ảnh, quản lý thư viện và khách hàng cho cửa hàng chụp ảnh, chạy hoàn toàn trên máy Windows của tiệm.

- **Admin Desktop**: quản trị dashboard, lượt gửi, thư viện ảnh, khách hàng, QR, cài đặt.
- **Customer Web**: khách quét QR, nhập số điện thoại, chọn ảnh và gửi — không cần cài ứng dụng.
- Dữ liệu và ảnh nằm trên máy của tiệm. Không có cloud, không phí hằng tháng.

## 1. Cài đặt

1. Chạy `release/HungHUB-Setup-1.0.0.exe`.
2. Nếu Windows SmartScreen cảnh báo (bản chưa ký số), chọn **More info → Run anyway**.
3. Chọn thư mục cài đặt (mặc định cài theo từng người dùng, không cần quyền Administrator).
4. Mở ứng dụng, làm theo **thiết lập lần đầu**: chọn thư mục ảnh, đặt tên thương hiệu.

Yêu cầu: Windows 10/11 64-bit. Khi máy hỏi firewall, hãy cho phép ứng dụng trên **Private network** để điện thoại trong Wi-Fi truy cập được.

## 2. Thiết lập nhanh

1. **Cài đặt → Lưu trữ ảnh**: chọn ổ đĩa còn nhiều dung lượng (ví dụ `D:\AnhCuaTiem`). Ứng dụng tự tạo cấu trúc `ngày / tên-khách_sđt / giờ_mã-lượt / ảnh`.
2. **QR & bảng in**: nhập SSID/mật khẩu Wi-Fi, tiêu đề, hướng dẫn, logo; bấm **Lưu**, rồi **PNG/PDF** để in.
3. **Cài đặt → Mạng & Customer Web**: kiểm tra địa chỉ truy cập, ví dụ `https://192.168.1.5:8443`. Điện thoại phải kết nối cùng Wi-Fi.
4. Thử gửi ảnh từ điện thoại. Ảnh mới sẽ hiện popup + thông báo trên desktop.

## 3. Bật HTTPS thật cho iPhone (Let's Encrypt)

Customer Web bắt buộc HTTPS hợp lệ để Safari iPhone không cảnh báo. Ứng dụng dùng **DNS-01 challenge**, không cần mở cổng 80 ra Internet.

### Bạn cần chuẩn bị

- Một **tên miền** (ví dụ `anh.tiemcuaban.vn`) quản lý DNS tại **Cloudflare** (hoặc thêm bản ghi thủ công).
- Bản ghi **A**: `anh.tiemcuaban.vn` → **IP LAN của máy tính** (ví dụ `192.168.1.5`).
- **Cloudflare API Token** với quyền:
  - `Zone → Zone → Read`
  - `Zone → DNS → Edit`
- Nên đặt **DHCP reservation** cho máy tính để IP LAN không đổi.

### Thực hiện trong ứng dụng

1. **Cài đặt → HTTPS / TLS**.
2. Chọn **Let's Encrypt**, nhập tên miền, email, chọn **Cloudflare**, dán API token.
3. Bấm **Lưu cấu hình**, sau đó **Cấp / gia hạn tự động**.
4. Chứng chỉ được lưu tại `%APPDATA%\HungHUB\certs`. Ứng dụng tự gia hạn khi còn ≤ 21 ngày và cảnh báo hạn dùng.

Nếu không dùng Cloudflare: chọn **Thêm bản ghi thủ công**, bấm cấp chứng chỉ, thêm bản ghi TXT mà ứng dụng hiển thị vào DNS, rồi bấm **Xác minh**. Cách này cần lặp lại khi gia hạn.

### Lưu ý mạng

- Router có thể bật **DNS rebinding protection** khiến tên miền trỏ về IP nội bộ bị chặn. Hãy tắt tính năng này cho tên miền của tiệm, hoặc dùng DNS nội bộ trỏ tên miền về máy chủ.
- Mở firewall cho cổng **8443** (hoặc cổng bạn đặt) trên mạng Private.
- Chỉ cho phép dải mạng nội bộ trong **Cài đặt → Mạng & Customer Web → Dải mạng được phép** (`192.168.1.0/24`…). Để trống = mọi dải mạng riêng.
- **Chứng chỉ tự ký** chỉ dùng để thử nghiệm; iPhone sẽ cảnh báo. UI luôn hiển thị cảnh báo khi chưa có HTTPS hợp lệ.

## 4. Dữ liệu, sao lưu, khôi phục

| Loại | Đường dẫn |
|---|---|
| Database, cấu hình, log, chứng chỉ | `%APPDATA%\HungHUB` |
| Ảnh gốc | Thư mục chọn trong Cài đặt (mặc định `Pictures\PhotoHub`) |
| Bản sao lưu | `%APPDATA%\HungHUB\backups` hoặc thư mục bạn chọn |

- **Sao lưu**: Cài đặt → Sao lưu & khôi phục → chọn thư mục, bật/tắt kèm ảnh gốc, bấm **Sao lưu ngay**. File `.zip` chứa database + cấu hình (+ ảnh nếu chọn).
- **Khôi phục**: chọn bản sao lưu → **Khôi phục**. Ứng dụng kiểm tra file, thay database rồi tự khởi động lại. Nên sao lưu bản hiện tại trước.
- **Nâng cấp**: chạy installer mới, cài đè. Dữ liệu trong `%APPDATA%` và thư mục ảnh được giữ nguyên.
- **Gỡ cài đặt**: không tự xoá dữ liệu người dùng.

## 5. Đồng bộ với Windows Explorer

Thêm/xoá/đổi tên/di chuyển ảnh trực tiếp trong thư mục lưu trữ đều được phát hiện:

- Ảnh thêm vào được đưa vào thư viện; nếu không rõ chủ, mở **Lượt gửi ảnh → chi tiết → Gán khách hàng**.
- Ảnh bị xoá chỉ bị đánh dấu **thiếu file**; hồ sơ và lịch sử không bị xoá.
- Đổi tên/di chuyển được nhận diện bằng nội dung (SHA-256) và kích thước.
- Ảnh trùng nội dung vẫn được giữ, chỉ gắn nhãn “Trùng”.

## 6. Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| iPhone báo chứng chỉ không tin cậy | Chưa cấu hình Let's Encrypt thành công. Kiểm tra tên miền, bản ghi A, token, giờ hệ thống; xem trạng thái trong Cài đặt → HTTPS. |
| Điện thoại không mở được trang | Cùng Wi-Fi chưa? Firewall Private? IP LAN đổi? Xem địa chỉ mới trong Cài đặt → Mạng. |
| Cổng 8443 bị chiếm | Đổi cổng trong Cài đặt → Mạng; in lại QR. |
| Không thấy ảnh mới | Kiểm tra popup/tắt thông báo; bấm Làm mới; kiểm tra thư mục lưu và đồng bộ. |
| HEIC không xem trước được | Ứng dụng decode HEIC phía server; kiểm tra file còn nguyên, thử ảnh nhỏ hơn 48 MB. |
| Mất điện khi đang gửi | Mở lại ứng dụng; file đã nhận được giữ, khách bấm **Thử lại** để gửi tiếp từ đúng vị trí. |
| Quên mật khẩu Wi-Fi trên QR | Sửa trong QR & bảng in rồi in lại. |
| Ứng dụng không mở | Kiểm tra Task Manager còn tiến trình cũ; khởi động lại máy; xem `%APPDATA%\HungHUB\logs`. |

## 7. Bảo mật

- Customer Web chỉ phục vụ trong dải mạng nội bộ; Admin API chỉ nhận từ `localhost`.
- Khách chỉ có quyền gửi ảnh; không xem được thư viện hay dữ liệu người khác.
- File upload được kiểm tra magic bytes; tên file được làm sạch; không ghi đè; chống path traversal.
- Brand được validate, React escape, poster escape HTML; chống XSS.
- Không mở dịch vụ ra Internet trừ khi bạn chủ động cấu hình.

## 8. Phát triển & đóng gói

```bash
bun install
bunx install-electron      # nếu thư mục node_modules/electron/dist chưa có
bun run build              # main + admin + web
bun run start              # chạy dev
bun test                   # unit/integration tests
bun run dist               # tạo installer trong release/
```

Cấu trúc chính:

```
electron/main     db, repo, settings, uploads, sync, https, server, media, backup, ipc
electron/preload  cầu nối API an toàn cho Admin
electron/shared   types, phone, brand, paths
src               Admin Desktop (React + Vite)
web               Customer Web (React + Vite)
tests             bun test
scripts           build, icon, audit
```

## 9. Giới hạn đã biết

- Bản cài chưa ký số nên SmartScreen có thể cảnh báo lần đầu.
- ACME cần tên miền + DNS token; không thể cấp chứng chỉ cho địa chỉ IP nội bộ.
- iPhone/Safari yêu cầu chứng chỉ hợp lệ; self-signed chỉ để thử.
- Không có ứng dụng Android/iOS riêng — khách dùng trình duyệt.
- Chưa hỗ trợ tự động mở cổng firewall/router (cần làm thủ công một lần).
