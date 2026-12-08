import dns from 'node:dns/promises';
import { Resolver } from 'node:dns/promises';
import type { Logger } from './logger';
import { buildDuckUpdateUrl, parseDuckResponse, parseDuckDomain, isValidDuckToken } from '../shared/duckdns';

export interface DuckUpdateResult {
  ip: string | null;
  txt: string | null;
}

export interface DnsCheckResult {
  domain: string;
  expected: string;
  system: string[];
  public: string[];
  systemMatches: boolean;
  publicMatches: boolean;
  rebindingSuspected: boolean;
  message: string;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Thin DuckDNS client. It deliberately never logs the request URL because the
 * API token is part of the query string (DuckDNS does not offer header auth).
 */
export class DuckDnsService {
  constructor(
    private readonly logger: Logger,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  private async request(url: string): Promise<string> {
    let response: Response;
    try {
      response = await this.fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new Error('Không kết nối được DuckDNS. Kiểm tra Internet rồi thử lại.');
    }
    if (!response.ok) {
      throw new Error(`DuckDNS đang lỗi (HTTP ${response.status}). Thử lại sau ít phút.`);
    }
    return response.text();
  }

  private async update(sub: string, token: string, options: { ip?: string; txt?: string }): Promise<DuckUpdateResult> {
    if (!isValidDuckToken(token)) throw new Error('Token DuckDNS không hợp lệ.');
    const parsed = parseDuckDomain(sub);
    if (!parsed) throw new Error('Tên miền phụ DuckDNS không hợp lệ.');
    const body = await this.request(buildDuckUpdateUrl(parsed.sub, token, options));
    const result = parseDuckResponse(body);
    if (!result.ok) {
      throw new Error('DuckDNS từ chối cập nhật. Kiểm tra lại tên miền phụ và token.');
    }
    this.logger.info('duckdns', `Đã cập nhật bản ghi cho ${parsed.full}`);
    return { ip: result.ip, txt: result.txt };
  }

  setAddress(sub: string, token: string, ip: string): Promise<DuckUpdateResult> {
    return this.update(sub, token, { ip });
  }

  setTxt(sub: string, token: string, txt: string): Promise<DuckUpdateResult> {
    return this.update(sub, token, { txt });
  }

  setAddressAndTxt(sub: string, token: string, ip: string, txt: string): Promise<DuckUpdateResult> {
    return this.update(sub, token, { ip, txt });
  }

  private async resolveA(domain: string, publicOnly: boolean): Promise<string[]> {
    try {
      if (publicOnly) {
        const resolver = new Resolver();
        resolver.setServers(['1.1.1.1', '8.8.8.8']);
        return await resolver.resolve4(domain);
      }
      return await dns.resolve4(domain);
    } catch {
      return [];
    }
  }

  private async resolveTxt(domain: string, publicOnly: boolean): Promise<string[]> {
    try {
      if (publicOnly) {
        const resolver = new Resolver();
        resolver.setServers(['1.1.1.1', '8.8.8.8']);
        return (await resolver.resolveTxt(domain)).map((parts) => parts.join(''));
      }
      return (await dns.resolveTxt(domain)).map((parts) => parts.join(''));
    } catch {
      return [];
    }
  }

  async checkDns(domain: string, expectedIp: string): Promise<DnsCheckResult> {
    const [system, publicResult] = await Promise.all([
      this.resolveA(domain, false),
      this.resolveA(domain, true),
    ]);
    const systemMatches = system.includes(expectedIp);
    const publicMatches = publicResult.includes(expectedIp);
    const rebindingSuspected = (system.length > 0 && !systemMatches) || (publicResult.length > 0 && !publicMatches);
    const message = systemMatches && publicMatches
      ? 'Tên miền đang phân giải đúng về IP LAN.'
      : publicResult.length === 0
        ? 'Chưa thấy bản ghi A công cộng. Chờ DNS lan truyền hoặc kiểm tra lại DuckDNS.'
        : 'DNS trả về IP khác IP LAN. Router có thể đang bật DNS rebinding protection.';
    return { domain, expected: expectedIp, system, public: publicResult, systemMatches, publicMatches, rebindingSuspected, message };
  }

  /** Polls public DNS until the ACME TXT value is visible. */
  async waitForTxt(domain: string, value: string, timeoutMs = 120_000): Promise<void> {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const values = await this.resolveTxt(`_acme-challenge.${domain}`, true);
      if (values.includes(value)) {
        this.logger.info('duckdns', `TXT ACME đã lan truyền cho ${domain}`);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 3_000));
    }
    throw new Error('Bản ghi TXT chưa lan truyền sau 2 phút. Thử lại hoặc kiểm tra DuckDNS.');
  }

  async waitForAddress(domain: string, expectedIp: string, timeoutMs = 60_000): Promise<DnsCheckResult> {
    const started = Date.now();
    let latest = await this.checkDns(domain, expectedIp);
    while (Date.now() - started < timeoutMs) {
      if (latest.publicMatches) return latest;
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      latest = await this.checkDns(domain, expectedIp);
    }
    return latest;
  }
}
