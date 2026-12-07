import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { X509Certificate } from 'node:crypto';
import * as acme from 'acme-client';
import selfsigned from 'selfsigned';
import type { Db } from './db';
import type { Logger } from './logger';
import type { SettingsStore } from './settings';
import { lanAddresses } from './net';
import type { HttpsStatus } from '../shared/types';

interface CertMeta {
  mode: 'selfsigned' | 'acme';
  domain: string;
  issuedAt: string;
  expiresAt: string;
}

interface ManualChallenge {
  fqdn: string;
  value: string;
  domain: string;
  resolve: () => void;
  reject: (err: Error) => void;
}

const CERT_DIR = 'certs';

export class CertManager extends EventEmitter {
  private readonly dir: string;
  private readonly metaFile: string;
  private keyPem: string | null = null;
  private certPem: string | null = null;
  private meta: CertMeta | null = null;
  private issuing = false;
  private lastError: string | null = null;
  private manual: ManualChallenge | null = null;
  private manualTimer: NodeJS.Timeout | null = null;

  constructor(
    userData: string,
    private readonly db: Db,
    private readonly settings: SettingsStore,
    private readonly logger: Logger,
  ) {
    super();
    this.dir = path.join(userData, CERT_DIR);
    this.metaFile = path.join(this.dir, 'meta.json');
  }

  get tls(): { key: string; cert: string } | null {
    return this.keyPem && this.certPem ? { key: this.keyPem, cert: this.certPem } : null;
  }

  async init() {
    await fsp.mkdir(this.dir, { recursive: true });
    await this.loadExisting();
    if (!this.tls) {
      await this.generateSelfSigned();
    }
    this.emit('changed');
  }

  private async loadExisting() {
    try {
      const meta = JSON.parse(await fsp.readFile(this.metaFile, 'utf8')) as CertMeta;
      const key = await fsp.readFile(path.join(this.dir, 'key.pem'), 'utf8');
      const cert = await fsp.readFile(path.join(this.dir, 'cert.pem'), 'utf8');
      const parsed = new X509Certificate(cert);
      const expiresAt = new Date(parsed.validTo).toISOString();
      this.keyPem = key;
      this.certPem = cert;
      this.meta = { ...meta, expiresAt };
      this.logger.info('https', `Đã nạp chứng chỉ ${meta.mode} cho ${meta.domain || 'LAN IP'}`);
    } catch {
      this.keyPem = null;
      this.certPem = null;
      this.meta = null;
    }
  }

  private async writeCert(mode: 'selfsigned' | 'acme', domain: string, key: string, cert: string) {
    const parsed = new X509Certificate(cert);
    const meta: CertMeta = {
      mode,
      domain,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(parsed.validTo).toISOString(),
    };
    await fsp.mkdir(this.dir, { recursive: true });
    await fsp.writeFile(path.join(this.dir, 'key.pem'), key, { mode: 0o600 });
    await fsp.writeFile(path.join(this.dir, 'cert.pem'), cert);
    await fsp.writeFile(this.metaFile, JSON.stringify(meta, null, 2));
    this.keyPem = key;
    this.certPem = cert;
    this.meta = meta;
    this.settings.updateQuiet({
      https: {
        lastIssuedAt: meta.issuedAt,
        expiresAt: meta.expiresAt,
      },
    });
    this.emit('changed');
  }

  async ensure() {
    const cfg = this.settings.get().https;
    const domain = cfg.domain || '';
    const meta = this.meta;
    const days = this.daysLeft();
    const selfSignedMode = cfg.mode === 'selfsigned' || !domain;
    if (selfSignedMode) {
      const matches = !!this.tls && meta?.mode === 'selfsigned' && meta.domain === domain;
      if (!matches) await this.generateSelfSigned();
      return;
    }
    const valid = !!this.tls && !!meta && meta.mode === 'acme' && meta.domain === domain && days !== null && days > 0;
    if (valid) return;
    // Keep serving a matching self-signed certificate while ACME is pending.
    // Certificate issuance itself is explicit (settings button) or performed
    // by the scheduler, so a save cannot race a user-triggered request.
    if (!this.tls || meta?.mode !== 'selfsigned' || meta.domain !== domain) {
      await this.generateSelfSigned();
    }
  }

