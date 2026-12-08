# Hùng HUB — Tiến độ & Kiến trúc

> Resume: đọc file này trước. Nguồn sự thật nghiệp vụ: `docs/REQUIREMENTS.md`.
> Cập nhật lần cuối: 2026-12-08

## Trạng thái mốc

- [x] M0 — Kiến trúc
- [x] M1 — Kiểm chứng rủi ro (HTTPS self-signed, upload/HEIC, realtime, installer)
- [x] M2 — Nền tảng (DB, storage, upload, Customer Web, brand, mạng)
- [x] M3 — Admin Desktop (dashboard, realtime, lượt gửi, thư viện, CRM, sync)
- [x] M4 — Hoàn thiện (Settings, QR/PNG/PDF, tray, backup, wizard, logs)
- [x] M5 — Kiểm thử & bàn giao

## Đã kiểm chứng thực tế

- Customer Web → upload nhiều JPG → popup realtime + thông báo + thư viện: OK.
- Upload HEIC 718 KB: lưu nguyên file `.heic`, thumbnail WebP 54 KB, preview trước khi gửi bằng decode server: OK.
- Brand đổi → title/sidebar/QR đổi ngay; URL, storage root, relPath ảnh không đổi: OK.
- Brand XSS (`<img onerror>`) bị từ chối; tên dài tự thu nhỏ/ellipsis, không vỡ layout.
- Admin API: localhost 200, truy cập qua IP LAN 403: OK.
- Thùng rác → phục hồi file: OK. Backup ZIP + đọc lại manifest/database: OK. QR PNG 2480×3508 + PDF A4: OK.
- 50.000 ảnh DB: phân trang 286–334 ms, tìm kiếm 142–149 ms, tổng hợp 32–41 ms.
- Tests: 32 pass / 0 fail (phone, brand, path traversal, CIDR, magic bytes, DB, merge, upload resume/idempotent, crash recovery, sync rename/missing, streaming backup restore, perf).
- Installer: cài silent, chạy app packaged, cài đè (upgrade) giữ nguyên dữ liệu, gỡ cài đặt: OK.
- Packaged app: admin + Customer Web + sharp thumbnail + SQLite + fonts + HTTPS server: OK.

## Quyết định kỹ thuật đã chốt

| Hạng mục | Quyết định | Lý do |
|---|---|---|
| Runtime | Electron 45 (Node 24) | `node:sqlite`, không build native |
| UI | React 19 + TypeScript + Vite 6 | Kiểm soát thiết kế |
| Server | Fastify 5 trong main, HTTPS | Nhẹ, static/rate-limit |
| DB | `node:sqlite` (DatabaseSync), WAL | Không dependency native |
| Ảnh | `sharp` (N-API) + `heic-convert` (libheif WASM) | Decode HEIC ổn định |
| Preview HEIC | POST `/api/preview/heic` | Không eval/WASM phía khách, CSP chặt |
| Upload | Chunk tuần tự, resume offset, idempotent, `.part` → rename | Chịu mất mạng/mất điện |
| HTTPS | Let's Encrypt DNS-01 (Cloudflare/manual) + self-signed | Không mở port 80 |
| Đóng gói | electron-builder 26 NSIS, icon .ico, `npmRebuild:false` | Tránh icon-tool treo và rebuild native |
| Test | `bun test` + Playwright audits | Chạy được trong môi trường hiện tại |

## Cấu trúc

```
electron/main        db, repo, settings, uploads, sync, https, server, media, backup, ipc
electron/preload     contextBridge API (window.hh)
electron/shared      types, phone, brand, paths
src                  Admin Desktop (React)
web                  Customer Web (React)
tests                bun test
scripts              build-main, make-icons, make-ico
release/HungHUB-Setup-1.0.0.exe
```

## Sửa lỗi & chống rò rỉ bộ nhớ (2026-12-08)

- Customer Web: giải phóng `File` + toàn bộ blob URL ngay khi thành công/rời màn hình; chống race khi preview về sau khi ảnh đã bị xoá; preview JPG/PNG được thu nhỏ bằng canvas (không giữ bitmap gốc).
- Admin: đóng drawer xoá chi tiết/ảnh; chống response cũ ghi đè (Submissions/Customers/Library/Dashboard); dọn timer toast/note/poll/debounce.
- Server: giới hạn hàng đợi thumbnail + timeout job, serialize decode HEIC, bỏ decode HEIC chỉ để lấy kích thước; giới hạn 2 preview HEIC đồng thời, cắt JSON body 2 MB, heartbeat + trần 100 WebSocket, dọn session token định kỳ.
- Backup/restore: bỏ `adm-zip` (nạp cả file vào RAM), thay bằng `yauzl` streaming, chống zip-slip, giới hạn 100k entry/50 GB giải nén; thay database qua file tạm + bản `pre-restore` để lỗi giữa chừng không mất dữ liệu.
- Settings: cập nhật nền (lastRunAt/chứng chỉ) không còn reset form đang sửa; chứng chỉ tự ký được tạo lại khi đổi domain/chế độ; khôi phục onboarding đúng khi mở HTTPS.
- Viewer admin dùng preview 1900px thay vì ảnh gốc; thumbnail/ảnh cũ, notification/activity/sync log được dọn định kỳ.
- Đo lại: mở/đóng viewer 20 lần → heap main +0,5 MB; thêm/xoá 8 ảnh 3 vòng → blob URL sống = 0; upload 4 ảnh (gồm file 5 MB, chunk 4 MB) thành công → blob URL = 0.

