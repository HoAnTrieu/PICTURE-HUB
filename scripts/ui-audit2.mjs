import { _electron as electron, chromium } from 'playwright';
import fs from 'node:fs';

fs.mkdirSync('screenshots', { recursive: true });

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), env: { ...process.env } });
const errors = [];
app.process().stderr?.on('data', (d) => {
  const s = String(d);
  if (/pageerror|Unhandled|error:/i.test(s) && !/CONSOLE:0/.test(s)) errors.push(s.slice(0, 300));
});
let page = null;
for (let i = 0; i < 40; i++) {
  const candidate = app.windows().find((w) => w.url().includes('index.html'));
  if (candidate) {
    page = candidate;
    break;
  }
  await new Promise((r) => setTimeout(r, 500));
}
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.waitForTimeout(3200);
await page.screenshot({ path: 'screenshots/13-dashboard-data.png' });

// Brand long name, saved
await page.locator('.nav-item', { hasText: 'Cài đặt' }).click();
await page.getByText('Thương hiệu', { exact: true }).first().click();
await page.waitForTimeout(300);
await page.locator('.setting-block-body input.input').first().fill('Nguyễn Hoàng Studio Ánh');
await page.waitForTimeout(400);
await page.screenshot({ path: 'screenshots/14-brand-fixed.png' });
await page.getByText('Lưu thương hiệu', { exact: true }).click();
await page.waitForTimeout(700);
console.log('brand:', await page.title());
await page.getByText('Khôi phục mặc định', { exact: true }).click();
await page.waitForTimeout(700);
await page.locator('.nav-item', { hasText: 'QR & bảng in' }).click();
await page.waitForTimeout(900);
await page.screenshot({ path: 'screenshots/15-qr-fixed.png' });

// Viewer
await page.locator('.nav-item', { hasText: 'Thư viện ảnh' }).click();
await page.waitForTimeout(1500);
await page.locator('.photo-tile').first().dblclick();
await page.waitForTimeout(900);
await page.screenshot({ path: 'screenshots/16-viewer-fixed.png' });
await page.keyboard.press('Escape');

// HEIC upload via web
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
const web = await ctx.newPage();
const webErrors = [];
web.on('pageerror', (e) => webErrors.push(e.message));
await web.goto('https://127.0.0.1:8443', { waitUntil: 'networkidle' });
await web.locator('#phone').fill('0909999999');
await web.getByText('Tiếp tục', { exact: true }).click();
await web.waitForTimeout(700);
await web.locator('#name').fill('Khách HEIC');
await web.getByText('Bắt đầu gửi ảnh', { exact: true }).click();
await web.waitForTimeout(600);
await web.getByText('Chọn ảnh để gửi', { exact: true }).click();
await web.locator('input[type=file]').first().setInputFiles(['test-data/example.heic']);
await web.waitForTimeout(3500);
await web.screenshot({ path: 'screenshots/17-web-heic-pick.png' });
await web.getByText('Gửi 1 ảnh', { exact: true }).click();
await web.waitForSelector('.cw-success', { timeout: 90000 });
await web.waitForTimeout(600);
await web.screenshot({ path: 'screenshots/18-web-heic-success.png' });

const heic = await page.evaluate(async () => {
  const list = await window.hh.photos.list({ search: 'example', status: 'active', limit: 10, offset: 0 });
  const photo = list.items[0];
  if (!photo) return null;
  const res = await fetch(`hhmedia://thumb/${photo.id}`);
  const blob = await res.blob();
  return { id: photo.id, relPath: photo.relPath, size: photo.size, ext: photo.ext, thumbStatus: res.status, thumbType: res.headers.get('content-type'), thumbBytes: blob.size };
});
console.log('HEIC', JSON.stringify(heic));
await page.locator('.nav-item', { hasText: 'Thư viện ảnh' }).click();
await page.waitForTimeout(900);
await page.locator('input[placeholder*="Tên file"]').fill('example');
await page.waitForTimeout(900);
await page.locator('.photo-tile').first().dblclick();
await page.waitForTimeout(1500);
await page.screenshot({ path: 'screenshots/19-heic-viewer.png' });
await page.keyboard.press('Escape');

await page.locator('.nav-item', { hasText: 'Tổng quan' }).click();
await page.waitForTimeout(700);
await page.screenshot({ path: 'screenshots/20-dashboard-more.png' });
console.log('errors', JSON.stringify(errors.slice(0, 5)));
console.log('webErrors', JSON.stringify(webErrors.slice(0, 5)));
await browser.close();
await app.close();
console.log('AUDIT2 DONE');