  async generateSelfSigned() {
    const cfg = this.settings.get().https;
    const ips = lanAddresses().map((x) => x.address);
    const altNames: { type: number; value?: string; ip?: string }[] = [
      { type: 2, value: 'localhost' },
      { type: 7, ip: '127.0.0.1' },
      ...ips.map((ip) => ({ type: 7, ip })),
    ];
    if (cfg.domain) altNames.unshift({ type: 2, value: cfg.domain });
    const attrs = [{ name: 'commonName', value: cfg.domain || 'PhotoHub Local' }];
    const pems = selfsigned.generate(attrs, {
      days: 365,
      keySize: 2048,
      algorithm: 'sha256',
      extensions: [{ name: 'subjectAltName', altNames }],
    });
    await this.writeCert('selfsigned', cfg.domain || '', pems.private, pems.cert);
    this.logger.info('https', 'Đã tạo chứng chỉ tự ký cho phát triển nội bộ');
  }

  daysLeft(): number | null {
    if (!this.certPem) return null;
    try {
      const cert = new X509Certificate(this.certPem);
      return Math.floor((new Date(cert.validTo).getTime() - Date.now()) / 86400000);
    } catch {
      return null;
    }
  }

  isSecure(): boolean {
    const cfg = this.settings.get().https;
    return this.meta?.mode === 'acme' && !!cfg.domain && this.meta.domain === cfg.domain && this.daysLeft() !== null && this.daysLeft()! > 0;
  }

  status(): HttpsStatus {
    const cfg = this.settings.get().https;
    return {
      mode: this.meta?.mode ?? cfg.mode,
      domain: this.meta?.domain || null,
      expiresAt: this.meta?.expiresAt ?? null,
      daysLeft: this.daysLeft(),
      secure: this.isSecure(),
      running: !!this.tls,
      error: this.lastError,
      issuing: this.issuing,
      pendingManual: this.manual
        ? { fqdn: this.manual.fqdn, value: this.manual.value, domain: this.manual.domain }
        : null,
      accessUrls: [],
    };
  }