## Lưu ý/rủi ro còn lại

1. ACME thật chưa chạy vì chưa có domain + Cloudflare token; code cấp/gia hạn và UI đã hoàn chỉnh.
2. Self-signed chỉ để dev — iPhone sẽ cảnh báo; UI cảnh báo rõ.
3. Router DNS rebinding + IP LAN đổi: có hướng dẫn + DHCP reservation; app phát hiện IP đổi và cảnh báo.
4. Installer chưa ký số → SmartScreen cảnh báo lần đầu.
5. Firewall Windows cần cho phép Private network (README).
6. Chưa audit screen reader toàn diện.

## FINALIZE — Kiểm kê yêu cầu (đối chiếu code + chạy thử)

| Mục REQUIREMENTS | Trạng thái | Ghi chú |
|---|---|---|
| 3 Nhận diện thương hiệu | Đạt | Wordmark Playfair + HUB vàng, Light/Dark, font Việt |
| 3.1 Brand Customization | Đạt | 1 nguồn settings; live preview; restore; XSS/length/empty; không dùng làm path/URL/key |
| 4 Trải nghiệm khách | Đạt | Phone/SĐT, chào khách cũ, HEIC, preview, bỏ ảnh, progress, retry, mã lượt gửi |
| 5.1 Dashboard | Đạt | KPI, chart ngày/tuần/tháng/custom, recent, dung lượng, mạng/HTTPS/sync |
| 5.2 Thông báo realtime | Đạt | Popup thumbnail/tên/SĐT/số ảnh/giờ, âm thanh, lịch sử, auto-dismiss |
| 5.3 Lượt gửi | Đạt | Lọc trạng thái/ngày/tìm, ghi chú, gán khách, mở thư mục |
| 5.4 Thư viện | Đạt | Virtualized, thumb cache, tìm/lọc khách/ngày/định dạng, multi-select, trash |
| 5.5 Mini CRM | Đạt | Auto profile, tier, lịch sử, edit, merge, CSV |
| 6 Lưu trữ ảnh | Đạt | Chọn ổ, cấu trúc ngày/khách/lượt, unique tên, SHA-256, low-space |
| 7 SQLite | Đạt | WAL, migration, backup/restore streaming, integrity check |
| 8 Đồng bộ Explorer | Đạt | Add/delete/rename/move, startup/manual/watch, missing không xóa hồ sơ, gán chủ |
| 9 Mạng & QR | Đạt | IP/URL/hotspot, pause, QR Wi-Fi/access, logo/title, PNG/PDF |
| 10 HTTPS & bảo mật | Đạt một phần | Self-signed chạy; ACME code/UI sẵn sàng nhưng chưa có domain/token thật; LAN/admin guard đã test |
| 11 Settings | Đạt | Brand, storage, web, mạng, HTTPS, upload, notification, sync, backup, retention, startup, logs |
| 12 Ổn định/hiệu năng | Đạt | 50k DB test; memory leak fixes; upload resume/crash recovery unit tests |
| 13 Triển khai | Đạt | Installer, first-run, data tách, upgrade test; còn ký số (không bắt buộc) |

- Đã sửa: nút QR ở About không làm gì; thiếu trạng thái lỗi ở Dashboard/Lượt gửi/Thư viện/Khách/Thông báo/QR; thiếu ErrorBoundary; im lặng khi mất mạng/cổng bị chiếm.
- Còn phụ thuộc môi trường: chưa có iPhone/domain thật để test ACME; chưa có VM Windows sạch.

## Dữ liệu trên máy test

Đã dọn dữ liệu kiểm thử khỏi database/thư mục ảnh, giữ nguyên dữ liệu người dùng thật hiện có. Bản sao an toàn trước khi dọn nằm trong `test-data/backup-before-clean/` (đã gitignore).

## Phát hành v1.0.0 (2026-12-08)

