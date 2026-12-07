import { _electron as electron, chromium } from 'playwright';

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), env: { ...process.env } });
let page = null;
for (let i = 0; i < 40; i++) {
  const candidate = app.windows().find((w) => w.url().includes('index.html'));
  if (candidate) {
    page = candidate;
    break;
  }
  await new Promise((r) => setTimeout(r, 500));
}
await page.waitForTimeout(3000);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
const web = await ctx.newPage();
const logs = [];
web.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
web.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await web.goto('https://127.0.0.1:8443', { waitUntil: 'networkidle' });
await web.locator('#phone').fill('0907777777');
await web.getByText('Tiếp tục', { exact: true }).click();
await web.waitForTimeout(600);
await web.locator('#name').fill('Khách HEIC Preview');
await web.getByText('Bắt đầu gửi ảnh', { exact: true }).click();
await web.waitForTimeout(500);
await web.getByText('Chọn ảnh để gửi', { exact: true }).click();
await web.locator('input[type=file]').first().setInputFiles(['test-data/example.heic']);
await web.waitForTimeout(9000);
const state = await web.evaluate(() => ({
  images: document.querySelectorAll('.cw-item img').length,
  placeholders: document.querySelectorAll('.cw-item .ph').length,
  badge: document.querySelector('.cw-badge')?.textContent,
}));
await web.screenshot({ path: 'screenshots/21-heic-preview.png' });
console.log('PREVIEW', JSON.stringify(state));
console.log('LOGS', JSON.stringify(logs.slice(-12)));
await browser.close();
await app.close();
