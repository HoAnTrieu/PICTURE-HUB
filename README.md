# <img src="docs/brand/wordmark.svg" width="360" alt="Photohub">

**Tiếp nhận ảnh, thư viện ảnh và khách hàng cho cửa hàng chụp ảnh — chạy hoàn toàn trên máy Windows của tiệm.**

Khách quét QR, nhập số điện thoại, chọn ảnh và gửi. Nhân viên nhận thông báo tức thì, quản lý ảnh gốc, khách hàng và đồng bộ với Windows Explorer — không cloud, không phí hằng tháng.

[![Version](https://img.shields.io/badge/version-1.1.1-E5AD1C?style=flat-square)](CHANGELOG.md)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-0B0B0C?style=flat-square)](#yêu-cầu-hệ-thống)
[![Tests](https://img.shields.io/badge/tests-51%20passed-2F7D5C?style=flat-square)](tests)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square)](https://www.electronjs.org/)
[![License](https://img.shields.io/badge/license-All%20rights%20reserved-B23A2A?style=flat-square)](LICENSE)

> **Bản phát hành chính thức 1.1.1.** Installer chưa ký số; xem `docs/RC-CHECKLIST.md` cho các mục cần xác nhận thêm trên iPhone/router thật tại cửa hàng.
>
> Ảnh trong tài liệu dùng dữ liệu mẫu, không phải khách hàng thật.

![Dashboard](docs/screenshots/dashboard-light.webp)

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/library.webp" alt="Thư viện ảnh"></td>
    <td width="50%"><img src="docs/screenshots/customer-pick.webp" alt="Khách chọn ảnh trên điện thoại"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/qr-poster.webp" alt="Bảng QR"></td>
    <td><img src="docs/screenshots/wizard-light.webp" alt="Trợ lý tên miền"></td>
  </tr>
</table>

## Tính năng chính

- **Customer Web tối ưu điện thoại**: nhập SĐT, chào khách quen, chọn nhiều ảnh, xem trước, bỏ ảnh nhầm, tiến trình, thử lại và mã lượt gửi.
- **Ảnh gốc, không nén**: JPG, PNG, WebP, AVIF, TIFF và **HEIC từ iPhone**; preview HEIC bằng decoder trên máy chủ.
- **Upload bền vững**: chia gói, resume theo offset, idempotent, ghi file tạm rồi rename, tự phục hồi sau mất mạng/mất điện.
- **Realtime**: popup ảnh mới kèm thumbnail, tên, SĐT, số ảnh, giờ; âm thanh tuỳ chỉnh; lịch sử thông báo.
- **Dashboard**: số ảnh, lượt gửi, khách, chờ xử lý, dung lượng, trạng thái mạng/HTTPS/sync; biểu đồ ngày/tuần/tháng/tuỳ chọn.
- **Thư viện**: virtualized cho thư viện lớn, thumbnail cache, tìm/lọc theo khách/ngày/định dạng, chọn nhiều, mở Explorer/app ngoài, xuất ảnh, thùng rác có phục hồi.
- **Mini CRM**: hồ sơ tự tạo, lịch sử, phân loại mới/quay lại/thân thiết, ghi chú, chỉnh sửa, hợp nhất trùng, xuất CSV.
- **Đồng bộ Explorer**: thêm/xoá/đổi tên/di chuyển file; ảnh chưa rõ chủ; file mất chỉ đánh dấu “thiếu”, không xoá hồ sơ/lịch sử.
- **Thư mục ảnh**: `ngày/khách/HHxxxx` — bỏ tiền tố giờ phút giây; ảnh trong cùng lượt gửi luôn nằm chung một thư mục dù về lệch giây.
- **Settings & thương hiệu**: live preview, "Khôi phục mặc định", đổi tên không ảnh hưởng DB/ảnh/URL/chứng chỉ; một nguồn cấu hình duy nhất.
- **QR & bảng in**: QR Wi-Fi + QR HTTPS; tùy chỉnh tiêu đề, mô tả, eyebrow, tên studio, 3 điểm nổi bật, ghi chú, nhãn địa chỉ, logo, màu nhấn; xuất PNG 2480×3508 và PDF A4 (không còn nút In).
- **Thương hiệu mặc định Photohub**: tên có thể đổi, hậu tố HUB/hub màu vàng; icon PH đen trên nền vàng.
- **HTTPS**: **Trợ lý tên miền DuckDNS** (tự cập nhật A, kiểm tra DNS, Let's Encrypt staging → thật), tự gia hạn, cảnh báo hạn; DNS thủ công cho người rành kỹ thuật; self-signed có cảnh báo rõ cho dev.
- **Vận hành**: sao lưu/khôi phục streaming, System Tray, khởi động cùng Windows, first-run wizard, nhật ký/chẩn đoán, cảnh báo dung lượng thấp.

## Local-only

- Customer Web chỉ lắng nghe trên **một giao diện LAN/Wi-Fi nội bộ** (không bind `0.0.0.0`), chỉ nhận client trong dải mạng nội bộ; admin API chỉ loopback.
- Không UPnP/NAT-PMP, không port forwarding, không tunnel/relay, không tra IP công cộng, không telemetry.
- Kết nối ra ngoài chỉ tới **DuckDNS** (cập nhật tên/TXT) và **Let's Encrypt** (cấp/gia hạn chứng chỉ), cộng DNS công cộng để kiểm tra lan truyền.
- Firewall chỉ mở profile **Private**; không mở Public.

## Cách hoạt động

```mermaid
flowchart LR
  P[Điện thoại khách] -->|HTTPS LAN| W[Customer Web]
  W -->|chunk upload| S[Fastify API<br/>trong Electron main]
  S --> D[(SQLite WAL)]
  S --> F[Thư mục ảnh<br/>ngày/khách/lượt]
  F <-->|chokidar + reconcile| Y[Đồng bộ Explorer]
  S -->|WebSocket/IPC| A[Admin Desktop]
  A -->|duyệt ảnh, CRM, backup| D
  A -->|ACME DNS-01| L[Let's Encrypt]
```

## Yêu cầu hệ thống

- Windows 10 1809+ hoặc Windows 11, 64-bit.
- 4 GB RAM trở lên; khuyến nghị 8 GB nếu thư viện rất lớn.
- Ổ đĩa còn trống cho ảnh; ứng dụng cảnh báo khi dung lượng thấp.
- Cùng một mạng Wi-Fi/LAN với điện thoại khách.
- Không cần cài Node.js, Python hay runtime phụ để dùng bản cài.

## Cài đặt nhanh (người dùng cuối)

1. Tải `HungHUB-Setup-1.1.1.exe` từ `release/` hoặc GitHub Releases.
2. Chạy installer. Nếu SmartScreen cảnh báo (bản chưa ký số), chọn **More info → Run anyway**.
3. Mở ứng dụng và làm theo **thiết lập lần đầu**: chọn thư mục ảnh → đặt tên thương hiệu → kiểm tra HTTPS/Wi-Fi.
4. Cho phép ứng dụng trên **Private network** khi Windows Firewall hỏi.

Bản triển khai nhanh cho cửa hàng: `dist/HungHUB-v1.1.1-deploy.zip` (installer + script kiểm tra + hướng dẫn). Chạy `scripts\check-and-install.bat` bên trong ZIP.

## Phát triển

Yêu cầu: **Bun** và **Git**. Stack không cần Python/Visual Studio Build Tools vì dùng `node:sqlite` và sharp N-API prebuilt.

```bash
bun install
bunx install-electron      # nếu node_modules/electron/dist chưa có
bun run build              # main + admin + customer web
bun run start              # chạy app
bun run check              # typecheck + 51 tests
bun run dist               # installer NSIS trong release/
```

Script tiện dụng (double-click):

- `scripts\setup-dev.bat` — kiểm tra môi trường dev, cài dependency, build và test.
- `scripts\build-release.bat` — build installer + tạo ZIP triển khai + SHA-256.
- `scripts\check-and-install.bat` — kiểm tra máy cửa hàng, firewall Private, runtime, rồi chạy installer.

Cấu trúc:

```text
electron/main        DB, repo, settings, upload, sync, HTTPS, server, media, backup, IPC
electron/preload     contextBridge API an toàn cho Admin
electron/shared      types, phone, brand, paths
src                  Admin Desktop (React + Vite)
web                  Customer Web (React + Vite)
tests                bun test
scripts              build, icon, setup/install/release
docs                 requirements, architecture, deployment, user guide, screenshots
```

## HTTPS miễn phí, không mở Internet

Xem hướng dẫn đầy đủ: **[docs/HTTPS-SETUP.md](docs/HTTPS-SETUP.md)**.

Cách khuyến nghị: mở **Cài đặt → HTTPS/TLS → Mở Trợ lý tên miền**. Trợ lý hướng dẫn tạo tài khoản DuckDNS miễn phí, nhập tên miền phụ + token, chọn IP LAN, kiểm tra DNS, rồi tự cấp chứng chỉ Let's Encrypt (thử staging trước). **Không cần mở cổng, không port-forward, không chỉnh router.** Bản ghi A trỏ về `192.168.x.x` nên ngoài mạng nội bộ không truy cập được; token DuckDNS được mã hóa bằng Windows DPAPI.

- Self-signed chỉ dùng để thử; iPhone/Safari sẽ cảnh báo.
- Nếu DNS công cộng trả về IP LAN nhưng máy không phân giải được, router có thể bật DNS rebinding protection — xem mục xử lý sự cố.
- Nên đặt DHCP reservation để IP LAN không đổi; nếu IP đổi, app tự cập nhật DuckDNS.

## Dữ liệu, sao lưu, khôi phục

| Loại | Mặc định |
|---|---|
| Database, settings, log, chứng chỉ | `%APPDATA%\HungHUB` |
| Ảnh gốc | `Pictures\PhotoHub` hoặc thư mục bạn chọn |
| Backup | `%APPDATA%\HungHUB\backups` hoặc thư mục bạn chọn |

- **Sao lưu**: Settings → Sao lưu & khôi phục → chọn thư mục, tuỳ chọn kèm ảnh gốc → **Sao lưu ngay**.
- **Khôi phục**: chọn bản `.zip` → ứng dụng kiểm tra, thay database an toàn và khởi động lại. Bản DB cũ được giữ làm `*.pre-restore`.
- **Nâng cấp**: chạy installer mới đè lên; dữ liệu trong `%APPDATA%` và thư mục ảnh được giữ nguyên.
- **Gỡ cài đặt**: không xoá dữ liệu người dùng.

## Tùy chỉnh thương hiệu

Vào **Cài đặt → Thương hiệu**. Phần tên có thể đổi; hậu tố **HUB/hub** màu vàng giữ nhận diện. Có live preview desktop/điện thoại/bảng QR, giới hạn ký tự, chống XSS và nút khôi phục mặc định. Tên thương hiệu chỉ là dữ liệu hiển thị — không dùng làm khoá, đường dẫn hay định danh kỹ thuật, nên đổi tên không ảnh hưởng database, ảnh, URL hay chứng chỉ.

## Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| iPhone báo chứng chỉ không tin cậy | Kiểm tra tên miền, bản ghi A, token, giờ hệ thống; mở Trợ lý tên miền để kiểm tra DNS và cấp lại. |
| Token DuckDNS bị từ chối | Token sai/thu hồi hoặc tên miền bị xóa; mở Trợ lý tên miền nhập lại token. |
| Gửi file .ico/.pdf bị chặn | App chỉ nhận JPG, PNG, HEIC/HEIF, WebP, GIF, BMP, TIFF, AVIF; bỏ file lỗi và gửi ảnh khác. |
| Điện thoại không mở được trang | Cùng Wi-Fi? Firewall Private? IP LAN đổi? Mở Cài đặt → Mạng để xem địa chỉ mới. |
| Cổng 8443 bị chiếm | Đổi cổng trong Cài đặt → Mạng rồi in lại QR. |
| Không thấy ảnh mới | Kiểm tra popup/thông báo, bấm Làm mới, kiểm tra thư mục ảnh và đồng bộ. |
| HEIC không preview | File > 48 MB hoặc HEIC lỗi; ảnh vẫn có thể gửi và lưu gốc. |
| Mất điện khi gửi | Mở lại app; khách bấm **Thử lại** để gửi tiếp đúng vị trí. |

Chi tiết: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## Tài liệu

- [Yêu cầu sản phẩm](docs/REQUIREMENTS.md)
- [Kiến trúc & quyết định kỹ thuật](docs/ARCHITECTURE.md)
- [Triển khai, HTTPS, firewall](docs/DEPLOYMENT.md)
- [Thiết lập HTTPS/ACME](docs/HTTPS-SETUP.md)
- [Hướng dẫn nhân viên cửa hàng](docs/USER-GUIDE.md)
- [Checklist RC — phần kiểm tra thủ công](docs/RC-CHECKLIST.md)
- [Giấy phép bên thứ ba](docs/THIRD-PARTY-NOTICES.md)
- [Bảo mật](docs/SECURITY.md)
- [Lịch sử thay đổi](CHANGELOG.md)
- [Ghi chú phát triển](docs/DEVELOPMENT-NOTES.md)

## Hạn chế của bản RC

- Chưa kiểm chứng trên Windows Sandbox/VM sạch (máy build không có VM cấu hình); đã thử cài/nâng cấp/gỡ trên máy Windows hiện tại + userData cô lập.
- Chưa có iPhone/router/Wi-Fi thật để xác nhận Safari, HEIC thật, DNS rebinding, QR Wi-Fi và gia hạn chứng chỉ; xem `docs/RC-CHECKLIST.md`.
- Bản cài chưa ký số; SmartScreen có thể cảnh báo.
- Một số advisory còn lại thuộc dev/build (`electron-builder`/`node-tar`), không có trong app.asar.
- LGPL notices cho libvips/libheif nằm trong `docs/THIRD-PARTY-NOTICES.md`.

## Giấy phép

**All rights reserved.** Xem [LICENSE](LICENSE). Repo được khởi tạo với một file MIT mặc định; chủ sở hữu đã chọn mô hình proprietary cho bản bàn giao này. Nếu muốn phát hành theo MIT, hãy quyết định lại và cập nhật `LICENSE` trước khi chia sẻ công khai.

---

<sub>Photohub 1.1.1 · Local-first · Windows 10/11 · Made for photo studios in Việt Nam.</sub>
