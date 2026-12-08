# Triển khai Photohub

## 1. Gói cần có

- `HungHUB-Setup-1.1.1-rc.4.exe`
- `scripts\check-and-install.bat` (trong ZIP triển khai)
- `README-TRIEN-KHAI.md`
- `docs\HTTPS-SETUP.md`
- `config.example.json` (chỉ tham khảo, không chứa bí mật)

ZIP triển khai: `dist/HungHUB-v1.1.1-rc.4-deploy.zip`.

## 2. Máy cửa hàng

- Windows 10 1809+ / Windows 11, 64-bit.
- Tài khoản Windows dùng hằng ngày (cài per-user, không cần Administrator để chạy app).
- Dung lượng trống: tối thiểu 2 GB cho app + chỗ cho ảnh; nên chọn ổ riêng còn nhiều chỗ.
- Máy tính nối Wi-Fi/LAN của tiệm; điện thoại khách cùng mạng.
- Không cần cài Node.js/Python/DB server.

### Cài đặt

**Cài nhanh (khuyến nghị):** Giải nén ZIP triển khai → nháy đúp `scripts\check-and-install.bat` (hoặc Run as administrator). Script kiểm tra Windows/dung lượng/cổng/quyền ghi, cài VC++ runtime từ `runtime\vc_redist.x64.exe` nếu thiếu, thêm firewall rule **Private** rồi mở installer. Chạy lại lần 2 để kiểm tra idempotent.

1. Giải nén ZIP triển khai.
2. Nháy đúp `scripts\check-and-install.bat`. Script kiểm tra Windows, dung lượng, cổng, quyền ghi, runtime, thêm rule firewall **Private** rồi chạy installer.
3. Trong installer: chọn thư mục cài (mặc định per-user), bấm Install.
4. Mở app → first-run wizard:
   - Chọn thư mục ảnh (ví dụ `D:\AnhCuaTiem`).
   - Đặt tên thương hiệu (mặc định **Photohub**; hậu tố HUB/hub màu vàng).
   - Kiểm tra Customer Web/HTTPS/Wi-Fi.
5. Windows Firewall: nếu có hộp thoại, chọn **Allow on Private networks** (không chọn Public).

### Kiểm tra nhanh

- Dashboard báo **Đang nhận ảnh**, Customer Web **Đang chạy**.
- Trong Cài đặt → Mạng thấy `https://<IP-LAN>:8443`.
- Điện thoại cùng Wi-Fi mở được trang, nhập SĐT và gửi thử 1 ảnh.
- Desktop hiện popup + thông báo; ảnh nằm trong thư mục ngày/khách/lượt.
- Thử **Tạm dừng nhận ảnh** → trang khách báo tạm dừng; bật lại.

## 3. Firewall & cổng

- Mặc định HTTPS **8443/TCP**. Nếu đổi cổng, thêm rule tương ứng.
- Chỉ mở profile **Private**; không mở Public.
- Rule mẫu (PowerShell Administrator):

```powershell
New-NetFirewallRule -DisplayName "Photohub Customer Web" `
  -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8443 -Profile Private
```

- Không port-forward ra Internet. Nếu router có DNS rebinding protection, tắt cho tên miền của tiệm hoặc thêm DNS nội bộ.
- Nên đặt **DHCP reservation** cho máy tính để IP LAN ổn định.

## 4. HTTPS thật (Let's Encrypt + DuckDNS)

Xem chi tiết [HTTPS-SETUP.md](HTTPS-SETUP.md). Cách nhanh: **Cài đặt → HTTPS/TLS → Mở Trợ lý tên miền**.

1. Tạo tài khoản/tên miền phụ miễn phí tại DuckDNS (`tiemcuaban.duckdns.org`), lấy token.
2. Mở trợ lý, nhập tên miền phụ + token, chọn IP LAN, kiểm tra DNS.
3. Trợ lý cập nhật bản ghi A → ghi TXT → Let's Encrypt staging → production → bật HTTPS.
4. Kiểm tra trạng thái **Hợp lệ**, mở bằng iPhone.
5. Bật **Tự gia hạn**; app tự cập nhật A khi IP đổi và gia hạn khi còn ≤ 21 ngày.

Token lưu mã hóa DPAPI, không nằm trong log/settings công khai. Không cần mở cổng hay chỉnh router.

Nếu không dùng trợ lý: chọn **Thêm bản ghi thủ công**, thêm TXT theo hướng dẫn trong app rồi bấm Xác minh; cần lặp lại khi gia hạn.

### Checklist iPhone thật

- [ ] Safari mở `https://domain:8443` **không** hiện cảnh báo chứng chỉ.
- [ ] Không cần cài profile/chứng chỉ trên iPhone.
- [ ] QR Wi-Fi kết nối đúng mạng.
- [ ] Chọn ảnh HEIC, xem preview, gửi thành công.
- [ ] Ảnh gốc `.heic` nằm trong thư mục lưu, thumbnail trong admin hiển thị.
- [ ] Thử tắt Wi-Fi → báo lỗi rõ; bật lại → gửi tiếp/ thử lại được.
- [ ] Khách khác không xem được dữ liệu của khách trước.

## 5. Nâng cấp

1. Sao lưu trước: Cài đặt → Sao lưu ngay.
2. Chạy installer phiên bản mới, cài đè.
3. Mở app; migration DB tự chạy (`PRAGMA user_version`).
4. Kiểm tra ảnh/khách/lượt gửi cũ còn nguyên; app báo phiên bản mới trong Giới thiệu.

Dữ liệu nằm ở `%APPDATA%\HungHUB` và thư mục ảnh đã chọn — không nằm trong thư mục cài.

## 6. Sao lưu / khôi phục

- Backup mặc định: `%APPDATA%\HungHUB\backups`.
- Có thể chọn thư mục khác, bật kèm ảnh gốc, giữ N bản.
- Khôi phục: Cài đặt → Sao lưu & khôi phục → chọn ZIP → Khôi phục. App kiểm tra ZIP, thay DB qua file tạm, giữ `*.pre-restore`, rồi khởi động lại.
- Không sao lưu token/chứng chỉ ra ngoài máy nếu không cần.

## 7. Gỡ cài đặt

- Settings Windows → Apps → Photohub → Uninstall, hoặc `Uninstall HungHUB.exe`.
- Không tự xoá `%APPDATA%\HungHUB` hay thư mục ảnh. Muốn xoá dữ liệu, làm thủ công sau khi đã sao lưu.

## 8. Sự cố thường gặp

| Lỗi | Xử lý |
|---|---|
| Cổng 8443 bị chiếm | Đổi cổng trong Cài đặt → Mạng; thêm firewall rule mới; in lại QR. |
| Không truy cập từ điện thoại | Cùng Wi-Fi; firewall Private; IP LAN đổi; router cô lập client (AP isolation). |
| HTTPS báo không hợp lệ | Domain A record sai, token thiếu quyền, DNS chưa propagate, DNS rebinding. |
| Ứng dụng không mở | Kiểm tra Task Manager còn tiến trình cũ; xem `%APPDATA%\HungHUB\logs`; khởi động lại Windows. |
| Ổ ảnh bị ngắt | App chuyển storage fallback và báo; cắm lại ổ rồi chọn lại thư mục trong Cài đặt. |

Chi tiết: [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## 9. Môi trường sạch chưa kiểm chứng

Bản RC 1.1.1-rc.4 đã được cài/nâng cấp/gỡ trên máy Windows hiện tại và chạy bản packaged. Chưa có VM Windows sạch hoặc iPhone thật trong môi trường build; checklist trên là các bước cần xác nhận tại cửa hàng.
