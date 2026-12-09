import { firebaseConfig, sanitizeLine } from '../firebaseConfig.ts';

export const CANONICAL_SITE_ORIGIN = 'https://seusiteprofissional.ai.studio';
export const REFERRAL_OG_IMAGE_URL = `${CANONICAL_SITE_ORIGIN}/og-referral.jpg?v=1`;
const REFERRAL_CODE_RE = /^[A-Z0-9_-]{4,20}$/;
const DEFAULT_BENEFIT_TEXT =
  'Condição especial de indicação na contratação do seu site profissional leve';
const CACHE_TTL_MS = 60_000;

interface PublicReferralCodeRecord {
  active: boolean;
  ownerFirstName: string;
}

interface PublicProgramConfigRecord {
  referralEnabled: boolean;
  benefitText: string;
}

export interface SocialPreviewMeta {
  title: string;
  description: string;
  url: string;
  imageUrl: string;
  imageAlt: string;
  siteName: string;
  referralCode: string;
  referrerFirstName: string;
}

const codeCache = new Map<string, { expiresAtMs: number; record: PublicReferralCodeRecord | null }>();
let configCache: { expiresAtMs: number; record: PublicProgramConfigRecord } | null = null;

function readFirstQueryValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string' && item.trim()) return item;
    }
    return typeof value[0] === 'string' ? value[0] : '';
  }
  return '';
}

export function extractReferralQueryParam(query: Record<string, unknown> | undefined): {
  hasParam: boolean;
  paramName: 'ref' | 'ind' | 'codigo' | '';
  code: string;
} {
  if (!query || typeof query !== 'object') {
    return { hasParam: false, paramName: '', code: '' };
  }
  const keys = ['ref', 'ind', 'codigo'] as const;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(query, key)) {
      const raw = readFirstQueryValue(query[key]);
      const normalized = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const validCode = REFERRAL_CODE_RE.test(normalized) ? normalized : '';
      return { hasParam: true, paramName: key, code: validCode };
    }
  }
  return { hasParam: false, paramName: '', code: '' };
}