- Commit phát hành: `ed52058` (merge remote `8aa4b9c`, không force push), tag `v1.0.0` đã đẩy lên `origin/main`.
- Installer: `release/HungHUB-Setup-1.0.0.exe` — SHA-256 `c65df0a6…fe5dc16`.
- Gói triển khai: `dist/HungHUB-v1.0.0-deploy.zip` — SHA-256 `ec1df972…ae6f8e`; đã giải nén và chạy `check-and-install.ps1 -CheckOnly` thành công.
- Bản packaged đã chạy lại sau build cuối: tiêu đề đúng, server HTTPS 200, first-run = true, storage override hoạt động.
- Chưa tạo GitHub Release tự động: máy không có `gh` CLI/token. Tạo Release thủ công từ tag `v1.0.0`, đính kèm installer + ZIP.

## Release v1.1.1 (2026-12-09)

- Bản phát hành chính thức thay thế chuỗi RC; không còn đánh dấu pre-release.
- Thư mục ảnh đổi từ `<ngày>/<khách>/<HHMMSS>_HHxxxx` sang `<ngày>/<khách>/HHxxxx`; ngày lấy theo lúc tạo lượt gửi nên mọi file trong lượt nằm chung một thư mục dù về lệch giây hoặc qua nửa đêm. Ảnh trùng tên trong cùng lượt được đánh số `-1`, `-2`.
- Sync Explorer nhận diện cả thư mục cũ `HHMMSS_HHxxxx` và mới `HHxxxx`; dữ liệu cũ giữ nguyên tên, không tự di chuyển file người dùng.
- Rà bug/leak: bỏ `stat` lặp khi sync; dọn file `.tmp` khi tạo thumbnail lỗi/timeout và prune file mồ côi sau 1 ngày; serialize bước đặt tên file cuối để hai ảnh trùng tên không ghi đè.
- 51 test pass/0 fail; typecheck sạch. Test thực tế 4 ảnh lệch giây + 2 ảnh trùng tên: tất cả vào đúng `2026-12-09/Folder Test_0999888777/HH0001`, không có tiền tố giờ phút giây.
- Đo 20 vòng điều hướng toàn bộ trang + mở/đóng chuông: heap renderer không tăng sau GC, heap main giảm; DOM nodes giảm. Không thấy dấu hiệu leak mới.
- Installer `1.1.1`: SHA-256 `98ff5c6d01283acdc533f99e16db1dcf5296feb0b162f6c2cf45fb3e63d49b9f`; ZIP deploy: `417f618e0f6e2b49c4eb9ad9cc0a6ab03dcc48c71f523b69d047ffcd33cba6d8`.
- Cài per-user bằng `/currentuser`: version 1.1.1, hash DB giữ nguyên; shortcut Photohub đúng, không còn shortcut Hùng HUB. Bản packaged đã chạy lại và kiểm tra upload/thư mục.
- Chưa kiểm chứng trên máy trống/iPhone/router/Wi-Fi/HEIC thật; installer chưa ký số. Theo dõi trong `docs/RC-CHECKLIST.md`.
- GitHub Release chính thức: `https://github.com/HoAnTrieu/PICTURE-HUB/releases/tag/v1.1.1`.

## RC v1.1.1-rc.4 (2026-12-09)

- Phạm vi: chỉ rà/vá, không thêm tính năng. Đã sửa blocker bảo mật `@fastify/static` (8.3.0 → 11.0.0, high path traversal) và blocker upload WebP EBUSY trên Windows (validate buffer trước rename), hiển thị lý do lỗi từng file.
- Build sạch từ `dist/release/dist-*` đã xóa; 47 test pass/0 fail; typecheck sạch. Installer `1.1.1-rc.4` cài per-user bằng `/currentuser`, giữ hash DB; first-run wizard OK với userData cô lập.
- Loại source map khỏi `dist-electron` và mọi `*.map` khỏi app.asar/installer; runtime VC++ đóng gói trong deploy ZIP.
- RC4: đổi mặc định **Photohub**, icon PH đen/nền vàng, migration tên “Hùng” cũ; bỏ nút In; mở rộng tùy chỉnh bảng QR (eyebrow/studio/3 điểm/ghi chú/nhãn); ẩn/prune submission 0 ảnh; sửa chân chữ wordmark.
- RC4: thêm nút X/Đóng + click ngoài/Escape cho popup chuông (portal toàn cửa sổ); cố định ring dung lượng 84×84 và ellipsis đường dẫn dài, không biến dạng khi resize.
- Kiểm thử thực tế trên máy hiện tại: khách mới/cũ, JPG/PNG/WebP, popup + mark-read + badge, ICO client + JPG giả server, file hợp lệ cùng lượt, brand đổi/restore + Customer Web, QR PNG 2482×3509 + PDF, trash/restore, pause 503, backup, sync add/remove, admin API LAN 403, traversal không lộ file, log không token.
- Local-only: app chỉ listen IP LAN; outbound DuckDNS/Let's Encrypt + DNS công cộng để kiểm tra theo yêu cầu. Không Cloudflare/UPnP/tunnel/telemetry.
- Chưa kiểm chứng trên máy trống: không có Windows Sandbox/VM cấu hình. Phương án yếu: cài/nâng cấp/gỡ trên máy hiện tại + userData/thư mục ảnh cô lập. Không có iPhone/router/Wi-Fi thật/HEIC thật; ghi trong `docs/RC-CHECKLIST.md`.
- Tồn tại: installer chưa ký số; firewall Private chưa tự thêm (cần Run as admin); một số advisory dev/build (`electron-builder`/`node-tar`) không nằm trong app.asar; LGPL libvips/libheif cần giữ notices.


