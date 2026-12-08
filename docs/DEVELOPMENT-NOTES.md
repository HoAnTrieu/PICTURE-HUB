# Ghi chú phát triển

## Stack

Electron 45 (Node 24) · React 19 · TypeScript · Vite 6 · Fastify 5 · `node:sqlite` WAL · sharp + libheif WASM · ws · chokidar · electron-builder 26.

Không dùng native module cần compile: SQLite là built-in; sharp dùng N-API prebuilt. Vì vậy dev chỉ cần Bun + Git; không cần Python/VS Build Tools.

## Lệnh

```bash
bun install
bunx install-electron
bun run build
bun run start
bun run check          # typecheck + tests
bun run dist           # NSIS installer
```

Script tiện dụng: `scripts/setup-dev.bat`, `scripts/check-and-install.bat`, `scripts/build-release.bat`.

## Kiểm thử đã chạy

- 51 test pass: phone, brand/XSS, path traversal, CIDR, magic bytes, DB/migration, merge, upload resume/idempotent, crash recovery, sync rename/missing, folder `HHxxxx`, streaming backup restore, 50k perf, notification lifecycle, DuckDNS URL/secret storage, file allowlist/corrupt decode, staging-cert detection, WebP rename, empty-submission prune, thumbnail temp cleanup.
- Upload thật JPG + HEIC (718 KB): file gốc `.heic`, thumbnail WebP, preview.
- Admin API: loopback 200, LAN 403.
- QR PNG 2480×3508, PDF A4.
- Installer: cài, chạy packaged, nâng cấp giữ dữ liệu, gỡ.
- Memory: 20 lần viewer → heap main +0,5 MB; blob URL = 0 sau add/remove và sau upload; HEIC race = 0.
- 50k DB: phân trang ~300 ms, search ~150 ms, tổng hợp ~30–40 ms.

## Ghi chú kỹ thuật

- Upload idempotent theo `uploadId` + `fileId`; `.part` phục hồi lúc khởi động; rename nguyên tử.
- Sync xử lý unlink trước add; epoch để dừng scan khi đổi storage; hash lại khi file đổi.
- Backup restore streaming `yauzl`, giới hạn entry/size, chống zip-slip, DB swap qua file tạm + `.pre-restore`.
- Brand là dữ liệu hiển thị; không dùng trong path/ID/URL.
- Thư mục ảnh: `ngày/khách/HHxxxx`; ngày lấy theo lúc tạo lượt gửi, không theo từng file, nên một lượt không bị tách khi file về lệch giây/qua nửa đêm.
- Thumbnail dọn file `.tmp` khi decode lỗi/timeout và prune file mồ côi sau 1 ngày.
- HTTPS: ACME DNS-01 (DuckDNS; Cloudflare đã bỏ), self-signed fallback, staging→production, auto-renew ≤21 ngày.
- Memory: blob URL/File release, canvas downscale, thumbnail queue cap/timeout, session/WS cap, prune cache/log.

## Việc chưa kiểm chứng trong môi trường build

- ACME thật với domain/token DuckDNS.
- iPhone/Safari thật với cert thật.
- VM Windows sạch (đã test cài/nâng cấp/gỡ trên máy hiện tại).
- Load test nhiều điện thoại đồng thời ngoài LAN thật.
