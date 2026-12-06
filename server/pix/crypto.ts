import crypto from 'node:crypto';

// Chave efêmera gerada apenas em memória quando PIX_ENCRYPTION_KEY ainda não foi configurada em Secrets.
// Em produção, configure PIX_ENCRYPTION_KEY nas variáveis de ambiente para manter tokens entre reinícios.
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32);

let warnedMissingEncryptionKey = false;

export function isEncryptionKeyConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean((env.PIX_ENCRYPTION_KEY || '').trim());
}

function resolveAesKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const raw = (env.PIX_ENCRYPTION_KEY || '').trim();
  if (!raw) {
    if (!warnedMissingEncryptionKey && process.env.NODE_ENV !== 'test') {
      warnedMissingEncryptionKey = true;
      console.warn(
        '[Pix] PIX_ENCRYPTION_KEY não configurada — usando chave efêmera em memória para esta sessão.',
      );
    }
    return EPHEMERAL_FALLBACK_SECRET;
  }

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }

  try {
    const b64 = Buffer.from(raw, 'base64');
    if (b64.length === 32) return b64;
  } catch {
    // fallback to scrypt derivation
  }

  return crypto.scryptSync(raw, 'sites-autonomos-pix-v1', 32);
}

export function encryptSecretJson(
  payload: unknown,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const key = resolveAesKey(env);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecretJson<T>(
  ciphertext: string,
  env: NodeJS.ProcessEnv = process.env,
): T {
  const parts = (ciphertext || '').split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Formato de credencial criptografada inválido.');
  }
  const key = resolveAesKey(env);
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const data = Buffer.from(parts[3], 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}

export interface SignedOAuthStatePayload {
  uid: string;
  email: string;
  nonce: string;
  iat: number;
  exp: number;
}

export function createSignedOAuthState(
  uid: string,
  email: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SignedOAuthStatePayload = {
    uid,
    email,
    nonce: crypto.randomBytes(12).toString('base64url'),
    iat: now,
    exp: now + 15 * 60, // 15 minutos
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const key = resolveAesKey(env);
  const sig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySignedOAuthState(
  stateToken: string,
  env: NodeJS.ProcessEnv = process.env,
): SignedOAuthStatePayload | null {
  const parts = (stateToken || '').split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const key = resolveAesKey(env);
  const expectedSig = crypto.createHmac('sha256', key).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SignedOAuthStatePayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.uid || !parsed.exp || parsed.exp < now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function verifyMercadoPagoWebhookSignature(params: {
  signatureHeader: string | undefined;
  requestIdHeader: string | undefined;
  dataId: string | undefined;
  secret: string | undefined;
  nowSec?: number;
  maxAgeSec?: number;
}): { valid: boolean; reason: string } {
  const secret = (params.secret || '').trim();
  if (!secret) {
    return { valid: false, reason: 'Segredo de webhook do Mercado Pago não configurado.' };
  }
  const rawHeader = (params.signatureHeader || '').trim();
  if (!rawHeader) {
    return { valid: false, reason: 'Cabeçalho x-signature ausente.' };
  }

  let ts = '';
  let v1 = '';
  for (const part of rawHeader.split(',')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const k = part.slice(0, eqIdx).trim().toLowerCase();
    const v = part.slice(eqIdx + 1).trim();
    if (k === 'ts') ts = v;
    if (k === 'v1') v1 = v.toLowerCase();
  }

  if (!ts || !v1 || !/^\d+$/.test(ts) || !/^[0-9a-f]{64}$/.test(v1)) {
    return { valid: false, reason: 'Formato de x-signature inválido.' };
  }

  const maxAge = params.maxAgeSec ?? 3600;
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const tsNum = Number(ts);
  if (Math.abs(nowSec - tsNum) > maxAge) {
    return { valid: false, reason: 'Timestamp x-signature fora da janela permitida.' };
  }

  // Manifest oficial do Mercado Pago: id:<data.id>;request-id:<x-request-id>;ts:<ts>;
  // Campos ausentes são omitidos; IDs alfanuméricos devem ser convertidos para lowercase.
  const manifestParts: string[] = [];
  const cleanDataId = (params.dataId || '').trim().toLowerCase();
  if (cleanDataId) {
    manifestParts.push(`id:${cleanDataId};`);
  }
  const cleanRequestId = (params.requestIdHeader || '').trim();
  if (cleanRequestId) {
    manifestParts.push(`request-id:${cleanRequestId};`);
  }
  manifestParts.push(`ts:${ts};`);
  const manifest = manifestParts.join('');

  const computed = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(v1, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Assinatura HMAC x-signature não confere.' };
  }
  return { valid: true, reason: 'ok' };
}

const rateBuckets = new Map<string, number[]>();

export function checkPixRateLimit(
  bucketName: string,
  clientKey: string,
  maxRequests = 30,
  windowMs = 60_000,
): boolean {
  const key = `${bucketName}:${clientKey}`;
  const now = Date.now();
  const prev = rateBuckets.get(key) || [];
  const recent = prev.filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    rateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 5000) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => now - ts >= windowMs)) {
        rateBuckets.delete(k);
      }
    }
  }
  return true;
}

export function verifySameOriginRequest(headers: Record<string, string | string[] | undefined>): boolean {
  const rawOrigin = Array.isArray(headers.origin) ? headers.origin[0] : headers.origin;
  if (!rawOrigin) return true; // chamadas server-to-server ou same-origin sem header Origin
  const rawHost = Array.isArray(headers['x-forwarded-host'])
    ? headers['x-forwarded-host'][0]
    : headers['x-forwarded-host'] ||
      (Array.isArray(headers.host) ? headers.host[0] : headers.host);
  if (!rawHost) return false;
  try {
    const parsedOrigin = new URL(rawOrigin);
    const expectedHost = rawHost.split(',')[0].trim().toLowerCase();
    return parsedOrigin.host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}
