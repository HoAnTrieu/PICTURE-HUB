# Kiến trúc Photohub

## 1. Thành phần

```mermaid
flowchart TB
  subgraph Electron Main
    W[BrowserWindow Admin<br/>React + Vite]
    S[Fastify HTTPS :8443<br/>Customer Web + Public API]
    DB[(SQLite WAL<br/>node:sqlite)]
    FS[Storage Service<br/>ảnh gốc + .incoming/.trash]
    SY[Sync Service<br/>chokidar + reconcile]
    TH[Thumbnail Queue<br/>sharp + libheif WASM]
    CM[Cert Manager<br/>ACME DNS-01 / self-signed]
    BK[Backup Service<br/>archiver + yauzl]
    IPC[IPC + WebSocket events]
  end
  P[Điện thoại khách] -->|HTTPS| S
  S --> DB
  S --> FS
  S --> TH
  FS <--> SY
  SY --> DB
  W <--> IPC
  S <--> IPC
  CM --> S
  BK <--> DB
  BK <--> FS
```

- **Admin Desktop** là cửa sổ Electron duy nhất; dữ liệu đi qua IPC, ảnh đi qua protocol `hhmedia://`.
- **Customer Web** là SPA tĩnh do Fastify phục vụ trên cùng HTTPS server.
- **Main process** sở hữu DB, filesystem, network, certificate và scheduler. Không có server phụ.

## 2. Công nghệ & lý do

| Hạng mục | Chọn | Lý do |
|---|---|---|
| Runtime | Electron 45 / Node 24 | `node:sqlite` ổn định, không cần build native SQLite |
| UI | React 19 + TypeScript + Vite 6 | Kiểm soát thiết kế, bundle tĩnh |
| Server | Fastify 5 + plugins static/rate-limit | Nhẹ, HTTPS, streaming |
| DB | SQLite `DatabaseSync`, WAL, index | Local-first, giao dịch đồng bộ, backup đơn giản |
| Ảnh | sharp (N-API), heic-convert (libheif WASM) | Thumbnail nhanh; HEIC không cần cài codec |
| Realtime | WebSocket + IPC | Popup/trạng thái tức thì, không polling desktop |
| Upload | HTTP chunk tuần tự + resume offset | Chịu mạng yếu, mất điện, retry idempotent |
| HTTPS | acme-client DNS-01 + selfsigned | Không mở port 80; iPhone tin cậy khi có domain thật |
| Đóng gói | electron-builder 26, NSIS per-user | Cài không cần admin; dữ liệu tách khỏi app |

## 3. Luồng upload

1. `POST /api/identify` chuẩn hoá SĐT; trả token phiên ngắn hạn (không phải xác thực).
2. Khách mới: `POST /api/register` tạo hồ sơ; khách cũ nhận lời chào.
3. `POST /api/uploads` với `uploadId` do client tạo + manifest file. Server tạo submission `HHxxxx`, thư mục tạm `.incoming/<uploadId>`.
4. Client gửi `PUT /api/uploads/:id/files/:fileId?offset=N` — **application/octet-stream**. Server ghi append, cập nhật offset.
5. `POST .../files/:fileId/complete`: magic-byte check, SHA-256, lấy kích thước, rename nguyên tử vào thư mục ngày/khách/lượt, insert DB. Thư mục lượt chỉ dùng mã `HHxxxx` (không có giờ phút giây), lấy ngày tạo lượt nên mọi file trong lượt luôn nằm chung một chỗ. Ảnh trùng nội dung vẫn lưu, gắn `duplicate_of_id`.
6. `POST /api/uploads/:id/complete`: tạo notification, broadcast realtime, trả mã lượt gửi.

**Chống trùng/khôi phục:** `uploadId` + `fileId` idempotent; `.part` còn lại được quét lúc khởi động; file đã rename nhưng chưa kịp insert sẽ được sync gắn lại qua mã lượt trong đường dẫn.

## 4. Cấu trúc lưu ảnh

```text
<storageRoot>/
  2026-12-08/
    NguyenVanAn_0901234567/
      HH0001/
        IMG_001.jpg
  .incoming/<uploadId>/<fileId>.part
  .trash/
```

- Tên thư mục lấy từ tên/SĐT đã sanitize; không phụ thuộc thương hiệu.
- Thư mục lượt chỉ là `HHxxxx`; không có tiền tố giờ phút giây để ảnh cùng lượt không bị tách khi về lệch giây.
- Trùng tên → `-1`, `-2`; không ghi đè.
- Ảnh gốc giữ nguyên; không nén.
- `thumbnails/` nằm trong `%APPDATA%\HungHUB`, không nằm trong thư mục ảnh.

