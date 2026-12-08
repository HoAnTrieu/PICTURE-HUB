import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Db } from '../electron/main/db';
import { Logger } from '../electron/main/logger';
import { SecretStore } from '../electron/main/secrets';
import { DuckDnsService } from '../electron/main/duckdns';
import { isStagingIssuer } from '../electron/main/https';
import {
  buildDuckUpdateUrl,
  isPrivateIPv4,
  isValidDuckToken,
  parseDuckDomain,
  parseDuckResponse,
} from '../electron/shared/duckdns';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
    } catch {
      /* ignore */
    }
  }
});

function tempDir(prefix: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

describe('DuckDNS helpers', () => {
  test('normalises subdomains and builds an encoded update URL', () => {
    expect(parseDuckDomain('TiemCuaBan.duckdns.org')?.sub).toBe('tiemcuaBan'.toLowerCase());
    expect(parseDuckDomain('https://tiemcuaban.duckdns.org:8443/path')?.full).toBe('tiemcuaban.duckdns.org');
    expect(parseDuckDomain('tiem-cua-ban.duckdns.org')?.sub).toBe('tiem-cua-ban');
    expect(parseDuckDomain('bad.example.com')).toBeNull();
    expect(parseDuckDomain('a.b.duckdns.org')).toBeNull();
    expect(parseDuckDomain('-bad.duckdns.org')).toBeNull();

    const url = new URL(buildDuckUpdateUrl('tiemcuaban', 'secret-token', { ip: '192.168.1.5', txt: 'abc_123' }));
    expect(url.hostname).toBe('www.duckdns.org');
    expect(url.searchParams.get('domains')).toBe('tiemcuaban');
    expect(url.searchParams.get('token')).toBe('secret-token');
    expect(url.searchParams.get('ip')).toBe('192.168.1.5');
    expect(url.searchParams.get('txt')).toBe('abc_123');
    expect(url.searchParams.get('verbose')).toBe('true');
  });

  test('parses OK/KO responses and validates private IPv4/tokens', () => {
    const ok = parseDuckResponse('OK\n192.168.1.5\nsometxt=challenge\nUPDATED');
    expect(ok).toEqual({ ok: true, ip: '192.168.1.5', txt: 'challenge', updated: true });
    expect(parseDuckResponse('KO').ok).toBe(false);
    expect(parseDuckResponse('').ok).toBe(false);
    for (const ip of ['192.168.1.5', '10.0.0.2', '172.16.4.3', '169.254.1.2']) expect(isPrivateIPv4(ip)).toBe(true);
    for (const ip of ['8.8.8.8', '127.0.0.1', '999.1.1.1', '']) expect(isPrivateIPv4(ip)).toBe(false);
    expect(isValidDuckToken('12345678-abcd')).toBe(true);
    expect(isValidDuckToken(' short ')).toBe(false);
    expect(isValidDuckToken('has space token')).toBe(false);
  });
});

describe('DuckDNS client and secret storage', () => {
  test('updates a record without ever logging the token', async () => {
    const dir = tempDir('hh-duck-');
    const logger = new Logger(path.join(dir, 'logs'));
    const calls: string[] = [];
    const duck = new DuckDnsService(logger, async (url) => {
      calls.push(String(url));
      return new Response('OK\n192.168.1.5\nUPDATED');
    });
    const result = await duck.setAddress('tiemcuaban.duckdns.org', 'very-secret-token', '192.168.1.5');
    expect(result.ip).toBe('192.168.1.5');
    expect(calls[0]).toContain('token=very-secret-token');
    const logs = logger.recent(50).map((x) => x.message).join('\n');
    expect(logs).not.toContain('very-secret-token');
    expect(logs).toContain('duckdns.org');
    logger.close();
  });

  test('maps KO and network failures to friendly errors', async () => {
    const dir = tempDir('hh-duck-err-');
    const logger = new Logger(path.join(dir, 'logs'));
    const ko = new DuckDnsService(logger, async () => new Response('KO'));
    await expect(ko.setAddress('tiemcuaban.duckdns.org', 'bad-token', '192.168.1.5')).rejects.toThrow('từ chối');
    const offline = new DuckDnsService(logger, async () => {
      throw new TypeError('fetch failed');
    });
    await expect(offline.setAddress('tiemcuaban.duckdns.org', 'bad-token', '192.168.1.5')).rejects.toThrow('Không kết nối');
    logger.close();
  });

  test('DPAPI-style codec stores only ciphertext', () => {    const dir = tempDir('hh-secret-');
    const db = new Db(path.join(dir, 'test.sqlite'));
    const codec = {
      available: () => true,
      encrypt: (value: string) => `enc:${Buffer.from(value).toString('base64')}`,
      decrypt: (value: string) => Buffer.from(value.replace(/^enc:/, ''), 'base64').toString(),
    };
    const secrets = new SecretStore(db, codec);
    expect(secrets.hasDuckdnsToken()).toBe(false);
    secrets.setDuckdnsToken('token-12345678');
    expect(secrets.getDuckdnsToken()).toBe('token-12345678');
    const raw = db.getSetting('app.secrets.v1') ?? '';
    expect(raw).toContain('enc:');
    expect(raw).not.toContain('token-12345678');
    secrets.setDuckdnsToken(null);
    expect(secrets.getDuckdnsToken()).toBeNull();
    db.close();
  });

  test('detects untrusted Let\'s Encrypt staging issuers', () => {
    expect(isStagingIssuer("CN=(STAGING) Dastardly Durum YR1\nO=Let's Encrypt")).toBe(true);
    expect(isStagingIssuer("CN=Fake LE Intermediate X1")).toBe(true);
    expect(isStagingIssuer("CN=E6\nO=Let's Encrypt")).toBe(false);
    expect(isStagingIssuer('CN=PhotoHub Local')).toBe(false);
  });
});
