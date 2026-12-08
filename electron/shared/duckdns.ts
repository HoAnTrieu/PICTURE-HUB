/**
 * Pure DuckDNS helpers shared by the main process, the domain wizard and
 * tests. Nothing here performs network I/O.
 */

export const DUCKDNS_HOST = 'duckdns.org';
export const DUCKDNS_SITE = 'https://www.duckdns.org';
export const DUCKDNS_SUBDOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export interface DuckDomain {
  /** Subdomain label without `.duckdns.org`. */
  sub: string;
  /** Fully-qualified name. */
  full: string;
}

/** Accepts `name`, `name.duckdns.org`, a URL or an e-mail-free hostname. */
export function parseDuckDomain(input: string): DuckDomain | null {
  let value = String(input ?? '').trim().toLowerCase();
  value = value.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '').replace(/\.$/, '');
  const suffix = `.${DUCKDNS_HOST}`;
  if (!value.endsWith(suffix)) return null;
  const sub = value.slice(0, -suffix.length);
  if (!DUCKDNS_SUBDOMAIN_RE.test(sub)) return null;
  return { sub, full: `${sub}${suffix}` };
}

export interface DuckUpdateOptions {
  ip?: string;
  txt?: string;
}

export function buildDuckUpdateUrl(sub: string, token: string, options: DuckUpdateOptions = {}): string {
  const params = new URLSearchParams();
  params.set('domains', sub);
  params.set('token', token);
  if (options.ip) params.set('ip', options.ip);
  if (options.txt !== undefined) params.set('txt', options.txt);
  params.set('verbose', 'true');
  return `${DUCKDNS_SITE}/update?${params.toString()}`;
}

export interface DuckResponse {
  ok: boolean;
  ip: string | null;
  txt: string | null;
  updated: boolean;
}

/**
 * DuckDNS returns `OK`/`KO` on the first line. With `verbose=true` the
 * following lines contain the recorded IPv4 and TXT values.
 * @see https://www.duckdns.org/spec.jsp
 */
export function parseDuckResponse(body: string): DuckResponse {
  const lines = String(body ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const ok = lines[0]?.toUpperCase() === 'OK';
  const rest = lines.slice(1);
  const ip = rest.find((line) => /^\d{1,3}(?:\.\d{1,3}){3}$/.test(line)) ?? null;
  const txtLine = rest.find((line) => /^sometxt=/i.test(line));
  const updated = rest.some((line) => line.toUpperCase() === 'UPDATED');
  return { ok, ip, txt: txtLine ? txtLine.replace(/^sometxt=/i, '') : null, updated };
}

/** Basic shape check; DuckDNS tokens are opaque but never whitespace/long. */
export function isValidDuckToken(token: string): boolean {
  const value = String(token ?? '').trim();
  return value.length >= 8 && value.length <= 200 && !/\s/.test(value);
}

export function isPrivateIPv4(value: string): boolean {
  const parts = String(value ?? '').split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  if (parts[0] === 10) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 169 && parts[1] === 254) return true;
  return false;
}
