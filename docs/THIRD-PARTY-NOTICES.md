# Third-party notices

Photohub dùng các thư viện mã nguồn mở sau. Danh sách này để tuân thủ thông báo cấp phép; không phải tư vấn pháp lý.

| Thành phần | Giấy phép | Ghi chú |
|---|---|---|
| Electron / Chromium | MIT + Chromium licenses | Có `LICENSES.chromium.html` trong bản cài |
| sharp | Apache-2.0 | |
| @img/sharp-win32-x64 (libvips) | Apache-2.0 AND LGPL-3.0-or-later | Thư viện native đi kèm; phân phối kèm thông báo LGPL và khả năng thay thế thư viện |
| libheif-js (qua heic-convert) | LGPL-3.0 | Dùng cho preview HEIC |
| heic-convert | ISC | |
| Fastify, @fastify/static, @fastify/rate-limit | MIT | |
| acme-client, archiver, qrcode, selfsigned, ws, chokidar, yauzl | MIT | |
| React, React DOM, lucide-react | MIT | |
| Be Vietnam Pro, Playfair Display | SIL OFL 1.1 | Font trong `electron/assets/fonts` |

Khi phân phối thương mại, cần giữ các file license/notice đi kèm và đáp ứng điều kiện LGPL cho libvips/libheif (thông báo, source/khả năng thay thế thư viện). Không xóa các file license trong gói cài.
