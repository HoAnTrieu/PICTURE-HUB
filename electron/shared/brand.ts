import { DEFAULT_BRAND_NAME, FIXED_BRAND_PART, type BrandInfo, type BrandValidation } from './types';

export const BRAND_MAX_LENGTH = 24;

const ALLOWED = /^[\p{L}\p{M}\p{N} .'&-]+$/u;

/**
 * The brand is intentionally only data. It is never used in paths, ids or
 * storage keys. "HUB" is fixed and appended for display only.
 */
export function validateBrandName(raw: unknown): BrandValidation {
  if (typeof raw !== 'string') return { ok: true, value: DEFAULT_BRAND_NAME };
  let value = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().replace(/\s+/g, ' ');
  // Do not allow the fixed suffix to be duplicated by the editable part.
  value = value.replace(/\s*(?:HUB)\s*$/iu, '').trim();
  if (!value) return { ok: true, value: DEFAULT_BRAND_NAME };
  if (Array.from(value).length > BRAND_MAX_LENGTH) {
    return { ok: false, value, error: `Tên thương hiệu tối đa ${BRAND_MAX_LENGTH} ký tự.` };
  }
  if (!ALLOWED.test(value)) {
    return { ok: false, value, error: 'Tên chỉ gồm chữ, số, khoảng trắng và các ký tự . \' - &' };
  }
  return { ok: true, value };
}

export function makeBrand(name: string): BrandInfo {
  const v = validateBrandName(name);
  const safe = v.ok ? v.value : DEFAULT_BRAND_NAME;
  return {
    name: safe,
    full: `${safe} ${FIXED_BRAND_PART}`,
    fixed: FIXED_BRAND_PART,
    defaultName: DEFAULT_BRAND_NAME,
  };
}

/** Split the wordmark into editable and fixed parts for rendering. */
export function brandParts(name: string): { name: string; fixed: string } {
  return { name: makeBrand(name).name, fixed: FIXED_BRAND_PART };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
