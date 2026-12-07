import path from 'node:path';

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function stripControl(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, '');
}

export function sanitizeFileName(input: string, fallback = 'photo'): string {
  let name = stripControl(String(input ?? ''))
    .normalize('NFC')
    .split(/[\\/]/)
    .pop()!
    .replace(/[<>:"|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .trim();
  if (!name) name = fallback;
  const ext = path.extname(name);
  let base = name.slice(0, name.length - ext.length).replace(/[.\s]+$/g, '');
  if (!base) base = fallback;
  if (WINDOWS_RESERVED.test(base)) base = `_${base}`;
  const safeExt = ext.replace(/[^.a-zA-Z0-9]/g, '').slice(0, 12);
  const maxBase = 110 - safeExt.length;
  base = Array.from(base).slice(0, maxBase).join('');
  return `${base}${safeExt.toLowerCase()}`;
}

export function sanitizeFolderName(input: string, fallback = 'Khach'): string {
  let name = stripControl(String(input ?? ''))
    .normalize('NFC')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .trim();
  if (!name) name = fallback;
  if (WINDOWS_RESERVED.test(name)) name = `_${name}`;
  return Array.from(name).slice(0, 70).join('');
}

export function customerFolder(name: string | null | undefined, phone: string | null | undefined): string {
  const n = sanitizeFolderName(name || 'Khach', 'Khach');
  const p = (phone || '').replace(/\D/g, '').slice(0, 15);
  return sanitizeFolderName(p ? `${n}_${p}` : n);
}

export function dateFolder(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function timePrefix(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}${String(date.getMinutes()).padStart(2, '0')}${String(date.getSeconds()).padStart(2, '0')}`;
}

/** Resolve and guarantee the result stays inside root. */
export function safeJoin(root: string, ...parts: string[]): string {
  const resolvedRoot = path.resolve(root);
  const target = path.resolve(resolvedRoot, ...parts);
  const rel = path.relative(resolvedRoot, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Đường dẫn không hợp lệ.');
  }
  return target;
}

export function isInside(root: string, target: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(target));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel) || rel === '';
}

export function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'heif', 'avif'] as const;
export type ImageExtension = (typeof IMAGE_EXTENSIONS)[number];

export const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  heic: 'image/heic',
  heif: 'image/heif',
  avif: 'image/avif',
};

export function isImageExt(ext: string): boolean {
  return (IMAGE_EXTENSIONS as readonly string[]).includes(ext.toLowerCase());
}

export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, i);
  return `${value.toFixed(i === 0 ? 0 : digits).replace('.', ',')} ${units[i]}`;
}
