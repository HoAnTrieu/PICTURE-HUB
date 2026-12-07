import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type { AppSettings, SettingsPatch, ThemeMode } from '../shared/types';
import { DEFAULT_BRAND_NAME, DEFAULT_PORT } from '../shared/types';
import { validateBrandName } from '../shared/brand';
import type { Db } from './db';

const SETTINGS_KEY = 'app.settings.v1';

export function createDefaults(userData: string, pictures: string): AppSettings {
  return {
    brand: { name: DEFAULT_BRAND_NAME },
    appearance: { theme: 'light' },
    storage: {
      root: process.env.HUNGHUB_STORAGE_ROOT
        ? path.resolve(process.env.HUNGHUB_STORAGE_ROOT)
        : path.join(pictures, 'PhotoHub'),
    },
    upload: { maxFileMb: 200, maxFiles: 60, chunkMb: 4 },
    notifications: {
      enabled: true,
      sound: 'chime',
      customSound: null,
      desktopPopup: true,
      popupSeconds: 10,
    },
    network: { port: DEFAULT_PORT, allowedCidrs: [], paused: false },
    https: {
      mode: 'selfsigned',
      domain: '',
      email: '',
      provider: 'cloudflare',
      cloudflareToken: '',
      staging: false,
      autoRenew: true,
      lastIssuedAt: null,
      expiresAt: null,
      lanIp: '',
    },
    sync: { enabled: true, watch: true, lastRunAt: null },
    backup: {
      enabled: false,
      folder: path.join(userData, 'backups'),
      includePhotos: false,
      time: '02:00',
      keep: 7,
      lastRunAt: null,
    },
    startup: { openAtLogin: false, minimizeToTray: true, closeToTray: true },
    retention: { enabled: false, days: 365, action: 'trash' },
    firstRun: { completed: false },
    qr: {
      ssid: '',
      password: '',
      security: 'WPA',
      title: '',
      subtitle: 'Gửi ảnh cho tiệm thật nhanh',
      instructions: [
        'Kết nối Wi-Fi của tiệm',
        'Quét mã QR truy cập trang gửi ảnh',
        'Nhập số điện thoại và chọn ảnh',
        'Nhấn Gửi ảnh và chờ xác nhận',
      ],
      accent: '#F5C242',
      logoDataUrl: null,
    },
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function str(value: unknown, max: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, max);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const CIDR = /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/;

function isPrivateCidr(cidr: string): boolean {
  const [base, bitsRaw] = cidr.split('/');
  const bits = Number(bitsRaw);
  const parts = base.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  if (!Number.isInteger(bits) || bits < 8 || bits > 32) return false;
  if (parts[0] === 10) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 169 && parts[1] === 254) return true;
  return false;
}

export function sanitizeSettings(input: AppSettings, fallback: AppSettings): AppSettings {
  const d = fallback;
  const brand = validateBrandName(input.brand?.name);
  const theme: ThemeMode = ['light', 'dark', 'system'].includes(input.appearance?.theme)
    ? input.appearance.theme
    : d.appearance.theme;

  const root = str(input.storage?.root, 500, d.storage.root) || d.storage.root;
  const domain = str(input.https?.domain, 200, '')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '');
  const validDomain =
    !domain || /^(?=.{3,253}$)(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain);

  const email = str(input.https?.email, 160, '');
  const token = str(input.https?.cloudflareToken, 400, '');
  const instructions = Array.isArray(input.qr?.instructions)
    ? input.qr.instructions
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim().slice(0, 140))
        .filter(Boolean)
        .slice(0, 6)
    : d.qr.instructions;
  const cidrs = Array.isArray(input.network?.allowedCidrs)
    ? input.network.allowedCidrs
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim())
        .filter((x) => CIDR.test(x) && isPrivateCidr(x))
        .slice(0, 20)
    : [];

  const logo = typeof input.qr?.logoDataUrl === 'string' ? input.qr.logoDataUrl : null;
  const safeLogo =
    logo && /^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=]+$/i.test(logo) && logo.length < 2_500_000
      ? logo
      : null;

  const customSound =
    typeof input.notifications?.customSound === 'string' &&
    input.notifications.customSound.startsWith('sound:') &&
    input.notifications.customSound.length < 300
      ? input.notifications.customSound
      : null;

  return {
    brand: { name: brand.value },
    appearance: { theme },
    storage: { root },
    upload: {
      maxFileMb: clampInt(input.upload?.maxFileMb, 5, 2048, d.upload.maxFileMb),
      maxFiles: clampInt(input.upload?.maxFiles, 1, 200, d.upload.maxFiles),
      chunkMb: clampInt(input.upload?.chunkMb, 1, 16, d.upload.chunkMb),
    },
    notifications: {
      enabled: input.notifications?.enabled !== false,
      sound: ['chime', 'custom', 'none'].includes(input.notifications?.sound)
        ? input.notifications.sound
        : 'chime',
      customSound,
      desktopPopup: input.notifications?.desktopPopup !== false,
      popupSeconds: clampInt(input.notifications?.popupSeconds, 3, 30, d.notifications.popupSeconds),
    },
    network: {
      port: clampInt(input.network?.port, 1024, 65535, d.network.port),
      allowedCidrs: cidrs,
      paused: input.network?.paused === true,
    },
    https: {
      mode: input.https?.mode === 'acme' ? 'acme' : 'selfsigned',
      domain: validDomain ? domain : '',
      email,
      provider: input.https?.provider === 'manual' ? 'manual' : 'cloudflare',
      cloudflareToken: token,
      staging: input.https?.staging === true,
      autoRenew: input.https?.autoRenew !== false,
      lastIssuedAt: typeof input.https?.lastIssuedAt === 'string' ? input.https.lastIssuedAt : null,
      expiresAt: typeof input.https?.expiresAt === 'string' ? input.https.expiresAt : null,
      lanIp: str(input.https?.lanIp, 64, ''),
    },
    sync: {
      enabled: input.sync?.enabled !== false,
      watch: input.sync?.watch !== false,
      lastRunAt: typeof input.sync?.lastRunAt === 'string' ? input.sync.lastRunAt : null,
    },
    backup: {
      enabled: input.backup?.enabled === true,
      folder: str(input.backup?.folder, 500, d.backup.folder) || d.backup.folder,
      includePhotos: input.backup?.includePhotos === true,
      time: /^\d{2}:\d{2}$/.test(String(input.backup?.time)) ? String(input.backup.time) : '02:00',
      keep: clampInt(input.backup?.keep, 1, 60, 7),
      lastRunAt: typeof input.backup?.lastRunAt === 'string' ? input.backup.lastRunAt : null,
    },
    startup: {
      openAtLogin: input.startup?.openAtLogin === true,
      minimizeToTray: input.startup?.minimizeToTray !== false,
      closeToTray: input.startup?.closeToTray !== false,
    },
    retention: {
      enabled: input.retention?.enabled === true,
      days: clampInt(input.retention?.days, 1, 3650, 365),
      action: 'trash',
    },
    firstRun: { completed: input.firstRun?.completed === true },
    qr: {
      ssid: str(input.qr?.ssid, 64, ''),
      password: str(input.qr?.password, 128, ''),
      security: ['WPA', 'WEP', 'nopass'].includes(input.qr?.security) ? input.qr.security : 'WPA',
      title: str(input.qr?.title, 80, ''),
      subtitle: str(input.qr?.subtitle, 140, d.qr.subtitle),
      instructions: instructions.length ? instructions : d.qr.instructions,
      accent: /^#[0-9a-f]{6}$/i.test(String(input.qr?.accent)) ? String(input.qr.accent) : d.qr.accent,
      logoDataUrl: safeLogo,
    },
  };
}

