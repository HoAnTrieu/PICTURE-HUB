import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizePhone, formatPhone, maskPhone } from '../electron/shared/phone';
import { validateBrandName, makeBrand, brandParts, escapeHtml } from '../electron/shared/brand';
import { sanitizeFileName, safeJoin, dateFolder } from '../electron/shared/paths';
import { isAllowedClient, isLoopback, inCidr, prefixForAddress } from '../electron/main/net';
import { detectImageBuffer, finalizeFile, uniquePath } from '../electron/main/storage';

describe('phone normalisation', () => {
  test('accepts common Vietnamese formats', () => {
    for (const input of ['0901234567', '0901 234 567', '090.123.4567', '+84901234567', '84901234567', '0084901234567']) {
      const r = normalizePhone(input);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.phone).toBe('0901234567');
        expect(r.formatted).toBe('0901 234 567');
      }
    }
  });

  test('adds trunk zero for legacy 9 digit mobiles', () => {
    const r = normalizePhone('901234567');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.phone).toBe('0901234567');
  });

  test('rejects invalid values', () => {
    for (const input of ['', 'abc', '12345', '0901234567890123', '<script>']) {
      expect(normalizePhone(input).ok).toBe(false);
    }
  });

  test('masks personal number', () => {
    expect(maskPhone('0901234567')).toBe('0901***567');
    expect(formatPhone('0901234567')).toBe('0901 234 567');
  });
});

describe('brand', () => {
  test('defaults and trims', () => {
    expect(validateBrandName('   ').value).toBe('Photohub');
    expect(validateBrandName('  Hùng  ').value).toBe('Hùng');
    expect(validateBrandName(undefined).value).toBe('Photohub');
  });

  test('does not duplicate the fixed HUB suffix', () => {
    expect(validateBrandName('Hùng HUB').value).toBe('Hùng');
    expect(validateBrandName('Studio HUB').value).toBe('Studio');
    expect(validateBrandName('Photohub').value).toBe('Photohub');
    expect(makeBrand('Photohub').full).toBe('Photohub');
  });

  test('supports Vietnamese accents and safe punctuation', () => {
    const r = validateBrandName("Ánh Dương Studio & Co.");
    expect(r.ok).toBe(true);
    expect(makeBrand(r.value).full).toBe('Ánh Dương Studio & Co. HUB');
  });

  test('rejects HTML/XSS and overlong names', () => {
    expect(validateBrandName('<script>alert(1)</script>').ok).toBe(false);
    expect(validateBrandName('a'.repeat(30)).ok).toBe(false);
  });

  test('wordmark parts and html escaping', () => {
    expect(brandParts('Photohub')).toEqual({ name: 'Photo', fixed: 'hub' });
    expect(brandParts('Studio')).toEqual({ name: 'Studio', fixed: 'HUB' });
    expect(escapeHtml('<b>&"')).toBe('&lt;b&gt;&amp;&quot;');
  });
});

describe('file paths', () => {
  test('strips traversal and reserved names', () => {
    expect(sanitizeFileName('../../evil.jpg')).toBe('evil.jpg');
    expect(sanitizeFileName('..\\..\\evil.jpg')).toBe('evil.jpg');
    expect(sanitizeFileName('CON.txt')).toBe('_CON.txt');
    expect(sanitizeFileName('')).toBe('photo');
  });

  test('safeJoin blocks escape', () => {
    const root = path.join(os.tmpdir(), 'hh-root');
    expect(() => safeJoin(root, '..', 'secret')).toThrow();
    expect(safeJoin(root, '2026-01-01', 'a.jpg')).toContain('2026-01-01');
  });

  test('uniquePath never overwrites', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-unique-'));
    fs.writeFileSync(path.join(dir, 'a.jpg'), 'x');
    const next = await uniquePath(dir, 'a.jpg');
    expect(path.basename(next)).toBe('a-1.jpg');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('date folder helper', () => {
    const d = new Date(2026, 11, 7, 9, 5, 3);
    expect(dateFolder(d)).toBe('2026-12-07');
  });

  test('keeps every file of a submission in one stable folder', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-finalize-'));
    const created = new Date(2026, 11, 7, 23, 59, 30);
    const makePart = (name: string) => {
      const file = path.join(root, name);
      fs.writeFileSync(file, name);
      return file;
    };
    const base = {
      root,
      customerName: 'Nguyễn Văn An',
      customerPhone: '0901234567',
      submissionCode: 'HH0009',
      submissionCreatedAt: created,
    };
    const first = await finalizeFile(
      { ...base, tempPath: makePart('a.part'), originalName: 'a.jpg', receivedAt: new Date(2026, 11, 7, 23, 59, 31) },
      { ext: 'jpg', mime: 'image/jpeg' },
    );
    const second = await finalizeFile(
      { ...base, tempPath: makePart('b.part'), originalName: 'b.jpg', receivedAt: new Date(2026, 11, 8, 0, 0, 2) },
      { ext: 'jpg', mime: 'image/jpeg' },
    );
    expect(first.relPath.split('/').slice(0, -1)).toEqual(second.relPath.split('/').slice(0, -1));
    expect(first.relPath.split('/').at(-2)).toBe('HH0009');
    expect(first.relPath.startsWith('2026-12-07/')).toBe(true);
    expect(first.relPath).not.toMatch(/\d{6}_/);
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe('network access rules', () => {
  test('loopback and private networks only', () => {
    expect(isLoopback('::ffff:127.0.0.1')).toBe(true);
    expect(isAllowedClient('127.0.0.1', [])).toBe(true);
    expect(isAllowedClient('192.168.1.20', [])).toBe(true);
    expect(isAllowedClient('10.1.2.3', [])).toBe(true);
    expect(isAllowedClient('8.8.8.8', [])).toBe(false);
    expect(isAllowedClient('100.64.0.5', [])).toBe(false);
  });

  test('custom CIDR allowlist is strict', () => {
    expect(isAllowedClient('192.168.1.5', ['10.0.0.0/8'])).toBe(false);
    expect(isAllowedClient('10.5.6.7', ['10.0.0.0/8'])).toBe(true);
    expect(inCidr('192.168.1.5', '192.168.1.0/24')).toBe(true);
    expect(prefixForAddress({ name: 'x', address: '192.168.1.31', netmask: '255.255.255.0', cidr: '24' })).toBe('192.168.1.0/24');
  });
});

describe('image sniffing', () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  test('detects supported images and rejects others', () => {
    expect(detectImageBuffer(png)?.ext).toBe('png');
    expect(detectImageBuffer(Buffer.from('MZ\x90\x00executable'))).toBeNull();
    expect(detectImageBuffer(Buffer.from('hello world, not an image'))).toBeNull();
    const heic = Buffer.concat([
      Buffer.from([0, 0, 0, 24]),
      Buffer.from('ftypheic', 'ascii'),
      Buffer.alloc(20),
    ]);
    expect(detectImageBuffer(heic)?.ext).toBe('heic');
  });
});
