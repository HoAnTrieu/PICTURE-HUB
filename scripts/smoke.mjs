import { _electron as electron } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

fs.mkdirSync('screenshots', { recursive: true });

const app = await electron.launch({
  args: ['.'],
  cwd: process.cwd(),
  env: { ...process.env, ELECTRON_ENABLE_LOGGING: '1' },
});
app.process().stdout?.on('data', (d) => process.stdout.write(`[main] ${d}`));
app.process().stderr?.on('data', (d) => process.stdout.write(`[main:err] ${d}`));

let page = null;
for (let i = 0; i < 40; i++) {
  const windows = app.windows();
  const candidate = windows.find((w) => !w.url().startsWith('data:') && w.url().includes('index.html'));
  if (candidate) {
    page = candidate;
    break;
  }
  await new Promise((r) => setTimeout(r, 500));
}
if (!page) {
  console.log('WINDOWS:', app.windows().map((w) => w.url()));
  throw new Error('Main window not found');
}
page.on('console', (msg) => console.log(`[renderer:${msg.type()}] ${msg.text()}`));
page.on('pageerror', (err) => console.log(`[pageerror] ${err.message}`));
await page.waitForTimeout(3500);
console.log('TITLE:', await page.title());
console.log('URL:', page.url());
await page.screenshot({ path: 'screenshots/01-dashboard.png' });

const info = await page.evaluate(async () => {
  const n = await window.hh.network.info();
  const s = await window.hh.https.status();
  return { n, s, boot: await window.hh.app.bootstrap() };
});
console.log('NETWORK:', JSON.stringify(info.n));
console.log('HTTPS:', JSON.stringify(info.s));
console.log('BRAND:', info.boot.brand);

fs.writeFileSync('screenshots/bootstrap.json', JSON.stringify(info, null, 2));
await app.close();
console.log('SMOKE OK');