## FOLLOWUP v1.1.0 (2026-12-08)

- Bước 1 local-only: đã bỏ Cloudflare (outbound còn DuckDNS/Let's Encrypt + DNS kiểm tra), server chỉ bind IP LAN (không 0.0.0.0), watcher đổi IP rebind + cập nhật DuckDNS, `openExternal` chỉ duckdns.org/letsencrypt.org, script không tự tải VC++/Bun/Git.
- Bước 2 thông báo: nguyên nhân gốc là popup không gọi markRead và không có API xóa. Đã sửa mở/đóng popup → đã đọc + badge ngay; tối đa 3 popup xếp chồng, hover tạm dừng; thêm xóa từng cái/đã đọc/tất cả. Test `notifications.test.ts`; kiểm thủ công: unread 1→0, readAt lưu DB, X đóng giảm badge.
- Bước 3 file: nguyên nhân gốc là client dùng `image/*` nên nhận ICO, server chỉ báo lỗi ở bước cuối. Đã có allowlist chung, chặn client theo đuôi/0 byte/quá lớn, server magic bytes + decode sharp, lỗi từng file + log. Test `files.test.ts`, upload ICO/giả JPG; UI lỗi mobile đã chụp.
- Bước 4 DuckDNS: trợ lý cửa sổ riêng (`--domain-wizard`, shortcut Start Menu), 8 bước, chọn IP LAN, kiểm tra DNS, token DPAPI, pairing IPC; ACME staging→production, tự cập nhật A/gia hạn/backoff. Chưa thể test cấp mới thật vì không có token DuckDNS. Máy admin hiện có chứng chỉ **staging cũ**; app mới nhận diện `(STAGING)`, không còn coi là hợp lệ, đã thay bằng self-signed và tắt staging. Cần nhập token trong trợ lý để lấy chứng chỉ thật.
- Bước 5: 45 test pass/0 fail; typecheck sạch; server chỉ listen IP LAN (kiểm bằng `Get-NetTCPConnection`); 17 screenshot mới; nâng cấp 1.0.0→1.1.0 giữ nguyên hash DB; installer cài silent, version 1.1.0, shortcut trợ lý có target/args.
- Bước 6: docs/README/CHANGELOG/config mẫu đã cập nhật; ZIP 1.1.0 không chứa source/DB/token/khóa; secret scan working tree + history sạch. Sẵn sàng commit/push/tag.

## Phát hành v1.1.0 (2026-12-08)

- Installer: `release/HungHUB-Setup-1.1.0.exe` — SHA-256 `4eefcda4…7810ee5`; đã cài silent, version 1.1.0, DB hash trước/sau giống nhau.
- Gói triển khai: `dist/HungHUB-v1.1.0-deploy.zip` — SHA-256 `65e3144f…09d98766`; đã giải nén, `check-and-install.ps1 -CheckOnly` chạy được, không có source/DB/token.
- Start Menu có shortcut `Hùng HUB - Trợ lý tên miền` (target `HungHUB.exe`, args `--domain-wizard`).
- 45 test pass/0 fail; typecheck sạch; server chỉ listen IP LAN (không 0.0.0.0).
- Máy admin: chứng chỉ cũ là Let's Encrypt staging; bản mới nhận diện, không coi là hợp lệ và đã chuyển sang self-signed. Cần mở Trợ lý tên miền nhập token DuckDNS để cấp chứng chỉ thật. Tên miền hiện trỏ IP khác IP LAN; Dashboard đã cảnh báo.
- Việc thủ công còn lại: nhập token DuckDNS trong trợ lý, cấp chứng chỉ thật, thử iPhone/Safari thật, kiểm tra DNS rebinding/firewall Private, tạo GitHub Release (không có `gh`).



