import QRCode from 'qrcode';
import type { Logger } from './logger';
import type { SettingsStore } from './settings';
import type { SecretStore } from './secrets';
import type { DuckDnsService } from './duckdns';
import type { CertManager } from './https';
import type { ApiServer } from './server';
import { makeBrand } from '../shared/brand';
import { parseDuckDomain, isPrivateIPv4 } from '../shared/duckdns';
import type { HttpsStatus } from '../shared/types';
import type { WizardCheck, WizardInit, WizardSaveInput, DnsCheckView } from '../shared/wizard';
import { lanAddresses, primaryLanIp } from './net';

export class WizardService {
  constructor(
    private readonly settings: SettingsStore,
    private readonly secrets: SecretStore,
    private readonly duck: DuckDnsService,
    private readonly certs: CertManager,
    private readonly server: ApiServer,
    private readonly logger: Logger,
  ) {}

  private accessUrl(domain: string): string {
    return this.server.accessUrls[0] ?? `https://${domain}:${this.settings.get().network.port}`;
  }

  private interfaces() {
    return lanAddresses().map((x) => ({
      name: x.name,
      address: x.address,
      cidr: x.cidr,
      recommended: /wi-?fi|wlan|wireless|local area connection/i.test(x.name),
    }));
  }

  init(): WizardInit {
    const cfg = this.settings.get();
    const domain = cfg.https.domain;
    const https: HttpsStatus = {
      ...this.certs.status(),
      accessUrls: this.server.accessUrls,
    };
    return {
      brand: makeBrand(cfg.brand.name),
      theme: cfg.appearance.theme === 'dark' ? 'dark' : 'light',
      domain,
      provider: cfg.https.provider,
      selectedIp: cfg.https.lanIp || primaryLanIp() || '',
      interfaces: this.interfaces(),
      https,
      accessUrl: domain ? this.accessUrl(domain) : '',
      tokenSaved: this.secrets.hasDuckdnsToken(),
      paired: true,
    };
  }

  private resolve(input: { subdomain: string; token?: string; ip: string }) {
    const raw = String(input.subdomain ?? '').trim().toLowerCase();
    const full = raw.includes('.') ? raw : `${raw}.duckdns.org`;
    const parsed = parseDuckDomain(full);
    if (!parsed) throw new Error('Tên miền phụ chưa đúng. Ví dụ: tiemcuaban (không cần .duckdns.org).');
    const ip = String(input.ip ?? '').trim();
    if (!isPrivateIPv4(ip)) throw new Error('IP LAN không hợp lệ. Hãy chọn một địa chỉ trong danh sách.');
    if (!this.interfaces().some((x) => x.address === ip)) {
      throw new Error('IP đã chọn không còn trên máy này. Hãy chọn lại card mạng.');
    }
    const token = String(input.token ?? '').trim() || this.secrets.getDuckdnsToken() || '';
    if (!token) throw new Error('Chưa nhập token DuckDNS.');
    return { parsed, ip, token };
  }

  async check(input: { subdomain: string; token: string; ip: string }): Promise<WizardCheck> {
    const { parsed, ip, token } = this.resolve(input);
    await this.duck.setAddress(parsed.full, token, ip);
    const dns = await this.duck.waitForAddress(parsed.full, ip, 20_000);
    this.logger.info('wizard', `Kiểm tra DuckDNS ${parsed.full} → ${ip}: ${dns.publicMatches ? 'OK' : 'chưa phân giải'}`);
    return {
      ok: true,
      domain: parsed.full,
      ip,
      message: dns.publicMatches
        ? 'Token và tên miền hợp lệ. Bản ghi A đã trỏ về IP LAN.'
        : 'Token và tên miền hợp lệ, nhưng DNS công cộng chưa thấy IP LAN. Sẽ kiểm tra lại ở bước sau.',
    };
  }

  async save(input: WizardSaveInput): Promise<WizardInit> {
    const { parsed, ip, token } = this.resolve(input);
    const upsert = String(input.token ?? '').trim();
    if (upsert) this.secrets.setDuckdnsToken(upsert);
    this.settings.update({
      https: {
        mode: 'acme',
        provider: 'duckdns',
        domain: parsed.full,
        lanIp: ip,
        staging: false,
      },
    });
    await this.duck.setAddress(parsed.full, token, ip);
    this.logger.info('wizard', `Đã lưu cấu hình tên miền ${parsed.full} → ${ip}`);
    return this.init();
  }

  async dnsCheck(): Promise<DnsCheckView> {
    const cfg = this.settings.get().https;
    if (!cfg.domain) throw new Error('Chưa có tên miền. Hãy hoàn tất bước trước.');
    const result = await this.duck.checkDns(cfg.domain, cfg.lanIp || primaryLanIp() || '');
    return result;
  }

  async start(): Promise<HttpsStatus> {
    const cfg = this.settings.get().https;
    if (!cfg.domain) throw new Error('Chưa có tên miền.');
    if (!this.secrets.hasDuckdnsToken()) throw new Error('Chưa lưu token DuckDNS.');
    await this.certs.updateARecord();
    return this.certs.issueWithStaging();
  }

  async qr(): Promise<string> {
    const cfg = this.settings.get().https;
    const url = this.accessUrl(cfg.domain);
    return QRCode.toDataURL(url, { margin: 1, width: 420, errorCorrectionLevel: 'M', color: { dark: '#0B0B0C', light: '#FFFFFF' } });
  }
}
