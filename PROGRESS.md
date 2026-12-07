# Hùng HUB — Tiến độ & Kiến trúc

> Resume: đọc file này trước. Nguồn sự thật nghiệp vụ: `docs/REQUIREMENTS.md`.
> Cập nhật lần cuối: 2026-12-07

## Trạng thái mốc

- [x] M0 — Kiến trúc
- [ ] M1 — Kiểm chứng rủi ro (HTTPS, upload lớn/HEIC, installer, realtime)
- [ ] M2 — Nền tảng (DB, storage, upload, Customer Web, brand, mạng)
- [ ] M3 — Admin Desktop
- [ ] M4 — Hoàn thiện (Settings, QR, tray, backup, wizard)
- [ ] M5 — Kiểm thử & bàn giao

## Quyết định kỹ thuật đã chốt

| Hạng mục | Quyết định | Lý do |
|---|---|---|
| Runtime | Electron 45 (Node 24) | `node:sqlite` có sẵn, ổn định, không cần build native |
| UI | React 19 + TypeScript + Vite 6 | Hệ sinh thái, tốc độ, kiểm soát thiết kế |
| Server | Fastify 5 (chạy trong main process, HTTPS) | Nhẹ, nhanh, plugin static/rate-limit |
| DB | SQLite qua `node:sqlite` (`DatabaseSync`), WAL | Không dependency native, giao dịch đồng bộ, bền vững |
| Ảnh | `sharp` (N-API) cho thumbnail/preview; `heic-convert` (libheif WASM) cho HEIC | sharp chạy trong Electron không cần rebuild; HEIC decode thuần WASM |
| Realtime | `ws` + IPC event bus | Admin nhận push tức thì; web nhận cập nhật brand |
| Upload | Chunk nhị phân tuần tự, resume theo offset, idempotent theo `uploadId` + `fileId`, ghi `.part` rồi rename nguyên tử | Chịu được mất mạng/mất điện, không trùng dữ liệu |
| HTTPS | Let's Encrypt DNS-01 (Cloudflare API + manual DNS) + self-signed dự phòng | Không mở port 80, không cần khách cài cert; self-signed chỉ để dev |
| Đóng gói | electron-builder, NSIS per-user, dữ liệu ở `%APPDATA%` | Nâng cấp không mất dữ liệu |
| Test | `bun test` (unit/integration) + Playwright (UI/Electron) | Nhẹ, chạy được trong môi trường hiện tại |
| Font | Be Vietnam Pro (UI) + Playfair Display (wordmark), bundle offline | Hỗ trợ tiếng Việt, bản sắc |

## Sơ đồ thành phần

```
Electron main
 ├─ Window (React Admin SPA)  ←IPC→  services (db, storage, upload, sync, qr, backup)
 ├─ Fastify HTTPS :8443
 │   ├─ /            Customer Web (static, mobile)
 │   ├─ /api/*       public API (LAN allowlist, rate-limit)
 │   └─ /api/admin/* loopback-only
 ├─ WS /ws           brand + admin events
 ├─ chokidar         theo dõi storage root
 ├─ thumb queue      sharp/heic-convert
 └─ cert manager     ACME renewal + self-signed
```

## SQLite (tóm tắt)

`customers` (public_id, phone unique, name, email, notes, tier, first/last_visit, merged_into)
`submissions` (code HH0001, customer_id, upload_id unique, status new/processing/done, note, counts)
`photos` (submission_id, customer_id, rel_path unique, size, sha256, width/height, status active/missing/trashed/deleted, duplicate_of_id)
`uploads` + `upload_files` (offset resume, status, temp, photo_id)
`notifications`, `activity_log`, `sync_log`, `settings` (key/value JSON), `counters`, `meta`

## Cấu trúc lưu ảnh

```
<root>/
  2026-12-07/
    NguyenVanAn_0901234567/
      143025_HH0001/
        IMG_001.jpg
  .incoming/<uploadId>/<fileId>.part (+ .json)
  .trash/
  thumbnails/   (cache, ngoài root nếu có thể)
```
Tên thư mục/mã không phụ thuộc brand. Trùng tên → hậu tố `-1`, `-2`; không ghi đè. Hash SHA-256 phát hiện trùng nhưng vẫn lưu, gắn `duplicate_of_id`.

## Đồng bộ Explorer

chokidar (debounce 800ms) + full reconcile khi khởi động/thủ công. Thêm file lạ → gắn vào lượt gửi theo cấu trúc thư mục, nếu không rõ → `customer_id = NULL` ("Chưa xác định"). File mất → `status='missing'`, không xóa hồ sơ/lịch sử. Rename/move nhận diện bằng hash + size.

## Design system

- Màu: Ink `#0B0B0C`, Gold `#F5C242` / `#FFC53D`, Paper `#F6F3EC`, Surface trắng, hairline `#E7E1D4`; Dark: `#0B0B0C` / `#141416` / `#26262A`.
- Wordmark: `<Tên>` (Playfair Display, đen→trắng theo theme) + `HUB` (Be Vietnam Pro 800, vàng, tracking rộng).
- Radius 14–20, shadow mềm, motion 160–240ms, tôn trọng `prefers-reduced-motion`.
- Icon: lucide-react. Chart: SVG tự viết. Nền giấy ấm + accent vàng, không gradient rẻ tiền.

## Rủi ro đang theo dõi

1. ACME thật cần domain + Cloudflare token (chưa có) → cơ chế hoàn chỉnh + self-signed dự phòng, UI cảnh báo.
2. Router DNS rebinding có thể chặn domain→IP LAN → ghi hướng dẫn trong Settings/README.
3. IP LAN đổi → phát hiện & cảnh báo, QR URL cập nhật; khuyến nghị đặt DHCP reservation.
4. sharp HEIC decode không đảm bảo → dùng heic-convert WASM.
5. 50k ảnh: virtualized UI + thumbnail lazy + index DB; đo ở M5.

## Việc còn lại

- Toàn bộ M1–M5.