## 5. SQLite (tóm tắt)

`customers` — hồ sơ, SĐT unique, tier, first/last visit, merge.
`submissions` — mã lượt, customer, upload_id unique, status new/processing/done, note, counts.
`photos` — rel_path unique, SHA-256, size, dimensions, status active/missing/trashed/deleted, duplicate_of.
`uploads` / `upload_files` — trạng thái resume, offset, temp path, photo_id.
`notifications`, `activity_log`, `sync_log`, `settings`, `counters`, `meta`.

Migration bằng `PRAGMA user_version`; WAL + `synchronous=NORMAL`; index cho customer, date, status, SHA, path. Backup dùng `VACUUM INTO`.

## 6. Đồng bộ Explorer

- Watcher chokidar debounce 800ms; batch xử lý **unlink trước add** để nhận diện rename.
- Full scan khi khởi động và thủ công; so size/mtime, hash khi thay đổi.
- File lạ: thử khớp ảnh missing theo hash; nếu không, gắn vào submission theo `HHxxxx`/thư mục khách; không rõ chủ → `customer_id = null`.
- File mất → `status='missing'`; không xoá customer/submission/photo row.
- Đổi storage root giữa lúc quét → epoch tăng, scan cũ dừng.

## 7. Thương hiệu

`settings.brand.name` là nguồn duy nhất. `makeBrand()` ghép `name + " HUB"` khi hiển thị. Không có brand trong path, khóa DB, URL, cert hay ID. Admin đọc qua IPC, Customer Web đọc `/api/public-config`, poster đọc cùng settings.

## 8. Bảo mật

- Public API: chỉ IP private/LAN; admin API chỉ loopback; Host allowlist chống DNS rebinding cơ bản.
- Upload: giới hạn file/chunk, magic bytes, tên sanitize, path resolve trong root, rate limit.
- CSP chặt, React escape, brand validate, không `unsafe-eval`; HEIC decode phía server.
- TLS: self-signed dev hoặc ACME; HSTS khi cert hợp lệ.
- Session/token ngắn hạn, giới hạn bộ nhớ; WebSocket heartbeat/trần kết nối.

Chi tiết: [SECURITY.md](SECURITY.md).

## 8.1 Trợ lý tên miền ↔ Photohub

```mermaid
sequenceDiagram
  participant W as Trợ lý (BrowserWindow riêng)
  participant M as Electron main
  participant D as DuckDNS
  participant L as Let's Encrypt
  W->>M: wizard:* (pairing token + sender check)
  M->>D: set A record (IP LAN)
  M->>D: set TXT (ACME value)
  M->>D: poll TXT công cộng
  M->>L: staging issue (không cài)
  M->>L: production issue
  M-->>W: progress (staging/production/installed)
  M->>M: write cert + restart HTTPS + update QR/URL
```

- Cùng một exe, cửa sổ riêng qua `--domain-wizard`; shortcut Start Menu. Nếu app chưa chạy, nó khởi động main trước.
- Token nằm trong `SecretStore` (DB + DPAPI); `AppSettings` chỉ có domain/provider/lanIp/trạng thái.
- Lâu dài: watcher 20 giây phát hiện IP đổi → rebind server + cập nhật A; `autoRenew` 6 giờ/lần + backoff khi lỗi.
- Cấu hình thủ công (domain/token/DNS thủ công) vẫn nằm trong Settings.

## 9. Hiệu năng & bộ nhớ

- Thư viện virtualized; API phân trang; index DB. Test 50.000 ảnh: phân trang ~300ms, tìm kiếm ~150ms.
- Thumbnail lazy, queue có trần/timeout, concurrency 2; HEIC serialize.
- Preview JPG/PNG thu nhỏ bằng canvas; blob URL và File được giải phóng sau khi gửi.
- Backup/restore streaming (`yauzl`), không nạp cả ZIP vào RAM.
- Đã đo: 20 lần mở/đóng viewer → heap main +0,5 MB; blob URL sống = 0 sau khi xoá/gửi.

## 10. Giới hạn đã biết

- ACME cần domain + token DuckDNS thật; chưa thể test production trong môi trường không có token. Luồng staging đã sẵn sàng nhưng chưa có token để chạy thật.
- Bản cài chưa ký số.
- iPhone thật cần kiểm tra cert/hiển thị; xem checklist trong DEPLOYMENT.
- Không có app Android/iOS riêng.
