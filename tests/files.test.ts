import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detectImageBuffer, validateImageFile } from '../electron/main/storage';
import {
  fileExtension,
  isAcceptedImageExt,
  isAcceptedImageName,
  isAcceptedMime,
} from '../electron/shared/imageTypes';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
});

function tempFile(bytes: Buffer): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-img-'));
  dirs.push(dir);
  const file = path.join(dir, 'sample.bin');
  fs.writeFileSync(file, bytes);
  return file;
}

const validPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const heicHeader = Buffer.from('0000001866747970686569636d69663100000000', 'hex');

describe('one shared image allowlist', () => {
  test('accepts supported extensions and rejects risky ones', () => {
    for (const name of ['a.JPG', 'b.jpeg', 'c.png', 'd.heic', 'e.HEIF', 'f.webp', 'g.gif', 'h.bmp', 'i.tif', 'j.tiff', 'k.avif']) {
      expect(isAcceptedImageName(name)).toBe(true);
      expect(isAcceptedImageExt(fileExtension(name))).toBe(true);
    }
    for (const name of ['a.ico', 'a.svg', 'a.pdf', 'a.exe', 'a.mp4', 'a.docx', 'noext']) {
      expect(isAcceptedImageName(name)).toBe(false);
    }
    expect(isAcceptedMime('image/jpeg')).toBe(true);
    expect(isAcceptedMime('image/heic')).toBe(true);
    expect(isAcceptedMime('image/x-icon')).toBe(false);
    expect(isAcceptedMime('image/svg+xml')).toBe(false);
    expect(isAcceptedMime('application/pdf')).toBe(false);
  });

  test('magic bytes win over a fake extension (ICO/SVG/PDF/EXE)', () => {
    const ico = Buffer.from('0000010001002020', 'hex');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const pdf = Buffer.from('%PDF-1.7\n');
    const exe = Buffer.from('MZ\x90\x00fake executable');
    for (const bytes of [ico, svg, pdf, exe, Buffer.alloc(0)]) {
      expect(detectImageBuffer(bytes)).toBeNull();
    }
  });

  test('validates real content and rejects truncated images', async () => {
    const good = tempFile(validPng);
    const detected = detectImageBuffer(validPng)!;
    expect(detected.ext).toBe('png');
    expect(await validateImageFile(good, detected)).toBe(true);

    const truncated = Buffer.concat([validPng.subarray(0, 8), Buffer.alloc(40, 0x41)]);
    const bad = tempFile(truncated);
    const badDetected = detectImageBuffer(truncated)!;
    expect(badDetected.ext).toBe('png');
    expect(await validateImageFile(bad, badDetected)).toBe(false);
  });

  test('accepts a HEIC ISO-BMFF header and zero-byte files are rejected', () => {
    const detected = detectImageBuffer(heicHeader);
    expect(detected?.ext).toBe('heic');
    expect(isAcceptedImageExt(detected!.ext)).toBe(true);
    expect(detectImageBuffer(Buffer.alloc(0))).toBeNull();
  });
});
