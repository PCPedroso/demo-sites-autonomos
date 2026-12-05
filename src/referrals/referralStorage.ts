export const REFERRAL_STORAGE_KEY = 'demo_referral_attribution_v1';
export const REFERRAL_COOKIE_NAME = 'demo_ref_code';
export const REFERRAL_TTL_DAYS = 90;
export const REFERRAL_TTL_MS = REFERRAL_TTL_DAYS * 24 * 60 * 60 * 1000;
export const REFERRAL_CODE_RE = /^[A-Z0-9_-]{4,20}$/;
export const CANONICAL_MASTER_ORIGIN = 'https://seusiteprofissional.ai.studio';

export interface StoredReferralAttribution {
  code: string;
  capturedAtMs: number;
  expiresAtMs: number;
  sourcePath?: string;
}

export function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!REFERRAL_CODE_RE.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function extractReferralCodeFromSearch(search: string): string {
  if (!search) return '';
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('ref') || params.get('ind') || params.get('codigo') || '';
    return normalizeReferralCode(raw);
  } catch {
    return '';
  }
}

function readCookieReferralCode(): string {
  if (typeof document === 'undefined' || !document.cookie) return '';
  try {
    const parts = document.cookie.split(';');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const name = part.slice(0, idx).trim();
      if (name === REFERRAL_COOKIE_NAME) {
        const val = decodeURIComponent(part.slice(idx + 1).trim());
        return normalizeReferralCode(val);
      }
    }
    return '';
  } catch {
    return '';
  }
}

function writeCookieReferralCode(code: string, expiresAtMs: number, nowMs: number): void {
  if (typeof document === 'undefined') return;
  try {
    const maxAgeSec = Math.max(0, Math.floor((expiresAtMs - nowMs) / 1000));
    const secureFlag =
      typeof window !== 'undefined' && window.location?.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${REFERRAL_COOKIE_NAME}=${encodeURIComponent(code)}; Max-Age=${maxAgeSec}; Path=/; SameSite=Lax${secureFlag}`;
  } catch {
    // Ignore cookie errors in restricted environments
  }
}

export function readStoredReferralAttribution(
  nowMs: number = Date.now(),
): StoredReferralAttribution | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(REFERRAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredReferralAttribution>;
      const code = normalizeReferralCode(parsed.code);
      const capturedAtMs = Number(parsed.capturedAtMs) || 0;
      const expiresAtMs = Number(parsed.expiresAtMs) || 0;
      if (code && expiresAtMs > nowMs && capturedAtMs > 0) {
        return {
          code,
          capturedAtMs,
          expiresAtMs,
          sourcePath: typeof parsed.sourcePath === 'string' ? parsed.sourcePath.slice(0, 120) : '/',
        };
      }
      window.localStorage.removeItem(REFERRAL_STORAGE_KEY);
    }
  } catch {
    // Fallback to cookie below
  }

  const cookieCode = readCookieReferralCode();
  if (cookieCode) {
    const hydrated: StoredReferralAttribution = {
      code: cookieCode,
      capturedAtMs: nowMs,
      expiresAtMs: nowMs + REFERRAL_TTL_MS,
      sourcePath: '/',
    };
    try {
      window.localStorage.setItem(REFERRAL_STORAGE_KEY, JSON.stringify(hydrated));
    } catch {
      // Ignore storage failures
    }
    return hydrated;
  }

  return null;
}

export function captureReferralAttribution(
  rawCode: string,
  options: { nowMs?: number; force?: boolean; sourcePath?: string } = {},
): StoredReferralAttribution | null {
  const code = normalizeReferralCode(rawCode);
  if (!code) return null;
  const nowMs = options.nowMs ?? Date.now();

  if (!options.force) {
    const existing = readStoredReferralAttribution(nowMs);
    if (existing) {
      return existing;
    }
  }

  const record: StoredReferralAttribution = {
    code,
    capturedAtMs: nowMs,
    expiresAtMs: nowMs + REFERRAL_TTL_MS,
    sourcePath: options.sourcePath ? options.sourcePath.slice(0, 120) : '/',
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(REFERRAL_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage failures
    }
  }
  writeCookieReferralCode(code, record.expiresAtMs, nowMs);
  return record;
}

export function clearStoredReferralAttribution(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(REFERRAL_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const secureFlag =
        typeof window !== 'undefined' && window.location?.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${REFERRAL_COOKIE_NAME}=; Max-Age=0; Path=/; SameSite=Lax${secureFlag}`;
    } catch {
      // Ignore cookie errors
    }
  }
}

export function getMasterAppOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (origin.startsWith('http://') || origin.startsWith('https://')) {
      return origin.replace(/\/$/, '');
    }
  }
  return CANONICAL_MASTER_ORIGIN;
}

export function buildMasterReferralUrl(code: string, origin?: string): string {
  const cleanCode = normalizeReferralCode(code);
  const baseOrigin = (origin || getMasterAppOrigin()).replace(/\/$/, '');
  if (!cleanCode) return `${baseOrigin}/`;
  return `${baseOrigin}/?ref=${encodeURIComponent(cleanCode)}`;
}

export function isLikelyMobileDevice(): boolean {
  if (typeof navigator === 'undefined' && typeof window === 'undefined') return false;
  const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '').toLowerCase() : '';
  if (/android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile/.test(ua)) {
    return true;
  }
  if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth < 768) {
    return true;
  }
  return false;
}

export function buildReferralShareMessage(code: string, senderName?: string, origin?: string): string {
  const url = buildMasterReferralUrl(code, origin);
  const firstName = (senderName || '').trim().split(/\s+/)[0] || '';
  const intro = firstName
    ? `Oi! Aqui é ${firstName}. Estou usando a plataforma de sites profissionais leves para autônomos e consegui uma condição de indicação para você:`
    : 'Oi! Conheci uma plataforma muito rápida de criação de sites para profissionais autônomos e consegui uma condição especial de indicação para você:';
  return `${intro} ${url}`;
}

export function buildWhatsappReferralHref(
  code: string,
  senderName?: string,
  origin?: string,
  isMobile: boolean = isLikelyMobileDevice(),
): string {
  const text = buildReferralShareMessage(code, senderName, origin);
  const encoded = encodeURIComponent(text);
  return isMobile
    ? `https://api.whatsapp.com/send?text=${encoded}`
    : `https://web.whatsapp.com/send?text=${encoded}`;
}

export function buildTelegramReferralHref(
  code: string,
  senderName?: string,
  origin?: string,
): string {
  const url = buildMasterReferralUrl(code, origin);
  const firstName = (senderName || '').trim().split(/\s+/)[0] || '';
  const message = firstName
    ? `${firstName} indicou você para criar seu site profissional leve com condição especial de indicação:`
    : 'Conheça os modelos de sites profissionais leves com condição especial de indicação:';
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(message)}`;
}

export function isPartnerEmbedLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const path = (window.location.pathname || '').replace(/\/+$/, '').toLowerCase();
  const hash = (window.location.hash || '').replace('#', '').toLowerCase();
  return path === '/parceiro' || hash === 'parceiro';
}
