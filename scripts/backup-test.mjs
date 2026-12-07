import { _electron as electron } from 'playwright';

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
const res = await page.evaluate(() => window.hh.backup.run());
console.log('RESULT', JSON.stringify(res));
const list = await page.evaluate(() => window.hh.backup.list());
console.log('LIST', JSON.stringify(list.map((b) => ({ name: b.name, size: b.size }))));
const logs = await page.evaluate(() => window.hh.app.logs(20));
console.log('LOGS', JSON.stringify(logs.filter((l) => l.level === 'error' || l.scope === 'backup')));
await app.close();