  private cfHeaders(token: string) {
    return { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  }

  private async cfRequest<T>(token: string, method: string, url: string, body?: unknown): Promise<T> {
    const res = await fetch(`https://api.cloudflare.com/client/v4${url}`, {
      method,
      headers: this.cfHeaders(token),
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as { success: boolean; errors?: { message: string }[]; result: T };
    if (!res.ok || !json.success) {
      throw new Error(`Cloudflare: ${json.errors?.map((e) => e.message).join(', ') || res.statusText}`);
    }
    return json.result;
  }

  private async cfZone(token: string, domain: string): Promise<string> {
    const parts = domain.split('.');
    for (let i = 0; i < parts.length - 1; i++) {
      const candidate = parts.slice(i).join('.');
      const zones = await this.cfRequest<{ id: string; name: string }[]>(token, 'GET', `/zones?name=${encodeURIComponent(candidate)}`);
      if (zones.length) return zones[0].id;
    }
    throw new Error('Không tìm thấy zone Cloudflare cho tên miền này. Kiểm tra domain và quyền của API token.');
  }

  async issueAcme(manual: boolean): Promise<HttpsStatus> {
    if (this.issuing) throw new Error('Đang cấp chứng chỉ, vui lòng chờ.');
    const cfg = this.settings.get().https;
    if (!cfg.domain) throw new Error('Chưa nhập tên miền.');
    if (cfg.mode !== 'acme') throw new Error('Hãy chọn chế độ Let\'s Encrypt.');
    if (!manual && cfg.provider === 'cloudflare' && !cfg.cloudflareToken) {
      throw new Error('Chưa nhập Cloudflare API token.');
    }
    this.issuing = true;
    this.lastError = null;
    this.emit('status');
    try {
      const accountKeyFile = path.join(this.dir, 'account.key');
      let accountKey: Buffer;
      if (fs.existsSync(accountKeyFile)) {
        accountKey = await fsp.readFile(accountKeyFile);
      } else {
        accountKey = await acme.crypto.createPrivateKey();
        await fsp.writeFile(accountKeyFile, accountKey, { mode: 0o600 });
      }
      const client = new acme.Client({
        directoryUrl: cfg.staging ? acme.directory.letsencrypt.staging : acme.directory.letsencrypt.production,
        accountKey,
      });
      const [key, csr] = await acme.crypto.createCsr({ commonName: cfg.domain });
      const token = cfg.cloudflareToken;
      const domain = cfg.domain;
      const records = new Map<string, string>();

      const challengeCreateFn = async (_authz: unknown, _challenge: unknown, keyAuthorization: string) => {
        const fqdn = `_acme-challenge.${domain}`;
        if (manual) {
          await new Promise<void>((resolve, reject) => {
            this.manual = { fqdn, value: keyAuthorization, domain, resolve, reject };
            this.manualTimer = setTimeout(() => {
              this.manualTimer = null;
              this.manual = null;
              reject(new Error('Hết thời gian chờ xác minh DNS (15 phút). Vui lòng thử lại.'));
              this.emit('status');
            }, 15 * 60 * 1000);
            this.emit('status');
          });
          if (this.manualTimer) clearTimeout(this.manualTimer);
          this.manualTimer = null;
          this.manual = null;
          this.emit('status');
          return;
        }
        const zone = await this.cfZone(token, domain);
        const record = await this.cfRequest<{ id: string }>(token, 'POST', `/zones/${zone}/dns_records`, {
          type: 'TXT',
          name: fqdn,
          content: keyAuthorization,
          ttl: 60,
        });
        records.set(keyAuthorization, record.id);
        this.logger.info('https', `Đã tạo bản ghi TXT ${fqdn}`);
        await new Promise((r) => setTimeout(r, 2500));
      };
      const challengeRemoveFn = async () => {
        if (manual) return;
        for (const [value, id] of records) {
          try {
            const zone = await this.cfZone(token, domain);
            await this.cfRequest(token, 'DELETE', `/zones/${zone}/dns_records/${id}`);
            records.delete(value);
          } catch (err) {
            this.logger.warn('https', `Không xoá được TXT: ${(err as Error).message}`);
          }
        }
      };

      this.logger.info('https', `Bắt đầu cấp chứng chỉ ACME cho ${cfg.domain}`);
      const cert = await client.auto({
        csr,
        email: cfg.email || undefined,
        termsOfServiceAgreed: true,
        challengePriority: ['dns-01'],
        challengeCreateFn,
        challengeRemoveFn,
      });
      await this.writeCert('acme', cfg.domain, key.toString(), cert.toString());
      this.lastError = null;
      this.logger.info('https', `Đã cấp chứng chỉ cho ${cfg.domain}`);
      this.emit('changed');
      return this.status();
    } catch (err) {
      const message = (err as Error).message || 'Không cấp được chứng chỉ.';
      this.lastError = message;
      this.logger.error('https', `ACME lỗi: ${message}`);
      this.emit('status');
      throw new Error(message);
    } finally {
      this.issuing = false;
      this.emit('status');
    }
  }

  verifyManual() {
    if (!this.manual) throw new Error('Không có yêu cầu xác minh nào đang chờ.');
    if (this.manualTimer) clearTimeout(this.manualTimer);
    this.manualTimer = null;
    this.manual.resolve();
  }

  cancelManual() {
    if (!this.manual) return;
    if (this.manualTimer) clearTimeout(this.manualTimer);
    this.manualTimer = null;
    this.manual.reject(new Error('Đã huỷ yêu cầu cấp chứng chỉ.'));
    this.manual = null;
    this.emit('status');
  }

  async autoRenew(): Promise<void> {
    const cfg = this.settings.get().https;
    if (!cfg.autoRenew || cfg.mode !== 'acme') return;
    if (cfg.provider !== 'cloudflare' || !cfg.cloudflareToken) return;
    const days = this.daysLeft();
    if (days !== null && days > 21 && this.meta?.mode === 'acme' && this.meta.domain === cfg.domain) return;
    try {
      await this.issueAcme(false);
    } catch (err) {
      this.logger.warn('https', `Gia hạn tự động thất bại: ${(err as Error).message}`);
      this.db.log('https.renew_failed', (err as Error).message);
    }
  }
}
