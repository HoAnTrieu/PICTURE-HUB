# Đóng góp

1. Dùng **Bun** và **Git**; chạy `scripts\setup-dev.bat` hoặc:
   ```bash
   bun install
   bunx install-electron   # nếu chưa có Electron binary
   bun run check
   ```
2. Tạo nhánh `feat/...` hoặc `fix/...`, commit tiếng Anh ngắn gọn.
3. Trước khi mở PR:
   - `bun run typecheck`
   - `bun test`
   - `bun run build`
   - Không commit `node_modules`, `dist*`, `release`, DB, ảnh khách, token, chứng chỉ.
4. Mô tả thay đổi, cách kiểm thử, ảnh hưởng dữ liệu/HTTPS/brand nếu có.
5. Không gửi dữ liệu khách thật, số điện thoại thật, ảnh thật hoặc secret trong issue/PR/screenshot.

Quy ước: code/biến/commit tiếng Anh; giao diện và tài liệu người dùng tiếng Việt. Giữ thiết kế hiện có (đen/vàng/trắng, typography, motion nhẹ) và ưu tiên ổn định dữ liệu.
