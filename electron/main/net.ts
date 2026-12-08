import os from 'node:os';

export interface LanAddress {
  name: string;
  address: string;
  netmask: string;
  cidr: string | null;
}

export function isLoopback(ip: string | undefined | null): boolean {
  if (!ip) return false;
  const clean = ip.replace(/^::ffff:/, '');
  return clean === '127.0.0.1' || clean === '::1' || clean === 'localhost';
}

export function normalizeIp(ip: string): string {
  return ip.replace(/^::ffff:/, '');
}

export function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return -1;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

export function inCidr(ip: string, cidr: string): boolean {
  const [base, bitsRaw] = cidr.split('/');
  const bits = Number(bitsRaw);
  if (!base || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const a = ipv4ToInt(normalizeIp(ip));
  const b = ipv4ToInt(base);
  if (a < 0 || b < 0) return false;
  if (bits === 0) return true;
  const mask = bits === 32 ? 0xffffffff : (0xffffffff << (32 - bits)) >>> 0;
  return (a & mask) === (b & mask);
}

export function isPrivateIp(ip: string): boolean {
  return (
    inCidr(ip, '10.0.0.0/8') ||
    inCidr(ip, '172.16.0.0/12') ||
    inCidr(ip, '192.168.0.0/16') ||
    inCidr(ip, '169.254.0.0/16')
  );
}

const VIRTUAL_HINTS = /(vethernet|virtual|vmware|hyper-v|loopback|bluetooth|wsl|vbox|tailscale|zerotier)/i;

export function lanAddresses(): LanAddress[] {
  const result: LanAddress[] = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const item of list ?? []) {
      if (item.family !== 'IPv4' || item.internal) continue;
      if (!isPrivateIp(item.address)) continue;
      const cidr = netmaskToCidr(item.netmask);
      result.push({ name, address: item.address, netmask: item.netmask, cidr });
    }
  }
  return result.sort((a, b) => Number(VIRTUAL_HINTS.test(a.name)) - Number(VIRTUAL_HINTS.test(b.name)));
}

export function netmaskToCidr(mask: string): string | null {
  const n = ipv4ToInt(mask);
  if (n < 0) return null;
  let bits = 0;
  for (let i = 31; i >= 0; i--) {
    if ((n >>> i) & 1) bits++;
    else break;
  }
  return String(bits);
}

export function prefixForAddress(addr: LanAddress): string {
  const bits = Number(netmaskToCidr(addr.netmask) ?? 24);
  const ipInt = ipv4ToInt(addr.address);
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  const base = (ipInt & mask) >>> 0;
  return `${[(base >>> 24) & 255, (base >>> 16) & 255, (base >>> 8) & 255, base & 255].join('.')}/${bits}`;
}

export function primaryLanIp(): string | null {
  const list = lanAddresses();
  const preferred = list.find((x) => /wi-?fi|wlan|wireless/i.test(x.name));
  return (preferred ?? list[0])?.address ?? null;
}

/**
 * The Customer Web must never bind a public interface. Prefer the admin's
 * chosen LAN address, then the Wi-Fi adapter, then any private LAN address.
 * Loopback is only a safe fallback when the machine has no LAN connection.
 */
export function bindAddress(preferred?: string): string {
  const list = lanAddresses();
  if (preferred && list.some((x) => x.address === preferred)) return preferred;
  const wifi = list.find((x) => /wi-?fi|wlan|wireless/i.test(x.name));
  return wifi?.address ?? list[0]?.address ?? '127.0.0.1';
}

export function accessUrls(domain: string, port: number, ips: string[]): string[] {
  const portPart = port === 443 ? '' : `:${port}`;
  const host = domain.trim() || ips[0] || 'localhost';
  const urls = [`https://${host}${portPart}`];
  for (const ip of ips.slice(0, 3)) {
    const u = `https://${ip}${portPart}`;
    if (!urls.includes(u)) urls.push(u);
  }
  return urls;
}

export function isAllowedClient(remoteIp: string | undefined, allowedCidrs: string[]): boolean {
  if (!remoteIp) return false;
  const ip = normalizeIp(remoteIp);
  if (isLoopback(ip)) return true;
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
  if (allowedCidrs.length > 0) return allowedCidrs.some((cidr) => inCidr(ip, cidr));
  return isPrivateIp(ip);
}
