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
import type { SecretStore } from './secrets';
import type { DuckDnsService } from './duckdns';
import type { DnsCheckResult } from './duckdns';
import type { HttpsStatus } from '../shared/types';
import { parseDuckDomain } from '../shared/duckdns';
import { lanAddresses, primaryLanIp } from './net';

interface CertMeta {
  mode: 'selfsigned' | 'acme';
  domain: string;
  issuedAt: string;
  expiresAt: string;
  staging?: boolean;
}

interface ManualChallenge {
  fqdn: string;
  value: string;
  domain: string;
  resolve: () => void;
  reject: (err: Error) => void;
}

export interface HttpsProgress {
  step: 'dns' | 'staging' | 'production' | 'installed' | 'error';
  message: string;
  percent: number;
}

const CERT_DIR = 'certs';

/** Let's Encrypt staging certificates are intentionally untrusted. */
export function isStagingIssuer(issuer: string): boolean {
  return /staging|fake le/i.test(String(issuer ?? ''));
}

function certLooksStaging(certPem: string): boolean {
  try {
    return isStagingIssuer(new X509Certificate(certPem).issuer);
  } catch {
    return false;
  }
}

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
  private renewTimer: NodeJS.Timeout | null = null;
  private renewAttempt = 0;

  constructor(
    userData: string,
    private readonly db: Db,
    private readonly settings: SettingsStore,
    private readonly logger: Logger,
    private readonly secrets: SecretStore,
    private readonly duck: DuckDnsService,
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
    const cfg = this.settings.get().https;
    if (cfg.mode === 'acme' && cfg.staging && !this.isSecure()) {
      // Staging is a one-off verification switch, never a persistent runtime
      // setting. An old staging cert must not block a later production issue.
      this.settings.updateQuiet({ https: { staging: false } });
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
      const staging = certLooksStaging(cert);
      this.meta = { ...meta, expiresAt, staging: meta.staging === true || staging };
      if (staging) {
        this.logger.warn('https', 'Chứng chỉ hiện tại là Let\'s Encrypt STAGING, không được iPhone tin cậy; cần cấp chứng chỉ thật.');
        // A staging cert must never make the next attempt "staging only" again.
        this.settings.updateQuiet({ https: { staging: false } });
      }
      this.logger.info('https', `Đã nạp chứng chỉ ${meta.mode} cho ${meta.domain || 'LAN IP'}`);
    } catch {
      this.keyPem = null;
      this.certPem = null;
      this.meta = null;
    }
  }

  private async writeCert(mode: 'selfsigned' | 'acme', domain: string, key: string, cert: string, staging = false) {
    const parsed = new X509Certificate(cert);
    const meta: CertMeta = {
      mode,
      domain,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(parsed.validTo).toISOString(),
      staging,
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
    const valid = !!this.tls && !!meta && meta.mode === 'acme' && !meta.staging && meta.domain === domain && days !== null && days > 0;
    if (valid) return;
    // Keep serving a matching self-signed certificate while ACME is pending.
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
    return (
      this.meta?.mode === 'acme' &&
      !this.meta.staging &&
      !!cfg.domain &&
      this.meta.domain === cfg.domain &&
      this.daysLeft() !== null &&
      this.daysLeft()! > 0
    );
  }

  status(): HttpsStatus {
    const cfg = this.settings.get().https;
    return {
      mode: this.meta?.mode ?? cfg.mode,
      domain: this.meta?.domain || null,
      provider: cfg.provider,
      duckdnsConfigured: this.secrets.hasDuckdnsToken(),
      expiresAt: this.meta?.expiresAt ?? null,
      daysLeft: this.daysLeft(),
      secure: this.isSecure(),
      running: !!this.tls,
      error: this.lastError,
      issuing: this.issuing,
      staging: this.meta?.staging === true,
      pendingManual: this.manual
        ? { fqdn: this.manual.fqdn, value: this.manual.value, domain: this.manual.domain }
        : null,
      accessUrls: [],
    };
  }

  setDuckdnsToken(token: string | null): HttpsStatus {
    this.secrets.setDuckdnsToken(token);
    this.logger.info('https', token ? 'Đã lưu token DuckDNS (mã hóa).' : 'Đã xoá token DuckDNS.');
    const status = this.status();
    this.emit('status');
    return status;
  }

  /** Updates the DuckDNS A record to the current/chosen LAN address. */
  async updateARecord(): Promise<boolean> {
    const cfg = this.settings.get().https;
    if (cfg.provider !== 'duckdns') return false;
    const parsed = parseDuckDomain(cfg.domain);
    const token = this.secrets.getDuckdnsToken();
    const ip = cfg.lanIp || primaryLanIp();
    if (!parsed || !token || !ip) return false;
    try {
      await this.duck.setAddress(parsed.full, token, ip);
      this.lastError = null;
      return true;
    } catch (err) {
      this.lastError = (err as Error).message;
      this.logger.warn('https', `Cập nhật DuckDNS thất bại: ${this.lastError}`);
      this.db.log('https.dns_failed', this.lastError, { domain: parsed.full });
      this.emit('status');
      return false;
    }
  }

  private progress(step: HttpsProgress['step'], message: string, percent: number) {
    this.emit('progress', { step, message, percent } satisfies HttpsProgress);
  }

  private async runAcme(options: { manual: boolean; staging: boolean; install: boolean }): Promise<void> {
    const cfg = this.settings.get().https;
    const domain = cfg.domain;
    if (!domain) throw new Error('Chưa nhập tên miền.');
    const parsed = parseDuckDomain(domain);
    const token = this.secrets.getDuckdnsToken();
    if (!options.manual && cfg.provider === 'duckdns' && (!parsed || !token)) {
      throw new Error('Chưa cấu hình DuckDNS. Hãy mở Trợ lý tên miền để nhập token.');
    }

    const accountKeyFile = path.join(this.dir, 'account.key');
    let accountKey: Buffer;
    if (fs.existsSync(accountKeyFile)) {
      accountKey = await fsp.readFile(accountKeyFile);
    } else {
      accountKey = await acme.crypto.createPrivateKey();
      await fsp.writeFile(accountKeyFile, accountKey, { mode: 0o600 });
    }
    const client = new acme.Client({
      directoryUrl: options.staging ? acme.directory.letsencrypt.staging : acme.directory.letsencrypt.production,
      accountKey,
    });
    const [key, csr] = await acme.crypto.createCsr({ commonName: domain });

    const challengeCreateFn = async (_authz: unknown, _challenge: unknown, keyAuthorization: string) => {
      const fqdn = `_acme-challenge.${domain}`;
      if (options.manual) {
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
      if (!parsed || !token) throw new Error('Thiếu cấu hình DuckDNS.');
      this.progress('dns', `Đang ghi TXT cho ${fqdn}`, options.staging ? 35 : 55);
      await this.duck.setTxt(parsed.full, token, keyAuthorization);
      this.progress('dns', 'Đang chờ DNS lan truyền…', options.staging ? 45 : 65);
      await this.duck.waitForTxt(parsed.full, keyAuthorization);
    };

    const challengeRemoveFn = async () => {
      // DuckDNS has one shared TXT slot. Clearing it also clears the A record
      // in its API, so keep the (harmless) ACME value until the next renewal.
    };

    this.logger.info('https', `Bắt đầu cấp chứng chỉ ACME ${options.staging ? 'staging' : 'production'} cho ${domain}`);
    const cert = await client.auto({
      csr,
      email: cfg.email || undefined,
      termsOfServiceAgreed: true,
      challengePriority: ['dns-01'],
      challengeCreateFn,
      challengeRemoveFn,
      // We already verified the TXT through public DNS, avoiding a local
      // resolver cache causing a false negative.
      skipChallengeVerification: true,
    });

    if (!options.install) {
      this.logger.info('https', 'Chứng chỉ thử (staging) đã xác minh; không cài vào máy chủ.');
      return;
    }
    await this.writeCert('acme', domain, key.toString(), cert.toString(), false);
    this.lastError = null;
    this.renewAttempt = 0;
    this.logger.info('https', `Đã cấp chứng chỉ cho ${domain}`);
    this.progress('installed', 'Đã cài chứng chỉ và bật HTTPS.', 100);
    this.emit('changed');
  }

  async issueAcme(manual: boolean): Promise<HttpsStatus> {
    if (this.issuing) throw new Error('Đang cấp chứng chỉ, vui lòng chờ.');
    const cfg = this.settings.get().https;
    if (!cfg.domain) throw new Error('Chưa nhập tên miền.');
    if (cfg.mode !== 'acme') throw new Error('Hãy chọn chế độ Let\'s Encrypt.');
    this.issuing = true;
    this.lastError = null;
    this.emit('status');
    try {
      await this.runAcme({ manual, staging: cfg.staging, install: !cfg.staging });
      if (cfg.staging) {
        this.lastError = 'Đã kiểm tra bằng staging. Tắt “Dùng môi trường thử” rồi cấp lại để nhận chứng chỉ thật.';
        this.progress('installed', this.lastError, 100);
      }
      return this.status();
    } catch (err) {
      const message = (err as Error).message || 'Không cấp được chứng chỉ.';
      this.lastError = message;
      this.logger.error('https', `ACME lỗi: ${message}`);
      this.progress('error', message, 100);
      this.emit('status');
      throw new Error(message);
    } finally {
      this.issuing = false;
      this.emit('status');
    }
  }

  /**
   * Wizard flow: verify with Let's Encrypt staging, then obtain and install the
   * production certificate. Staging is never installed, so customers never see
   * an untrusted certificate.
   */
  async issueWithStaging(): Promise<HttpsStatus> {
    if (this.issuing) throw new Error('Đang cấp chứng chỉ, vui lòng chờ.');
    const cfg = this.settings.get().https;
    if (!cfg.domain) throw new Error('Chưa nhập tên miền.');
    if (cfg.mode !== 'acme') throw new Error('Hãy chọn chế độ Let\'s Encrypt.');
    if (cfg.provider !== 'duckdns' || !this.secrets.hasDuckdnsToken()) {
      throw new Error('Chưa lưu token DuckDNS.');
    }
    this.issuing = true;
    this.lastError = null;
    this.emit('status');
    try {
      this.progress('staging', 'Đang kiểm tra bằng Let\'s Encrypt staging…', 10);
      await this.runAcme({ manual: false, staging: true, install: false });
      this.progress('production', 'Staging đạt. Đang xin chứng chỉ thật…', 60);
      await this.runAcme({ manual: false, staging: false, install: true });
      return this.status();
    } catch (err) {
      const message = (err as Error).message || 'Không cấp được chứng chỉ.';
      this.lastError = message;
      this.logger.error('https', `Thiết lập HTTPS lỗi: ${message}`);
      this.progress('error', message, 100);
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

  /** Checks that the configured domain points at the current LAN address. */
  async verifyDns(): Promise<DnsCheckResult | null> {
    const cfg = this.settings.get().https;
    if (cfg.mode !== 'acme' || !cfg.domain) return null;
    const ip = cfg.lanIp || primaryLanIp();
    if (!ip) return null;
    try {
      return await this.duck.checkDns(cfg.domain, ip);
    } catch {
      return null;
    }
  }

  async autoRenew(): Promise<void> {
    const cfg = this.settings.get().https;
    if (!cfg.autoRenew || cfg.mode !== 'acme') return;
    if (cfg.provider !== 'duckdns' || !this.secrets.hasDuckdnsToken()) return;
    await this.updateARecord().catch(() => undefined);
    const days = this.daysLeft();
    if (days !== null && days > 21 && this.meta?.mode === 'acme' && !this.meta.staging && this.meta.domain === cfg.domain) return;
    if (this.issuing) return;
    try {
      await this.issueAcme(false);
    } catch (err) {
      this.logger.warn('https', `Gia hạn tự động thất bại: ${(err as Error).message}`);
      this.db.log('https.renew_failed', (err as Error).message, { domain: cfg.domain });
      this.scheduleRenewRetry();
    }
  }

  private scheduleRenewRetry() {
    if (this.renewTimer) return;
    this.renewAttempt = Math.min(this.renewAttempt + 1, 5);
    const delay = Math.min(60 * 60 * 1000 * 2 ** (this.renewAttempt - 1), 24 * 60 * 60 * 1000);
    this.logger.warn('https', `Thử gia hạn lại sau ${Math.round(delay / 60000)} phút.`);
    this.renewTimer = setTimeout(() => {
      this.renewTimer = null;
      void this.autoRenew();
    }, delay);
    this.renewTimer.unref?.();
  }

  dispose() {
    if (this.renewTimer) clearTimeout(this.renewTimer);
    this.renewTimer = null;
    if (this.manualTimer) clearTimeout(this.manualTimer);
    this.manualTimer = null;
  }
}
