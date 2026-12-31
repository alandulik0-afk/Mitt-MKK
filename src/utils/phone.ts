/**
 * Normalize Swedish and international phone numbers to a stable lookup key.
 * Example: "+46 70-123 45 67", "0046701234567", and "0701234567" all -> "0701234567".
 */
export function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus46 = /^\+46/.test(trimmed.replace(/\s+/g, ''));
  let digits = trimmed.replace(/\D/g, '');
  if (hasPlus46 || digits.startsWith('0046')) {
    digits = digits.replace(/^(00)?46/, '0');
  } else if (digits.startsWith('46') && digits.length >= 10 && digits.length <= 12) {
    digits = `0${digits.slice(2)}`;
  }
  return digits;
}

export function isValidPhone(raw: string): boolean {
  const key = normalizePhone(raw);
  return key.length >= 8 && key.length <= 15 && /^[0-9]+$/.test(key);
}

export function formatPhoneDisplay(raw: string): string {
  const digits = normalizePhone(raw);
  if (digits.length === 10 && digits.startsWith('07')) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)} ${digits.slice(6, 8)} ${digits.slice(8)}`;
  }
  return raw.trim() || digits;
}
