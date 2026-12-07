import { _electron as electron, chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

fs.mkdirSync('screenshots', { recursive: true });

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
const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const web = await ctx.newPage();
await web.goto('https://127.0.0.1:8443', { waitUntil: 'networkidle' });

const loopbackStatus = await web.evaluate(async () => (await fetch('/api/admin/health')).status);
const lan = await page.evaluate(async () => (await window.hh.network.info()).lanIps[0]);
await web.goto(`https://${lan}:8443`, { waitUntil: 'domcontentloaded' });
const lanStatus = await web.evaluate(async () => (await fetch('/api/admin/health')).status);
console.log('ADMIN_API loopback/lan:', loopbackStatus, lanStatus);

// Brand invariance + XSS
const before = await page.evaluate(async () => {
  const b = await window.hh.app.bootstrap();
  const p = await window.hh.photos.list({ status: 'active', limit: 1, offset: 0 });
  return { url: b.stats.network.accessUrls[0], root: b.settings.storage.root, rel: p.items[0]?.relPath, brand: b.brand.name };
});
let xssRejected = false;
try {
  await page.evaluate(() => window.hh.settings.updateBrand('<img src=x onerror=alert(1)>'));
} catch {
  xssRejected = true;
}
await page.evaluate(() => window.hh.settings.updateBrand('Nguyễn Hoàng Studio Ánh'));
await page.waitForTimeout(600);
const after = await page.evaluate(async () => {
  const b = await window.hh.app.bootstrap();
  const p = await window.hh.photos.list({ status: 'active', limit: 1, offset: 0 });
  return { url: b.stats.network.accessUrls[0], root: b.settings.storage.root, rel: p.items[0]?.relPath, brand: b.brand.full };
});
await page.evaluate((n) => window.hh.settings.updateBrand(n), before.brand);
console.log('BRAND', JSON.stringify({ xssRejected, before, after, invariant: before.url === after.url && before.root === after.root && before.rel === after.rel }));

// QR exports
async function stubSave(target) {
  await app.evaluate(async ({ dialog }, targetPath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: targetPath });
  }, target);
}
await stubSave(path.resolve('screenshots/poster-export.png'));
const pngRes = await page.evaluate(() => window.hh.qr.exportPng());
await stubSave(path.resolve('screenshots/poster-export.pdf'));
const pdfRes = await page.evaluate(() => window.hh.qr.exportPdf());
const pngMeta = await sharp('screenshots/poster-export.png').metadata();
console.log('QR', JSON.stringify({ pngRes, png: `${pngMeta.width}x${pngMeta.height}`, pdfRes, pdfSize: fs.statSync('screenshots/poster-export.pdf').size }));

// CSV export
await stubSave(path.resolve('screenshots/customers.csv'));
const csv = await page.evaluate(() => window.hh.customers.exportCsv());
const csvHead = fs.readFileSync('screenshots/customers.csv', 'utf8').split(/\r?\n/).slice(0, 2);
console.log('CSV', csv.count, JSON.stringify(csvHead));

// Trash / restore
const photo = await page.evaluate(async () => (await window.hh.photos.list({ status: 'active', limit: 1, offset: 0 })).items[0]);
const trashed = await page.evaluate(async (id) => window.hh.photos.trash([id]), photo.id);
const inTrash = await page.evaluate(async (id) => (await window.hh.photos.get(id))?.status, photo.id);
const restored = await page.evaluate(async (id) => window.hh.photos.restore([id]), photo.id);
const afterRestore = await page.evaluate(async (id) => (await window.hh.photos.get(id))?.status, photo.id);
console.log('TRASH', JSON.stringify({ trashed, inTrash, restored, afterRestore }));

// Backup
const backup = await page.evaluate(() => window.hh.backup.run());
const list = await page.evaluate(() => window.hh.backup.list());
console.log('BACKUP', JSON.stringify({ ok: backup.ok, path: backup.path, entries: list.length }));

// Sync + pause/resume
const sync = await page.evaluate(() => window.hh.sync.run());
const paused = await page.evaluate(() => window.hh.network.pause(true));
const resumed = await page.evaluate(() => window.hh.network.pause(false));
console.log('SYNC', JSON.stringify({ added: sync.added, missing: sync.missing, paused: paused.paused, resumed: resumed.paused }));

// Diagnostics
const diag = await page.evaluate(() => window.hh.app.diagnostics());
console.log('DIAG', JSON.stringify({ photos: diag.photoCount, dbSize: diag.dbSize, errors: diag.errors, https: diag.httpsMode }));

await web.goto('https://127.0.0.1:8443', { waitUntil: 'networkidle' });
await web.screenshot({ path: 'screenshots/22-web-after-brand.png' });
await page.screenshot({ path: 'screenshots/23-dashboard-final.png' });
await browser.close();
await app.close();
console.log('FEATURES DONE');
