export type PhoneResult =
  | { ok: true; phone: string; formatted: string }
  | { ok: false; error: string };

/**
 * Vietnamese phone normalisation. Accepts common separators, +84 / 84 / 0084
 * prefixes and 9-digit legacy mobiles. The stored canonical form is digits
 * starting with 0, 10 or 11 digits long.
 */
export function normalizePhone(input: string): PhoneResult {
  if (typeof input !== 'string') return { ok: false, error: 'Vui lòng nhập số điện thoại.' };
  let value = input.trim();
  if (!value) return { ok: false, error: 'Vui lòng nhập số điện thoại.' };
  value = value.replace(/[\s.\-()]/g, '');
  if (!/^\+?\d{8,15}$/.test(value)) {
    return { ok: false, error: 'Số điện thoại chỉ được chứa chữ số.' };
  }
  if (value.startsWith('+84')) value = '0' + value.slice(3);
  else if (value.startsWith('0084')) value = '0' + value.slice(4);
  else if (value.startsWith('84') && value.length >= 10) value = '0' + value.slice(2);
  else if (value.startsWith('0')) {
    /* keep */
  } else if (value.length === 9) value = '0' + value;

  if (!/^0\d{9,10}$/.test(value)) {
    return { ok: false, error: 'Số điện thoại chưa đúng định dạng (ví dụ 0901 234 567).' };
  }
  return { ok: true, phone: value, formatted: formatPhone(value) };
}

export function formatPhone(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.length === 10) return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  if (d.length === 11) return `${d.slice(0, 3)} ${d.slice(3, 7)} ${d.slice(7)}`;
  return phone;
}

export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.length < 7) return '••••••';
  return `${d.slice(0, 4)}***${d.slice(-3)}`;
}

export function isValidPhone(phone: string): boolean {
  return /^0\d{9,10}$/.test(phone);
}