function deepMerge<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return (patch === undefined ? base : (patch as T));
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    const current = out[k];
    if (isPlainObject(current) && isPlainObject(v)) out[k] = deepMerge(current, v);
    else out[k] = v;
  }
  return out as T;
}

export class SettingsStore extends EventEmitter {
  settings: AppSettings;
  private readonly db: Db;
  private readonly defaults: AppSettings;

  constructor(db: Db, userData: string, pictures: string) {
    super();
    this.db = db;
    this.defaults = createDefaults(userData, pictures);
    const raw = db.getSetting(SETTINGS_KEY);
    let stored: Partial<AppSettings> = {};
    if (raw) {
      try {
        stored = JSON.parse(raw);
      } catch {
        stored = {};
      }
    }
    this.settings = sanitizeSettings(deepMerge(this.defaults, stored), this.defaults);
    this.persist();
    try {
      fs.mkdirSync(this.settings.storage.root, { recursive: true });
    } catch {
      // A removed external drive must not prevent the admin app from opening.
      const fallback = path.join(userData, 'photos');
      fs.mkdirSync(fallback, { recursive: true });
      this.settings = { ...this.settings, storage: { root: fallback } };
      this.persist();
    }
  }

  get(): AppSettings {
    return this.settings;
  }

  update(patch: SettingsPatch): AppSettings {
    return this.applyUpdate(patch, false);
  }

  /**
   * Persist internal bookkeeping (lastRunAt/timestamps) without firing a
   * "settings changed" event. This avoids resetting an open Settings form.
   */
  updateQuiet(patch: SettingsPatch): AppSettings {
    return this.applyUpdate(patch, true);
  }

  private applyUpdate(patch: SettingsPatch, quiet: boolean): AppSettings {
    const before = this.settings;
    const merged = deepMerge(this.settings, patch);
    const next = sanitizeSettings(merged, this.defaults);
    this.settings = next;
    this.persist();
    if (!quiet) {
      this.emit('changed', next, before);
      if (before.brand.name !== next.brand.name) {
        this.emit('brand', next.brand.name, before.brand.name);
      }
    }
    return next;
  }

  restoreBrand(): AppSettings {
    return this.update({ brand: { name: this.defaults.brand.name } });
  }

  private persist() {
    this.db.setSetting(SETTINGS_KEY, this.settings);
  }
}

export { SETTINGS_KEY };