export function hasReferralQuery(query: Record<string, unknown> | undefined): boolean {
  return extractReferralQueryParam(query).hasParam;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function clampSentence(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, Math.max(0, maxLen - 3));
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > 60 ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[.,;:!?-]+$/, '')}...`;
}

async function fetchPublicReferralCode(code: string): Promise<PublicReferralCodeRecord | null> {
  if (!code || !REFERRAL_CODE_RE.test(code)) return null;
  if (!firebaseConfig?.projectId || !firebaseConfig?.apiKey) return null;

  const now = Date.now();
  const cached = codeCache.get(code);
  if (cached && cached.expiresAtMs > now) {
    return cached.record;
  }

  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/codigos_indicacao/${encodeURIComponent(code)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) {
      if (res.status === 404) {
        codeCache.set(code, { expiresAtMs: now + CACHE_TTL_MS, record: null });
      }
      return null;
    }
    const data = (await res.json()) as {
      fields?: {
        active?: { booleanValue?: boolean };
        ownerFirstName?: { stringValue?: string };
      };
    };
    const active = data.fields?.active?.booleanValue === true;
    const ownerFirstName = sanitizeLine(data.fields?.ownerFirstName?.stringValue || '', 32);
    const record: PublicReferralCodeRecord = { active, ownerFirstName };
    codeCache.set(code, { expiresAtMs: now + CACHE_TTL_MS, record });
    return record;
  } catch {
    return null;
  }
}

async function fetchPublicProgramConfig(): Promise<PublicProgramConfigRecord> {
  const fallback: PublicProgramConfigRecord = {
    referralEnabled: true,
    benefitText: DEFAULT_BENEFIT_TEXT,
  };
  if (!firebaseConfig?.projectId || !firebaseConfig?.apiKey) return fallback;

  const now = Date.now();
  if (configCache && configCache.expiresAtMs > now) {
    return configCache.record;
  }

  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/config_atendimento/publico?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      fields?: {
        referralEnabled?: { booleanValue?: boolean };
        referralReferredBenefitText?: { stringValue?: string };
      };
    };
    const referralEnabled =
      typeof data.fields?.referralEnabled?.booleanValue === 'boolean'
        ? data.fields.referralEnabled.booleanValue
        : true;
    const rawBenefit = sanitizeLine(
      data.fields?.referralReferredBenefitText?.stringValue || '',
      140,
    );
    const record: PublicProgramConfigRecord = {
      referralEnabled,
      benefitText: rawBenefit.length >= 6 ? rawBenefit : DEFAULT_BENEFIT_TEXT,
    };
    configCache = { expiresAtMs: now + CACHE_TTL_MS, record };
    return record;
  } catch {
    return fallback;
  }
}

function sanitizePlainPreviewText(value: string, maxLen: number): string {
  return sanitizeLine(value.replace(/[<>"']/g, ' '), maxLen);
}

export function buildReferralPreviewMeta(options: {
  paramName?: 'ref' | 'ind' | 'codigo' | '';
  code?: string;
  referrerFirstName?: string;
  benefitText?: string;
}): SocialPreviewMeta {
  const paramKey = options.paramName || 'ref';
  const cleanCode =
    options.code && REFERRAL_CODE_RE.test(options.code) ? options.code : '';
  const firstName = sanitizePlainPreviewText(options.referrerFirstName || '', 32);
  const benefit =
    sanitizePlainPreviewText(options.benefitText || '', 140) || DEFAULT_BENEFIT_TEXT;
  const siteName = 'Sites para Profissionais Autônomos — Paulo Cesar Pedroso';

  const shareUrl = cleanCode
    ? `${CANONICAL_SITE_ORIGIN}/?${paramKey}=${encodeURIComponent(cleanCode)}`
    : `${CANONICAL_SITE_ORIGIN}/?${paramKey}=`;

  let title: string;
  let description: string;
  let imageAlt: string;

  if (cleanCode && firstName) {
    title = `Indicação de ${firstName} — Sites para Profissionais Autônomos`;
    description = clampSentence(
      `${firstName} indicou você! ${benefit}. Veja modelos iniciais no celular com Paulo Cesar Pedroso.`,
      160,
    );
    imageAlt = `Convite de indicação de ${firstName} (${cleanCode}) para criar seu site profissional leve com condição especial.`;
  } else if (cleanCode) {
    title = `Convite de Indicação (${cleanCode}) — Sites para Profissionais Autônomos`;
    description = clampSentence(
      `Você recebeu uma indicação (${cleanCode}): ${benefit}. Veja modelos no celular com Paulo Cesar Pedroso.`,
      160,
    );
    imageAlt = `Convite de indicação (${cleanCode}) com condição especial para criar seu site profissional leve.`;
  } else {
    title = 'Convite de Indicação — Sites para Profissionais Autônomos';
    description = clampSentence(
      `Acesse por um link de indicação e garanta ${benefit.toLowerCase()}. Veja modelos no celular com Paulo Cesar Pedroso.`,
      160,
    );
    imageAlt =
      'Programa de indicação para criação de sites profissionais leves com condição especial para indicados.';
  }

  return {
    title,
    description,
    url: shareUrl,
    imageUrl: REFERRAL_OG_IMAGE_URL,
    imageAlt,
    siteName,
    referralCode: cleanCode,
    referrerFirstName: firstName,
  };
}

export async function resolveReferralPreviewMeta(
  query: Record<string, unknown> | undefined,
): Promise<SocialPreviewMeta | null> {
  const extracted = extractReferralQueryParam(query);
  if (!extracted.hasParam) return null;

  const [programConfig, codeRecord] = await Promise.all([
    fetchPublicProgramConfig(),
    extracted.code ? fetchPublicReferralCode(extracted.code) : Promise.resolve(null),
  ]);

  if (!programConfig.referralEnabled) {
    return null;
  }

  const referrerFirstName =
    codeRecord && codeRecord.active && codeRecord.ownerFirstName
      ? codeRecord.ownerFirstName
      : '';

  return buildReferralPreviewMeta({
    paramName: extracted.paramName,
    code: extracted.code,
    referrerFirstName,
    benefitText: programConfig.benefitText,
  });
}

function replaceMetaContent(
  html: string,
  attrName: 'name' | 'property',
  attrValue: string,
  newContent: string,
): string {
  const escaped = escapeHtmlAttr(newContent);
  const re = new RegExp(
    `(<meta\\s+${attrName}=["']${attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']\\s+content=)(["'])[^"']*\\2`,
    'i',
  );
  return html.replace(re, `$1$2${escaped}$2`);
}

function replaceLinkHref(html: string, relValue: string, newHref: string): string {
  const escaped = escapeHtmlAttr(newHref);
  const re = new RegExp(
    `(<link\\s+rel=["']${relValue}["']\\s+href=)(["'])[^"']*\\2`,
    'i',
  );
  return html.replace(re, `$1$2${escaped}$2`);
}

export function injectSocialPreviewMeta(html: string, meta: SocialPreviewMeta | null): string {
  if (!meta) return html;

  let out = html.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtmlText(meta.title)}</title>`,
  );

  out = replaceMetaContent(out, 'name', 'description', meta.description);
  out = replaceLinkHref(out, 'image_src', meta.imageUrl);

  out = replaceMetaContent(out, 'property', 'og:url', meta.url);
  out = replaceMetaContent(out, 'property', 'og:title', meta.title);
  out = replaceMetaContent(out, 'property', 'og:description', meta.description);
  out = replaceMetaContent(out, 'property', 'og:image', meta.imageUrl);
  out = replaceMetaContent(out, 'property', 'og:image:secure_url', meta.imageUrl);
  out = replaceMetaContent(out, 'property', 'og:image:alt', meta.imageAlt);

  out = replaceMetaContent(out, 'name', 'twitter:url', meta.url);
  out = replaceMetaContent(out, 'name', 'twitter:title', meta.title);
  out = replaceMetaContent(out, 'name', 'twitter:description', meta.description);
  out = replaceMetaContent(out, 'name', 'twitter:image', meta.imageUrl);
  out = replaceMetaContent(out, 'name', 'twitter:image:src', meta.imageUrl);
  out = replaceMetaContent(out, 'name', 'twitter:image:alt', meta.imageAlt);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: meta.title,
    url: meta.url,
    image: meta.imageUrl,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'All',
    inLanguage: 'pt-BR',
    description: meta.description,
  };
  const serializedJsonLd = JSON.stringify(jsonLd).replace(/</g, '\\u003c');
  out = out.replace(
    /<script\s+type=["']application\/ld\+json["']>[\s\S]*?<\/script>/i,
    `<script type="application/ld+json">${serializedJsonLd}</script>`,
  );

  return out;
}

export function clearSocialPreviewCacheForTests(): void {
  codeCache.clear();
  configCache = null;
}
