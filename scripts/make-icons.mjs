import sharp from 'sharp';
import fs from 'node:fs';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFD15C"/>
      <stop offset="0.55" stop-color="#F5C242"/>
      <stop offset="1" stop-color="#D9A21A"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" rx="228" fill="#0B0B0C"/>
  <rect x="44" y="44" width="936" height="936" rx="196" fill="none" stroke="#F5C242" stroke-opacity="0.18" stroke-width="6"/>
  <circle cx="512" cy="512" r="330" fill="none" stroke="#F5C242" stroke-opacity="0.10" stroke-width="4"/>
  <g fill="url(#g)">
    <rect x="294" y="300" width="112" height="424" rx="56"/>
    <rect x="618" y="300" width="112" height="424" rx="56"/>
    <rect x="376" y="456" width="272" height="112" rx="56"/>
  </g>
  <circle cx="766" cy="262" r="32" fill="#F5C242"/>
</svg>`;

const out = 'electron/assets';
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync('build', { recursive: true });

for (const size of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) {
  const file = `${out}/icon-${size}.png`;
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(file);
}
await sharp(Buffer.from(svg)).resize(64, 64).png().toFile(`${out}/tray.png`);
await sharp(Buffer.from(svg)).resize(1024, 1024).png().toFile('build/icon.png');
console.log('icons generated');
