import pngToIco from 'png-to-ico';
import fs from 'node:fs';

const sizes = [16, 24, 32, 48, 64, 128, 256];
const files = sizes.map((s) => `electron/assets/icon-${s}.png`);
const ico = await pngToIco(files);
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/icon.ico', ico);
console.log(`icon.ico written (${ico.length} bytes)`);
