export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function sanitizeSafeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/assets/')) return trimmed;
  return '';
}

export function formatWaDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8) return '';
  return digits.startsWith('55') ? digits : `55${digits}`;
}

export function formatPhoneHref(raw: string): string {
  const withCountry = formatWaDigits(raw);
  return withCountry ? `tel:+${withCountry}` : '';
}

export function formatWaLink(whatsappNumber: string, prefill: string): string {
  const withCountry = formatWaDigits(whatsappNumber);
  if (!withCountry) return '#contato';
  const msg = encodeURIComponent(prefill || 'Olá! Vim pelo seu site.');
  return `https://wa.me/${withCountry}?text=${msg}`;
}
