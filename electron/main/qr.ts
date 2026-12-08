import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import type { AppSettings } from '../shared/types';
import { escapeHtml, makeBrand, brandParts } from '../shared/brand';

export function wifiPayload(ssid: string, password: string, security: string): string {
  const esc = (v: string) => v.replace(/([\\;,:"])/g, '\\$1');
  if (security === 'nopass' || !password) return `WIFI:T:nopass;S:${esc(ssid)};;`;
  return `WIFI:T:${security === 'WEP' ? 'WEP' : 'WPA'};S:${esc(ssid)};P:${esc(password)};;`;
}

export async function qrPng(text: string, width = 900): Promise<Buffer> {
  return QRCode.toBuffer(text, {
    type: 'png',
    errorCorrectionLevel: 'M',
    margin: 1,
    width,
    color: { dark: '#0B0B0C', light: '#FFFFFF' },
  });
}

export async function qrDataUrl(text: string, width = 700): Promise<string> {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width,
    color: { dark: '#0B0B0C', light: '#FFFFFF' },
  });
}

export interface PosterData {
  settings: AppSettings;
  accessUrl: string;
  secure: boolean;
  fontsDir: string;
}

export async function getQrPayload(settings: AppSettings, accessUrl: string) {
  const q = settings.qr;
  const brand = makeBrand(settings.brand.name);
  const wifiConfigured = !!q.ssid.trim();
  const wifiText = wifiConfigured ? wifiPayload(q.ssid.trim(), q.password, q.security) : '';
  return {
    brand,
    wifiConfigured,
    wifiText,
    wifiQr: wifiConfigured ? await qrDataUrl(wifiText, 700) : null,
    accessQr: await qrDataUrl(accessUrl, 700),
    accessUrl,
    ssid: q.ssid,
    instructions: q.instructions,
    title: q.title || `Gửi ảnh cho ${brand.full}`,
    subtitle: q.subtitle,
    eyebrow: q.eyebrow,
    studioTitle: q.studioTitle,
    studioSubtitle: q.studioSubtitle,
    perks: q.perks,
    footerNote: q.footerNote,
    accessLabel: q.accessLabel,
    accent: q.accent,
    logoDataUrl: q.logoDataUrl,
  };
}

function fontFace(family: string, weight: string, file: string, dir: string, style = 'normal'): string {
  const p = path.join(dir, file);
  if (!fs.existsSync(p)) return '';
  const b64 = fs.readFileSync(p).toString('base64');
  return `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2');}`;
}

function fontsCss(dir: string): string {
  return [
    fontFace('BVP', '400', 'bevietnampro-400-vi.woff2', dir),
    fontFace('BVP', '400', 'bevietnampro-400-latin.woff2', dir),
    fontFace('BVP', '500', 'bevietnampro-500-vi.woff2', dir),
    fontFace('BVP', '500', 'bevietnampro-500-latin.woff2', dir),
    fontFace('BVP', '600', 'bevietnampro-600-vi.woff2', dir),
    fontFace('BVP', '600', 'bevietnampro-600-latin.woff2', dir),
    fontFace('BVP', '700', 'bevietnampro-700-vi.woff2', dir),
    fontFace('BVP', '700', 'bevietnampro-700-latin.woff2', dir),
    fontFace('BVP', '800', 'bevietnampro-800-vi.woff2', dir),
    fontFace('BVP', '800', 'bevietnampro-800-latin.woff2', dir),
    fontFace('Playfair', '600 800', 'playfair-vi.woff2', dir),
    fontFace('Playfair', '600 800', 'playfair-latin.woff2', dir),
  ].join('');
}

export function buildPosterHtml(data: PosterData): string {
  const { settings, accessUrl } = data;
  const brand = makeBrand(settings.brand.name);
  const parts = brandParts(settings.brand.name);
  const q = settings.qr;
  const accent = /^#[0-9a-f]{6}$/i.test(q.accent) ? q.accent : '#F5C242';
  const instructions = (q.instructions.length ? q.instructions : ['Kết nối Wi-Fi', 'Quét mã QR', 'Chọn ảnh', 'Gửi ảnh'])
    .map(
      (text, i) => `<li><span class="n">${i + 1}</span><span>${escapeHtml(text)}</span></li>`,
    )
    .join('');
  const wifiConfigured = !!q.ssid.trim();
  const title = q.title || `Gửi ảnh cho ${brand.full}`;
  const logoSrc = q.logoDataUrl ? `<img class="logo" src="${q.logoDataUrl}" alt="">` : '';
  const brandLength = Array.from(brand.name).length;
  const brandScale = Math.min(1, 8 / Math.max(8, brandLength));
  const brandSize = Math.max(38, Math.round(66 * brandScale));
  const brandHubSize = Math.max(30, Math.round(52 * brandScale));

  return `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<style>
${fontsCss(data.fontsDir)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1240px;height:1754px;background:#F6F3EC;color:#0B0B0C;font-family:BVP,'Segoe UI',sans-serif;-webkit-print-color-adjust:exact}
body{position:relative;overflow:hidden}
.page{width:1240px;height:1754px;padding:64px 68px 56px;display:flex;flex-direction:column;position:relative}
.page:before{content:'';position:absolute;inset:0;background:
  radial-gradient(900px 500px at 100% 0%, rgba(245,194,66,.20), transparent 60%),
  radial-gradient(700px 400px at 0% 100%, rgba(11,11,12,.06), transparent 60%);pointer-events:none}
header,main,footer{position:relative;z-index:1}
header{display:flex;align-items:center;justify-content:space-between;padding-bottom:26px;border-bottom:1.5px solid rgba(11,11,12,.14)}
.brand{display:flex;align-items:baseline;gap:12px;font-family:Playfair,Georgia,serif;font-weight:700;font-size:${brandSize}px;letter-spacing:-2px;line-height:1.15;padding-bottom:8px;max-width:760px;white-space:nowrap;overflow:hidden}
.brand b{font-family:BVP,sans-serif;font-weight:800;font-size:${brandHubSize}px;letter-spacing:5px;color:#F5C242;-webkit-text-stroke:1.2px rgba(11,11,12,.16);flex:0 0 auto}
.studio{font-size:14px;font-weight:700;letter-spacing:5px;text-transform:uppercase;color:rgba(11,11,12,.5);text-align:right;line-height:1.6}
main{flex:1;padding-top:48px;display:flex;flex-direction:column;justify-content:space-between}
.hero{display:flex;flex-direction:column}
.eyebrow{display:inline-flex;align-items:center;gap:10px;font-size:15px;font-weight:700;letter-spacing:4px;text-transform:uppercase;color:rgba(11,11,12,.55)}
.eyebrow:before{content:'';width:34px;height:2px;background:${accent}}
h1{font-family:Playfair,Georgia,serif;font-weight:700;font-size:76px;line-height:1.05;letter-spacing:-2.6px;margin:18px 0 18px;max-width:1060px;text-wrap:balance}
.lead{font-size:22px;line-height:1.55;color:rgba(11,11,12,.66);max-width:900px}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:50px}
.card{background:#fff;border:1.5px solid rgba(11,11,12,.10);border-radius:32px;padding:34px 34px 30px;box-shadow:0 24px 55px rgba(11,11,12,.07);display:flex;flex-direction:column;align-items:center;position:relative;overflow:hidden;min-height:560px;justify-content:center}
.card.gold{background:${accent};border-color:${accent}}
.step{position:absolute;top:26px;left:30px;font-size:15px;font-weight:800;letter-spacing:3px;color:rgba(11,11,12,.45)}
.card.gold .step{color:rgba(11,11,12,.55)}
.card h2{font-size:33px;font-weight:800;letter-spacing:-.8px;margin:8px 0 8px;text-align:center}
.card .sub{font-size:16px;color:rgba(11,11,12,.55);margin-bottom:24px;text-align:center;font-weight:500}
.card.gold .sub{color:rgba(11,11,12,.62)}
.qr{width:390px;height:390px;background:#fff;border-radius:26px;padding:16px;box-shadow:0 12px 30px rgba(11,11,12,.10);display:flex;align-items:center;justify-content:center}
.gold .qr{border:12px solid #fff;padding:10px}
.qr img{width:100%;height:100%;display:block}
.qr .empty{font-size:17px;line-height:1.5;text-align:center;color:rgba(11,11,12,.5);font-weight:600}
.chip{margin-top:26px;display:flex;align-items:center;gap:9px;background:rgba(11,11,12,.06);border-radius:100px;padding:12px 22px;font-size:18px;font-weight:700;max-width:100%}
.card.gold .chip{background:rgba(255,255,255,.55)}
.chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chip small{font-weight:600;opacity:.55}
.perks{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:30px;padding:22px 0;border-top:1px solid rgba(11,11,12,.09);border-bottom:1px solid rgba(11,11,12,.09)}
.perks div{display:flex;flex-direction:column;gap:4px;padding-left:20px;position:relative}
.perks div:before{content:'';position:absolute;left:0;top:5px;width:9px;height:9px;border-radius:50%;background:${accent};box-shadow:0 0 0 5px ${accent}22}
.perks b{font-size:16px;font-weight:800;letter-spacing:-.2px}
.perks span{font-size:12.5px;color:rgba(11,11,12,.55);line-height:1.45}
.steps{display:grid;grid-template-columns:1fr 1fr;gap:14px 28px;margin-top:28px}
.steps li{list-style:none;display:flex;gap:16px;align-items:center;font-size:19px;line-height:1.4;font-weight:600;color:rgba(11,11,12,.8);padding:16px 18px;background:rgba(255,255,255,.6);border:1px solid rgba(11,11,12,.08);border-radius:18px}
.steps .n{flex:0 0 34px;height:34px;border-radius:50%;background:#0B0B0C;color:${accent};display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:800}
footer{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;padding-top:26px;border-top:1.5px solid rgba(11,11,12,.14);margin-top:26px}
.note{font-size:15px;color:rgba(11,11,12,.55);line-height:1.6;max-width:540px}
.url{font-size:19px;font-weight:800;letter-spacing:-.2px;text-align:right;max-width:560px;overflow-wrap:anywhere}
.url small{display:block;font-size:11px;font-weight:700;letter-spacing:3px;color:rgba(11,11,12,.4);margin-bottom:7px;text-transform:uppercase}
.logo{position:absolute;right:68px;top:0;height:44px;width:44px;object-fit:contain;border-radius:12px;background:#fff;padding:4px;border:1px solid rgba(11,11,12,.08)}
</style></head><body><div class="page">
<header>
  <div class="brand">${escapeHtml(parts.name)} <b>${parts.fixed}</b></div>
  ${logoSrc}
  <div class="studio">${escapeHtml(q.studioTitle)}<br>${escapeHtml(q.studioSubtitle)}</div>
</header>
<main>
  <div class="hero">
    <div class="eyebrow">${escapeHtml(q.eyebrow)}</div>
    <h1>${escapeHtml(title)}</h1>
    <p class="lead">${escapeHtml(q.subtitle || 'Kết nối Wi-Fi và quét mã để gửi ảnh cho tiệm. Ảnh được giữ nguyên chất lượng gốc.')}</p>
  </div>
  <div class="cards">
    <section class="card">
      <div class="step">BƯỚC 01</div>
      <h2>Kết nối Wi-Fi</h2>
      <div class="sub">Quét bằng Camera điện thoại</div>
      <div class="qr">${wifiQrPlaceholder(data)}</div>
      <div class="chip"><small>Wi-Fi</small><span>${wifiConfigured ? escapeHtml(q.ssid) : 'Chưa thiết lập'}</span></div>
    </section>
    <section class="card gold">
      <div class="step">BƯỚC 02</div>
      <h2>Truy cập trang gửi ảnh</h2>
      <div class="sub">Quét hoặc mở đường dẫn bên dưới</div>
      <div class="qr">${accessQrImg(data)}</div>
      <div class="chip"><small>Trang</small><span>${escapeHtml(accessUrl)}</span></div>
    </section>
  </div>
  <div class="perks">
    ${q.perks
      .map((perk) => `<div><b>${escapeHtml(perk.title)}</b><span>${escapeHtml(perk.text)}</span></div>`)
      .join('')}
  </div>
  <ul class="steps">${instructions}</ul>
</main>
<footer>
  <div class="note">${escapeHtml(q.footerNote).replace(/\n/g, '<br>')}</div>
  <div class="url"><small>${escapeHtml(q.accessLabel)}</small>${escapeHtml(accessUrl)}</div>
</footer>
</div></body></html>`;
}

function wifiQrPlaceholder(data: PosterData): string {
  const ssid = data.settings.qr.ssid.trim();
  if (!ssid) return '<div class="empty">Chưa thiết lập<br>Wi-Fi cho mã QR</div>';
  // The QR is injected by getPosterHtmlAsync; keep a marker for synchronous callers.
  return `<img src="{{WIFI_QR}}" alt="QR Wi-Fi">`;
}

function accessQrImg(data: PosterData): string {
  return `<img src="{{ACCESS_QR}}" alt="QR trang gửi ảnh">`;
}

export async function buildPosterHtmlAsync(data: PosterData): Promise<string> {
  const payload = await getQrPayload(data.settings, data.accessUrl);
  let html = buildPosterHtml(data);
  html = html.replace('{{WIFI_QR}}', payload.wifiQr ?? '').replace('{{ACCESS_QR}}', payload.accessQr);
  return html;
}
