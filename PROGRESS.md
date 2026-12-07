# Hùng HUB — Tiến độ & Kiến trúc

> Resume: đọc file này trước. Nguồn sự thật nghiệp vụ: `docs/REQUIREMENTS.md`.
> Cập nhật lần cuối: 2026-12-08

## Trạng thái mốc

- [x] M0 — Kiến trúc
- [x] M1 — Kiểm chứng rủi ro (self-signed HTTPS chạy; ACME code sẵn sàng; upload lớn/HEIC; realtime; installer đang đóng gói)
- [x] M2 — Nền tảng (DB, storage, upload, Customer Web, brand, mạng)
- [x] M3 — Admin Desktop (dashboard, realtime, lượt gửi, thư viện, CRM, sync)
- [x] M4 — Hoàn thiện (Settings, QR/PDF, tray, backup, wizard, logs)
- [ ] M5 — Kiểm thử & bàn giao (tests lõi xong; còn installer + README + kiểm thử packaged)

## Đã kiểm chứng thực tế

- Customer Web → upload 3 JPG → realtime popup + thông báo + thư viện: OK.
- Upload HEIC 718 KB: lưu nguyên file `.heic`, thumbnail WebP 54 KB, preview trước khi gửi qua server WASM: OK.
- Brand đổi → title/sidebar/QR đổi ngay; URL, storage root, relPath ảnh không đổi: OK.
- XSS brand (`<img onerror>`) bị từ chối: OK.
- Admin API: localhost 200, truy cập qua IP LAN 403: OK.
- Thùng rác → phục hồi file: OK. Backup ZIP: OK. QR PNG 2480×3508 + PDF A4: OK.
- 50.000 ảnh DB: phân trang 334 ms, tìm kiếm 142 ms, tổng hợp 41 ms.
- Unit tests: phone, brand, path traversal, CIDR, magic bytes, DB, merge, upload resume/idempotent, crash recovery, sync rename/missing, perf.

## Quyết định kỹ thuật đã chốt

| Hạng mục | Quyết định | Lý do |
|---|---|---|
| Runtime | Electron 45 (Node 24) | `node:sqlite`, ổn định, không build native |
| UI | React 19 + TypeScript + Vite 6 | Kiểm soát thiết kế, tốc độ |
| Server | Fastify 5 chạy trong main, HTTPS | Nhẹ, static/rate-limit |
| DB | `node:sqlite` (DatabaseSync), WAL | Không dependency native |
| Ảnh | `sharp` (N-API) + `heic-convert` (libheif WASM) | Chạy trong Electron, decode HEIC ổn định |
| Preview HEIC | POST `/api/preview/heic` (server decode) | Không cần eval/WASM trên máy khách, CSP chặt |
| Upload | Chunk tuần tự, resume theo offset, idempotent uploadId/fileId, `.part` → rename | Chịu mất mạng/mất điện |
| HTTPS | Let's Encrypt DNS-01 (Cloudflare + manual) + self-signed dự phòng | Không mở port 80 |
| Đóng gói | electron-builder NSIS per-user, `npmRebuild:false` | sharp N-API prebuilt |
| Test | `bun test` + Playwright (Electron & Chrome) | Chạy được trong môi trường hiện tại |

## Cấu trúc

```
electron/main        services: db, repo, settings, uploads, sync, https, server, media, backup, ipc
electron/preload     contextBridge API (window.hh)
electron/shared      types, phone, brand, paths
src                  Admin Desktop (React)
web                  Customer Web (React)
tests                bun test
scripts              build-main, icons, smoke/audit
```

## Lưu ý/rủi ro còn lại

1. ACME thật chưa chạy vì chưa có domain + Cloudflare token; code + UI + gia hạn đã hoàn chỉnh.
2. Self-signed chỉ để dev — UI cảnh báo rõ, iPhone sẽ chặn.
3. Router DNS rebinding + IP LAN đổi: đã cảnh báo và có hướng dẫn; cần DHCP reservation khi triển khai.
4. Installer: đang đóng gói; cần kiểm tra app packaged (sharp/asar/web assets).
5. Accessibility: chưa audit screen reader toàn diện.

## Việc còn lại

- Build installer, chạy thử bản packaged.
- README ngắn (cài đặt, HTTPS, backup, xử lý sự cố).
- Rà soát UI lần cuối (tuần/tháng, brand dài, mobile).
- Kiểm thử nâng cấp không mất dữ liệu (cài đè).
