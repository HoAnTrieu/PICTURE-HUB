import { _electron as electron, chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

fs.mkdirSync('screenshots', { recursive: true });
fs.mkdirSync('test-data', { recursive: true });

async function makeImage(file, colors, label) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1600">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/>
    </linearGradient></defs>
    <rect width="2400" height="1600" fill="url(#g)"/>
    <circle cx="1850" cy="380" r="360" fill="rgba(255,255,255,.18)"/>
    <circle cx="500" cy="1250" r="300" fill="rgba(0,0,0,.12)"/>
    <text x="140" y="1330" font-family="Arial" font-size="96" font-weight="bold" fill="rgba(255,255,255,.92)">${label}</text>
    <text x="148" y="1420" font-family="Arial" font-size="36" fill="rgba(255,255,255,.7)">Studio sample photograph</text>
  </svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toFile(file);
}

await makeImage('test-data/anh-01.jpg', ['#1f2937', '#f5c242'], 'Ảnh mẫu 01');
await makeImage('test-data/anh-02.jpg', ['#7c2d12', '#fbbf24'], 'Ảnh mẫu 02');
await makeImage('test-data/anh-03.jpg', ['#0f172a', '#64748b'], 'Ảnh mẫu 03');

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), env: { ...process.env } });
const errors = [];
app.process().stderr?.on('data', (d) => {
  const s = String(d);
  if (/CONSOLE.*error|Error:|Unhandled/i.test(s)) errors.push(s.slice(0, 400));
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
if (!page) throw new Error('main window missing');
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`);
});

await page.waitForTimeout(3200);
if (await page.locator('.onboarding').count()) {
  await page.getByText('Bỏ qua', { exact: true }).click();
  await page.waitForTimeout(600);
}
await page.screenshot({ path: 'screenshots/02-dashboard-empty.png' });
console.log('dashboard ok');

// Brand settings with live preview
await page.locator('.nav-item', { hasText: 'Cài đặt' }).click();
await page.getByText('Thương hiệu', { exact: true }).first().click();
await page.waitForTimeout(400);
const brandInput = page.locator('.setting-block-body input.input').first();
await brandInput.fill('Nguyễn Hoàng Studio Ánh');
await page.waitForTimeout(300);
await page.screenshot({ path: 'screenshots/03-brand-long.png' });
await page.getByText('Lưu thương hiệu', { exact: true }).click();
await page.waitForTimeout(700);
console.log('brand title:', await page.title());
await page.getByText('Khôi phục mặc định', { exact: true }).click();
await page.waitForTimeout(600);
console.log('restored title:', await page.title());

// QR studio
await page.locator('.nav-item', { hasText: 'QR & bảng in' }).click();
await page.waitForTimeout(800);
await page.screenshot({ path: 'screenshots/04-qr-studio.png' });

// Customer web flow
const info = await page.evaluate(async () => {
  const n = await window.hh.network.info();
  return { url: n.accessUrls[0], secure: n.httpsSecure };
});
console.log('web url', info.url);

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({
  ignoreHTTPSErrors: true,
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const web = await ctx.newPage();
const webErrors = [];
web.on('pageerror', (e) => webErrors.push(e.message));
web.on('console', (m) => {
  if (m.type() === 'error') webErrors.push(m.text());
});
await web.goto('https://127.0.0.1:8443', { waitUntil: 'networkidle' });
await web.waitForTimeout(800);
await web.screenshot({ path: 'screenshots/05-web-phone.png' });

await web.locator('#phone').fill('0901234567');
await web.getByText('Tiếp tục', { exact: true }).click();
await web.waitForTimeout(900);
await web.screenshot({ path: 'screenshots/06-web-profile.png' });
await web.locator('#name').fill('Khách Kiểm Thử');
await web.locator('#email').fill('test@example.com');
await web.getByText('Bắt đầu gửi ảnh', { exact: true }).click();
await web.waitForTimeout(700);
await web.getByText('Chọn ảnh để gửi', { exact: true }).click();
await web.waitForTimeout(400);
await web.locator('input[type=file]').first().setInputFiles([
  'test-data/anh-01.jpg',
  'test-data/anh-02.jpg',
  'test-data/anh-03.jpg',
]);
await web.waitForTimeout(1200);
await web.screenshot({ path: 'screenshots/07-web-pick.png' });
await web.getByText('Gửi 3 ảnh', { exact: true }).click();
await web.waitForSelector('.cw-success', { timeout: 60000 });
await web.waitForTimeout(500);
await web.screenshot({ path: 'screenshots/08-web-success.png' });
console.log('web upload ok');

// Admin notification + library
await page.waitForTimeout(1200);
await page.screenshot({ path: 'screenshots/09-admin-popup.png' });
await page.locator('.nav-item', { hasText: 'Thư viện ảnh' }).click();
await page.waitForTimeout(1500);
await page.screenshot({ path: 'screenshots/10-library.png' });
await page.locator('.photo-tile').first().dblclick();
await page.waitForTimeout(900);
await page.screenshot({ path: 'screenshots/11-photo-viewer.png' });
await page.keyboard.press('Escape');
await page.locator('.nav-item', { hasText: 'Tổng quan' }).click();
await page.waitForTimeout(1200);
await page.evaluate(() => window.hh.settings.update({ appearance: { theme: 'dark' } }));
await page.waitForTimeout(900);
await page.screenshot({ path: 'screenshots/12-dashboard-dark.png' });
await page.evaluate(() => window.hh.settings.update({ appearance: { theme: 'light' } }));

const stats = await page.evaluate(async () => {
  const d = await window.hh.app.dashboard({ days: 30 });
  return {
    photos: d.photosTotal,
    submissions: d.submissionsTotal,
    customers: d.customersTotal,
    unread: await window.hh.notifications.unread(),
    pending: d.pending,
  };
});
console.log('STATS', JSON.stringify(stats));
console.log('WEB ERRORS', JSON.stringify(webErrors));
console.log('ADMIN ERRORS', JSON.stringify(errors.slice(0, 8)));
fs.writeFileSync('screenshots/audit.json', JSON.stringify({ stats, webErrors, errors }, null, 2));

await browser.close();
await app.close();
console.log('AUDIT DONE');
