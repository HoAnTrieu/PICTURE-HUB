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
  // The default Photohub already ends in "hub"; only strip a separate HUB
  // suffix from custom names (e.g. "Studio HUB" -> "Studio").
  if (value.toLowerCase() !== DEFAULT_BRAND_NAME.toLowerCase()) {
    value = value.replace(/\s+HUB$/iu, '').trim();
  }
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
  // Photohub already carries its own gold "hub" suffix; custom names get the
  // fixed HUB suffix appended as before.
  const hasOwnHub = safe.toLowerCase().endsWith(FIXED_BRAND_PART.toLowerCase());
  return {
    name: safe,
    full: hasOwnHub ? safe : `${safe} ${FIXED_BRAND_PART}`,
    fixed: hasOwnHub ? '' : FIXED_BRAND_PART,
    defaultName: DEFAULT_BRAND_NAME,
  };
}

/** Split the wordmark into editable and fixed parts for rendering. */
export function brandParts(name: string): { name: string; fixed: string } {
  const brand = makeBrand(name);
  const hasOwnHub = brand.name.toLowerCase().endsWith(FIXED_BRAND_PART.toLowerCase());
  if (hasOwnHub) {
    return { name: brand.name.slice(0, -FIXED_BRAND_PART.length), fixed: brand.name.slice(-FIXED_BRAND_PART.length) };
  }
  return { name: brand.name, fixed: FIXED_BRAND_PART };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
