/**
 * Gerador e validador de BR Code Pix Estático (padrão EMV® QRCPS / Banco Central do Brasil)
 * com cálculo de CRC-16/CCITT-FALSE (polinômio 0x1021, valor inicial 0xFFFF).
 */

export type PixKeyKind = 'cpf' | 'cnpj' | 'email' | 'telefone' | 'evp';

export interface PixKeyValidationResult {
  valid: boolean;
  kind?: PixKeyKind;
  normalized: string;
  error?: string;
}

export interface StaticBrCodeInput {
  pixKey: string;
  merchantName: string;
  merchantCity: string;
  amountCents?: number;
  txid?: string;
  description?: string;
}

const UUID_EVP_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function stripAccentsAscii(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatBrlFromCents(cents: number): string {
  const safe = Number.isFinite(cents) ? cents : 0;
  return (safe / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function parseBrlToCents(raw: string | number): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return Math.round(raw * 100);
  }
  const trimmed = raw.trim().replace(/[R$\s]/g, '');
  if (!trimmed) return null;
  let normalized = trimmed;
  if (trimmed.includes(',') && trimmed.includes('.')) {
    normalized = trimmed.replace(/\./g, '').replace(',', '.');
  } else if (trimmed.includes(',')) {
    normalized = trimmed.replace(',', '.');
  }
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) return null;
  const cents = Math.round(value * 100);
  return cents > 0 ? cents : null;
}

export function isValidCpfDigits(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(cpf[i]) * (10 - i);
  let d1 = (sum * 10) % 11;
  if (d1 === 10) d1 = 0;
  if (d1 !== Number(cpf[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i += 1) sum += Number(cpf[i]) * (11 - i);
  let d2 = (sum * 10) % 11;
  if (d2 === 10) d2 = 0;
  return d2 === Number(cpf[10]);
}

export function isValidCnpjDigits(cnpj: string): boolean {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(cnpj[i]) * w1[i];
  const d1 = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  if (d1 !== Number(cnpj[12])) return false;

  sum = 0;
  for (let i = 0; i < 13; i += 1) sum += Number(cnpj[i]) * w2[i];
  const d2 = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  return d2 === Number(cnpj[13]);
}

export function validatePixKey(rawKey: string): PixKeyValidationResult {
  const trimmed = (rawKey || '').trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Informe sua chave Pix.' };
  }

  if (UUID_EVP_RE.test(trimmed)) {
    return { valid: true, kind: 'evp', normalized: trimmed.toLowerCase() };
  }

  if (trimmed.includes('@')) {
    const email = trimmed.toLowerCase();
    if (email.length > 77 || !EMAIL_RE.test(email)) {
      return {
        valid: false,
        normalized: trimmed,
        error: 'E-mail inválido para chave Pix (máx. 77 caracteres).',
      };
    }
    return { valid: true, kind: 'email', normalized: email };
  }

  if (trimmed.startsWith('+')) {
    const digits = `+${trimmed.slice(1).replace(/\D/g, '')}`;
    if (!/^\+55\d{10,11}$/.test(digits)) {
      return {
        valid: false,
        normalized: trimmed,
        error: 'Telefone Pix deve estar no formato +55DDDNUMERO (ex.: +5554999998888).',
      };
    }
    return { valid: true, kind: 'telefone', normalized: digits };
  }

  const onlyDigits = trimmed.replace(/\D/g, '');
  if (onlyDigits.length === 11 && isValidCpfDigits(onlyDigits)) {
    return { valid: true, kind: 'cpf', normalized: onlyDigits };
  }
  if (onlyDigits.length === 14 && isValidCnpjDigits(onlyDigits)) {
    return { valid: true, kind: 'cnpj', normalized: onlyDigits };
  }

  if (/^\(\d{2}\)\s?\d{4,5}-?\d{4}$/.test(trimmed) || /^55\d{10,11}$/.test(onlyDigits)) {
    const phoneDigits = onlyDigits.startsWith('55') ? onlyDigits : `55${onlyDigits}`;
    if (/^55\d{10,11}$/.test(phoneDigits)) {
      return { valid: true, kind: 'telefone', normalized: `+${phoneDigits}` };
    }
  }

  return {
    valid: false,
    normalized: trimmed,
    error:
      'Chave Pix não reconhecida. Use CPF (11 dígitos), CNPJ (14 dígitos), e-mail, telefone (+55...) ou chave aleatória (UUID).',
  };
}

export function maskPixKey(rawKey: string): string {
  const trimmed = (rawKey || '').trim();
  if (!trimmed) return '—';
  if (trimmed.includes('@')) {
    const [local, domain] = trimmed.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (trimmed.length <= 6) return '***';
  return `${trimmed.slice(0, 4)}***${trimmed.slice(-4)}`;
}

function formatTlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

export function computeCrc16CcittFalse(payloadWithoutCrcValue: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payloadWithoutCrcValue.length; i += 1) {
    crc ^= payloadWithoutCrcValue.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function verifyBrCodeCrc16(brCode: string): boolean {
  const trimmed = (brCode || '').trim();
  if (trimmed.length < 12) return false;
  const idx = trimmed.lastIndexOf('6304');
  if (idx === -1 || idx + 8 !== trimmed.length) return false;
  const base = trimmed.slice(0, idx + 4);
  const providedCrc = trimmed.slice(idx + 4).toUpperCase();
  return computeCrc16CcittFalse(base) === providedCrc;
}

export function sanitizeBrCodeTxid(rawTxid?: string): string {
  const cleaned = stripAccentsAscii(rawTxid || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 25);
  return cleaned || '***';
}

export function buildStaticPixBrCode(input: StaticBrCodeInput): string {
  const keyResult = validatePixKey(input.pixKey);
  if (!keyResult.valid) {
    throw new Error(keyResult.error || 'Chave Pix inválida para gerar BR Code.');
  }

  const merchantName = stripAccentsAscii(input.merchantName || 'PROFISSIONAL').slice(0, 25);
  const merchantCity = stripAccentsAscii(input.merchantCity || 'BRASIL').slice(0, 15);
  if (merchantName.length < 2) {
    throw new Error('Informe o nome do recebedor (mínimo 2 caracteres).');
  }
  if (merchantCity.length < 2) {
    throw new Error('Informe a cidade do recebedor (mínimo 2 caracteres).');
  }

  const gui = formatTlv('00', 'br.gov.bcb.pix');
  const keyField = formatTlv('01', keyResult.normalized);
  const descClean = stripAccentsAscii(input.description || '').slice(0, 40);
  const descField = descClean ? formatTlv('02', descClean) : '';
  const merchantAccountInfo = formatTlv('26', `${gui}${keyField}${descField}`);

  const parts: string[] = [
    formatTlv('00', '01'), // Payload Format Indicator
    merchantAccountInfo,
    formatTlv('52', '0000'), // Merchant Category Code
    formatTlv('53', '986'), // Transaction Currency (BRL)
  ];

  if (typeof input.amountCents === 'number' && input.amountCents > 0) {
    const amountFormatted = (input.amountCents / 100).toFixed(2);
    parts.push(formatTlv('54', amountFormatted));
  }

  parts.push(formatTlv('58', 'BR'));
  parts.push(formatTlv('59', merchantName));
  parts.push(formatTlv('60', merchantCity));

  const txid = sanitizeBrCodeTxid(input.txid);
  parts.push(formatTlv('62', formatTlv('05', txid)));

  const payloadWithoutCrc = `${parts.join('')}6304`;
  const crc = computeCrc16CcittFalse(payloadWithoutCrc);
  return `${payloadWithoutCrc}${crc}`;
}
