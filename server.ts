import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildWebhookRequestBody,
  diagnoseAlertChannelsFromEnv,
  sanitizeSingleLine,
  type AlertChannelKey,
} from './src/analytics/alertConfig.ts';
import { resolveVisitorOriginContext } from './src/analytics/originGeo.ts';
import {
  sanitizeProjectBriefing,
  type ProjectBriefingInput,
} from './src/projects/projectBriefing.ts';
import {
  decodeFirestoreRestFields,
  hydrateStagingHtmlWithBriefing,
} from './src/projects/stagingHydrator.ts';
import { provisionStagingDirectory } from './src/projects/stagingProvisioner.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENTES_ROOT = path.resolve(__dirname, 'clientes');
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const STAGING_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHARE_TOKEN_RE = /^[a-zA-Z0-9_-]{24,64}$/;
const DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const BOOTSTRAPPED_ADMINS = new Set([
  'pclpmarketing@gmail.com',
  'pclpedroso@gmail.com',
]);

interface FirebaseConfigJson {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseConfigJson | null {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf-8');
    return JSON.parse(raw) as FirebaseConfigJson;
  } catch {
    return null;
  }
}

const firebaseConfig = loadFirebaseConfig();

function sanitizeLine(value: unknown, maxLen: number): string {
  return sanitizeSingleLine(value, maxLen);
}

function sanitizeMultiline(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\r/g, '').trim().slice(0, maxLen);
}

function maskPhone(digits: string): string {
  if (digits.length < 6) return '***';
  const local = digits.startsWith('55') ? digits.slice(2) : digits;
  const ddd = local.slice(0, 2);
  const tail = local.slice(-4);
  return `(${ddd}) *****-${tail}`;
}

function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const prefix = parts[0].slice(0, 3);
  return `${prefix}***@${parts[1]}`;
}

interface ChannelDispatchDetail {
  channel: AlertChannelKey;
  label: string;
  ok: boolean;
  httpStatus: number | null;
  detail: string;
}

interface DispatchLogEntry {
  protocol: string;
  event: string;
  atIso: string;
  attempted: string[];
  succeeded: string[];
  details: ChannelDispatchDetail[];
  mode: 'external' | 'panel_only';
}

const recentDispatches: DispatchLogEntry[] = [];
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const existing = rateLimitMap.get(ip);
  if (!existing || now > existing.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (existing.count >= 12) {
    return false;
  }
  existing.count += 1;
  return true;
}

interface ContactAlertPayload {
  protocol: string;
  name: string;
  phone: string;
  email: string;
  profession: string;
  topic: string;
  preferredChannel: string;
  bestTime: string;
  message: string;
  isFollowUp: boolean;
}

function redactPotentialTokens(raw: string): string {
  return raw
    .replace(/re_[A-Za-z0-9_]{6,}/g, 're_***')
    .replace(/\d{5,20}:[A-Za-z0-9_-]{15,}/g, '***:***')
    .replace(/https?:\/\/\S+/gi, '[url]')
    .slice(0, 180)
    .trim();
}

async function extractProviderResponseError(res: globalThis.Response): Promise<string> {
  try {
    const rawText = (await res.text()).slice(0, 600);
    if (!rawText) return `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(rawText) as {
        description?: string;
        message?: string;
        error?: { message?: string } | string;
      };
      const candidate =
        parsed.description ||
        parsed.message ||
        (typeof parsed.error === 'string' ? parsed.error : parsed.error?.message) ||
        rawText;
      return `HTTP ${res.status}: ${redactPotentialTokens(String(candidate))}`;
    } catch {
      return `HTTP ${res.status}: ${redactPotentialTokens(rawText)}`;
    }
  } catch {
    return `HTTP ${res.status}`;
  }
}

async function dispatchBackgroundAlert(
  payload: ContactAlertPayload,
  onlyChannels?: AlertChannelKey[],
): Promise<DispatchLogEntry> {
  const { config: cfg, webhookProvider } = diagnoseAlertChannelsFromEnv(process.env);
  const isChannelRequested = (key: AlertChannelKey) =>
    !onlyChannels || onlyChannels.length === 0 || onlyChannels.includes(key);

  const attempted: string[] = [];
  const succeeded: string[] = [];
  const details: ChannelDispatchDetail[] = [];

  const summaryLines = [
    payload.isFollowUp
      ? `Nova resposta no atendimento (${payload.protocol})`
      : `Novo contato no site (${payload.protocol})`,
    `Nome: ${payload.name}`,
    payload.phone ? `Telefone informado: ${payload.phone}` : '',
    payload.email ? `E-mail: ${payload.email}` : '',
    `Profissão exibida: ${payload.profession}`,
    payload.topic ? `Assunto: ${payload.topic}` : '',
    `Retorno preferido: ${payload.preferredChannel} (${payload.bestTime})`,
    payload.message ? `Mensagem: ${payload.message}` : '',
  ].filter(Boolean);

  const plainText = summaryLines.join('\n');
  const tasks: Promise<void>[] = [];

  if (cfg.channels.webhook && isChannelRequested('webhook')) {
    const label = webhookProvider || 'Webhook';
    attempted.push('webhook');
    const webhookBody = buildWebhookRequestBody(cfg.webhookUrl, {
      event: payload.isFollowUp ? 'contact_followup' : 'new_contact',
      protocol: payload.protocol,
      targetPhone: cfg.targetPhone,
      targetEmail: cfg.targetEmail,
      visitor: {
        name: payload.name,
        phone: payload.phone,
        email: payload.email,
      },
      profession: payload.profession,
      topic: payload.topic,
      preferredChannel: payload.preferredChannel,
      bestTime: payload.bestTime,
      message: payload.message,
      plainText,
      createdAtIso: new Date().toISOString(),
    });
    tasks.push(
      fetch(cfg.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(webhookBody),
        signal: AbortSignal.timeout(5500),
      })
        .then(async (res) => {
          if (res.ok) {
            succeeded.push('webhook');
            details.push({
              channel: 'webhook',
              label,
              ok: true,
              httpStatus: res.status,
              detail: `Entregue (${label} · HTTP ${res.status})`,
            });
          } else {
            details.push({
              channel: 'webhook',
              label,
              ok: false,
              httpStatus: res.status,
              detail: await extractProviderResponseError(res),
            });
          }
        })
        .catch(() => {
          details.push({
            channel: 'webhook',
            label,
            ok: false,
            httpStatus: null,
            detail: 'Falha de rede ou tempo limite ao conectar ao webhook.',
          });
        }),
    );
  }

  if (cfg.channels.whatsappCallMeBot && isChannelRequested('whatsappCallMeBot')) {
    attempted.push('whatsappCallMeBot');
    const qs = new URLSearchParams({
      phone: cfg.targetPhone,
      text: plainText.slice(0, 900),
      apikey: cfg.callMeBotKey,
    });
    tasks.push(
      fetch(`https://api.callmebot.com/whatsapp.php?${qs.toString()}`, {
        method: 'GET',
        signal: AbortSignal.timeout(5500),
      })
        .then(async (res) => {
          if (res.ok) {
            succeeded.push('whatsappCallMeBot');
            details.push({
              channel: 'whatsappCallMeBot',
              label: 'WhatsApp (CallMeBot)',
              ok: true,
              httpStatus: res.status,
              detail: `Entregue (HTTP ${res.status})`,
            });
          } else {
            details.push({
              channel: 'whatsappCallMeBot',
              label: 'WhatsApp (CallMeBot)',
              ok: false,
              httpStatus: res.status,
              detail: await extractProviderResponseError(res),
            });
          }
        })
        .catch(() => {
          details.push({
            channel: 'whatsappCallMeBot',
            label: 'WhatsApp (CallMeBot)',
            ok: false,
            httpStatus: null,
            detail: 'Falha de rede ao conectar ao CallMeBot.',
          });
        }),
    );
  }

  if (cfg.channels.whatsappCloud && isChannelRequested('whatsappCloud')) {
    attempted.push('whatsappCloud');
    tasks.push(
      fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(cfg.waCloudPhoneId)}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.waCloudToken}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: cfg.targetPhone,
          type: 'text',
          text: { body: plainText.slice(0, 1000) },
        }),
        signal: AbortSignal.timeout(5500),
      })
        .then(async (res) => {
          if (res.ok) {
            succeeded.push('whatsappCloud');
            details.push({
              channel: 'whatsappCloud',
              label: 'WhatsApp Cloud API',
              ok: true,
              httpStatus: res.status,
              detail: `Entregue (HTTP ${res.status})`,
            });
          } else {
            details.push({
              channel: 'whatsappCloud',
              label: 'WhatsApp Cloud API',
              ok: false,
              httpStatus: res.status,
              detail: await extractProviderResponseError(res),
            });
          }
        })
        .catch(() => {
          details.push({
            channel: 'whatsappCloud',
            label: 'WhatsApp Cloud API',
            ok: false,
            httpStatus: null,
            detail: 'Falha de rede ao conectar à WhatsApp Cloud API.',
          });
        }),
    );
  }

  if (cfg.channels.telegram && isChannelRequested('telegram')) {
    attempted.push('telegram');
    tasks.push(
      fetch(`https://api.telegram.org/bot${encodeURIComponent(cfg.telegramToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: cfg.telegramChatId,
          text: plainText.slice(0, 1200),
        }),
        signal: AbortSignal.timeout(5500),
      })
        .then(async (res) => {
          if (res.ok) {
            succeeded.push('telegram');
            details.push({
              channel: 'telegram',
              label: 'Telegram Bot',
              ok: true,
              httpStatus: res.status,
              detail: `Mensagem enviada para o chat configurado (HTTP ${res.status})`,
            });
          } else {
            details.push({
              channel: 'telegram',
              label: 'Telegram Bot',
              ok: false,
              httpStatus: res.status,
              detail: await extractProviderResponseError(res),
            });
          }
        })
        .catch(() => {
          details.push({
            channel: 'telegram',
            label: 'Telegram Bot',
            ok: false,
            httpStatus: null,
            detail: 'Falha de rede ou tempo limite ao conectar ao Telegram.',
          });
        }),
    );
  }

  if (cfg.channels.resendEmail && isChannelRequested('resendEmail')) {
    attempted.push('resendEmail');
    tasks.push(
      fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.resendApiKey}`,
        },
        body: JSON.stringify({
          from: cfg.resendFrom,
          to: [cfg.targetEmail],
          subject: payload.isFollowUp
            ? `[Site] Nova resposta no protocolo ${payload.protocol}`
            : `[Site] Novo contato de ${payload.name} (${payload.protocol})`,
          text: plainText,
        }),
        signal: AbortSignal.timeout(5500),
      })
        .then(async (res) => {
          if (res.ok) {
            succeeded.push('resendEmail');
            details.push({
              channel: 'resendEmail',
              label: 'Resend (E-mail)',
              ok: true,
              httpStatus: res.status,
              detail: `E-mail aceito pela Resend (HTTP ${res.status})`,
            });
          } else {
            details.push({
              channel: 'resendEmail',
              label: 'Resend (E-mail)',
              ok: false,
              httpStatus: res.status,
              detail: await extractProviderResponseError(res),
            });
          }
        })
        .catch(() => {
          details.push({
            channel: 'resendEmail',
            label: 'Resend (E-mail)',
            ok: false,
            httpStatus: null,
            detail: 'Falha de rede ou tempo limite ao conectar à Resend.',
          });
        }),
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }

  const entry: DispatchLogEntry = {
    protocol: payload.protocol,
    event: payload.isFollowUp ? 'followup' : 'new_contact',
    atIso: new Date().toISOString(),
    attempted,
    succeeded,
    details,
    mode: attempted.length > 0 ? 'external' : 'panel_only',
  };

  recentDispatches.unshift(entry);
  if (recentDispatches.length > 25) {
    recentDispatches.length = 25;
  }

  return entry;
}

async function verifyAdminBearer(authHeader: string | undefined): Promise<string | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ') || !firebaseConfig?.apiKey) {
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!lookupRes.ok) return null;
    const data = (await lookupRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.email || !user.emailVerified) return null;
    const emailLower = user.email.trim().toLowerCase();
    if (BOOTSTRAPPED_ADMINS.has(emailLower)) {
      return emailLower;
    }

    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const fsRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/admins_autorizados/${encodeURIComponent(emailLower)}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!fsRes.ok) return null;
    const docData = (await fsRes.json()) as {
      fields?: { active?: { booleanValue?: boolean } };
    };
    return docData.fields?.active?.booleanValue === true ? emailLower : null;
  } catch {
    return null;
  }
}

async function verifySignedInUserBearer(
  authHeader: string | undefined,
): Promise<{ uid: string; email: string; name: string; idToken: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ') || !firebaseConfig?.apiKey) {
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!lookupRes.ok) return null;
    const data = (await lookupRes.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
      }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user?.email || !user.emailVerified) return null;
    return {
      uid: user.localId,
      email: user.email.trim().toLowerCase(),
      name: sanitizeLine(user.displayName || user.email, 120),
      idToken,
    };
  } catch {
    return null;
  }
}

function resolveSafeStagingFile(slug: string, relativeFilePath: string): string | null {
  if (!slug || slug.length > 80 || !STAGING_SLUG_RE.test(slug)) {
    return null;
  }
  const normalizedRel = relativeFilePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalizedRel || normalizedRel.includes('..') || normalizedRel.includes('\0')) {
    return null;
  }
  const slugDir = path.resolve(CLIENTES_ROOT, slug);
  if (!slugDir.startsWith(CLIENTES_ROOT + path.sep)) {
    return null;
  }
  const resolved = path.resolve(slugDir, normalizedRel);
  if (!resolved.startsWith(slugDir + path.sep)) {
    return null;
  }
  return resolved;
}

function getStagingAssetMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.js':
    case '.mjs':
      return 'application/javascript; charset=utf-8';
    case '.json':
      return 'application/json; charset=utf-8';
    case '.svg':
      return 'image/svg+xml';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.ico':
      return 'image/x-icon';
    case '.woff2':
      return 'font/woff2';
    default:
      return 'application/octet-stream';
  }
}

function setStagingSecurityHeaders(res: Response): void {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function rewriteRelativeStagingAssets(html: string, assetPrefix: string): string {
  return html.replace(/(href|src)=(["'])\.\/assets\//gi, `$1=$2${assetPrefix}/assets/`);
}

async function fetchFirestoreDocumentFields(
  relativeDocPath: string,
  idToken: string,
): Promise<{ ok: boolean; status: number; fields: Record<string, unknown> }> {
  if (!firebaseConfig?.projectId) {
    return { ok: false, status: 500, fields: {} };
  }
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/${relativeDocPath}`;
  try {
    const fsRes = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!fsRes.ok) {
      return { ok: false, status: fsRes.status, fields: {} };
    }
    const docData = (await fsRes.json()) as {
      fields?: Record<string, never>;
    };
    return {
      ok: true,
      status: 200,
      fields: decodeFirestoreRestFields(docData.fields),
    };
  } catch {
    return { ok: false, status: 502, fields: {} };
  }
}

async function fetchStagingSlugForRequest(
  requestId: string,
  idToken: string,
  includeBriefing = false,
): Promise<{ status: number; stagingSlug: string; briefing: ProjectBriefingInput | null }> {
  if (!firebaseConfig?.projectId || !DOC_ID_RE.test(requestId)) {
    return { status: 400, stagingSlug: '', briefing: null };
  }
  const basePath = `solicitacoes_projeto/${encodeURIComponent(requestId)}`;
  const parentDoc = await fetchFirestoreDocumentFields(basePath, idToken);
  if (!parentDoc.ok) {
    return {
      status: parentDoc.status === 404 ? 404 : parentDoc.status === 502 ? 502 : 403,
      stagingSlug: '',
      briefing: null,
    };
  }
  const rawSlug =
    typeof parentDoc.fields.stagingSlug === 'string'
      ? parentDoc.fields.stagingSlug.trim()
      : '';
  if (!rawSlug || !STAGING_SLUG_RE.test(rawSlug)) {
    return { status: 404, stagingSlug: '', briefing: null };
  }
  if (!includeBriefing) {
    return { status: 200, stagingSlug: rawSlug, briefing: null };
  }
  const [contentDoc, visualDoc] = await Promise.all([
    fetchFirestoreDocumentFields(`${basePath}/briefing/conteudo`, idToken),
    fetchFirestoreDocumentFields(`${basePath}/briefing/visual`, idToken),
  ]);
  const merged = {
    ...parentDoc.fields,
    ...(contentDoc.ok ? contentDoc.fields : {}),
    ...(visualDoc.ok ? visualDoc.fields : {}),
  } as Partial<ProjectBriefingInput>;
  return {
    status: 200,
    stagingSlug: rawSlug,
    briefing: sanitizeProjectBriefing(merged),
  };
}

async function fetchShareLinkDoc(
  shareToken: string,
): Promise<{ active: boolean; stagingSlug: string } | null> {
  if (!firebaseConfig?.projectId || !firebaseConfig?.apiKey || !SHARE_TOKEN_RE.test(shareToken)) {
    return null;
  }
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/homologacao_links/${encodeURIComponent(shareToken)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  try {
    const fsRes = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!fsRes.ok) return null;
    const docData = (await fsRes.json()) as {
      fields?: {
        active?: { booleanValue?: boolean };
        stagingSlug?: { stringValue?: string };
      };
    };
    const slug = docData.fields?.stagingSlug?.stringValue?.trim() || '';
    const active = docData.fields?.active?.booleanValue === true;
    if (!slug || !STAGING_SLUG_RE.test(slug)) return null;
    return { active, stagingSlug: slug };
  } catch {
    return null;
  }
}

function buildUnavailableStagingPage(title: string, description: string): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${title}</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:1.5rem;background:#0B1120;color:#F1F5F9;font-family:system-ui,sans-serif}main{max-width:28rem;width:100%;background:#131C31;border:1px solid #334155;border-radius:1rem;padding:1.5rem}h1{margin:0 0 .5rem;font-size:1.15rem}p{margin:0;color:#CBD5E1;font-size:.92rem;line-height:1.5}</style></head><body><main><h1>${title}</h1><p>${description}</p></main></body></html>`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/telemetry/context', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const context = await resolveVisitorOriginContext(
      req.headers as Record<string, string | string[] | undefined>,
      req.ip || req.socket?.remoteAddress,
    );
    res.json(context);
  });

  app.post('/api/alerts/contact', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ ok: false, error: 'Muitas tentativas em sequência.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const name = sanitizeLine(body.name, 120);
    const phone = sanitizeLine(body.phone, 40);
    const protocol = sanitizeLine(body.protocol, 24) || 'ATD-SITE';
    const isFollowUp = body.isFollowUp === true;

    if (!isFollowUp && (name.length < 2 || phone.length < 6)) {
      res.status(400).json({ ok: false, error: 'Dados mínimos de contato ausentes.' });
      return;
    }

    const entry = await dispatchBackgroundAlert({
      protocol,
      name: name || 'Visitante',
      phone,
      email: sanitizeLine(body.email, 140),
      profession: sanitizeLine(body.profession, 64) || 'advogado',
      topic: sanitizeLine(body.topic, 80),
      preferredChannel: sanitizeLine(body.preferredChannel, 40) || 'Chat no site',
      bestTime: sanitizeLine(body.bestTime, 30) || 'Qualquer horário',
      message: sanitizeMultiline(body.message, 1000),
      isFollowUp,
    });

    res.json({
      ok: true,
      mode: entry.mode,
      attempted: entry.attempted,
      succeeded: entry.succeeded,
      atIso: entry.atIso,
    });
  });

  app.post('/api/alerts/project-request', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ ok: false, error: 'Muitas tentativas em sequência.' });
      return;
    }

    const signedUser = await verifySignedInUserBearer(req.headers.authorization);
    if (!signedUser) {
      res.status(401).json({ ok: false, error: 'Autenticação Google obrigatória.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const requestCode = sanitizeLine(body.requestCode, 20) || 'PRJ-SITE';
    const rawEvent = sanitizeLine(body.event, 30);
    const eventLabel =
      rawEvent === 'approved'
        ? 'Cliente aprovou o conteúdo para produção'
        : rawEvent === 'revision_requested'
          ? 'Cliente pediu ajustes na revisão'
          : 'Nova solicitação de projeto recebida';

    const professionLabel = sanitizeLine(body.professionLabel, 80) || 'Profissional Autônomo';
    const displayName = sanitizeLine(body.displayName, 120) || signedUser.name;
    const cityState = sanitizeLine(body.cityState, 80) || 'Não informada';
    const packageInterest = sanitizeLine(body.packageInterest, 30) || 'profissional';
    const note = sanitizeMultiline(body.note, 600);

    const entry = await dispatchBackgroundAlert({
      protocol: requestCode,
      name: displayName,
      phone: cityState,
      email: signedUser.email,
      profession: professionLabel,
      topic: `${eventLabel} (${packageInterest})`,
      preferredChannel: 'Painel Admin · Projetos',
      bestTime: 'Fluxo sincronizado',
      message: note || `${eventLabel} para ${professionLabel} (${cityState}).`,
      isFollowUp: rawEvent !== 'submitted',
    });

    res.json({
      ok: true,
      mode: entry.mode,
      attempted: entry.attempted,
      succeeded: entry.succeeded,
      atIso: entry.atIso,
    });
  });

  app.get('/api/alerts/admin-status', async (req: Request, res: Response) => {
    const adminEmail = await verifyAdminBearer(req.headers.authorization);
    if (!adminEmail) {
      res.status(403).json({ error: 'Acesso administrativo obrigatório.' });
      return;
    }

    const { config: cfg, webhookProvider, diagnostics } = diagnoseAlertChannelsFromEnv(process.env);
    res.json({
      targetMasked: `${maskPhone(cfg.targetPhone)} · ${maskEmail(cfg.targetEmail)}`,
      channels: cfg.channels,
      webhookProvider,
      diagnostics,
      anyExternalChannel: Object.values(cfg.channels).some(Boolean),
      recentDispatches: recentDispatches.slice(0, 10),
    });
  });

  app.post('/api/alerts/test', async (req: Request, res: Response) => {
    const adminEmail = await verifyAdminBearer(req.headers.authorization);
    if (!adminEmail) {
      res.status(403).json({ error: 'Acesso administrativo obrigatório.' });
      return;
    }

    const allowedChannels = new Set<AlertChannelKey>([
      'webhook',
      'telegram',
      'resendEmail',
      'whatsappCallMeBot',
      'whatsappCloud',
    ]);
    const rawChannel =
      req.body && typeof (req.body as Record<string, unknown>).channel === 'string'
        ? ((req.body as Record<string, unknown>).channel as string)
        : undefined;
    const requestedChannel =
      rawChannel && allowedChannels.has(rawChannel as AlertChannelKey)
        ? (rawChannel as AlertChannelKey)
        : undefined;

    const { diagnostics } = diagnoseAlertChannelsFromEnv(process.env);
    const onlyChannels = requestedChannel ? [requestedChannel] : undefined;

    const entry = await dispatchBackgroundAlert(
      {
        protocol: requestedChannel ? `TESTE-${requestedChannel.slice(0, 4).toUpperCase()}` : 'TESTE-ADM',
        name: 'Teste do Painel Administrativo',
        phone: '(00) 00000-0000',
        email: adminEmail,
        profession: 'geral',
        topic: 'Verificação das chaves em segundo plano',
        preferredChannel: 'Alerta interno',
        bestTime: 'Agora',
        message: 'Disparo de teste solicitado no painel administrativo.',
        isFollowUp: false,
      },
      onlyChannels,
    );

    res.json({ ok: true, requestedChannel: requestedChannel || 'all', entry, diagnostics });
  });

  app.post(
    '/api/staging/provision',
    express.json({ limit: '64kb' }),
    async (req: Request, res: Response) => {
      setStagingSecurityHeaders(res);
      const adminEmail = await verifyAdminBearer(req.headers.authorization);
      if (!adminEmail) {
        res.status(403).json({
          ok: false,
          error: 'Acesso administrativo obrigatório para criar ou atualizar pastas de homologação.',
        });
        return;
      }

      const body = (req.body || {}) as {
        stagingSlug?: unknown;
        briefing?: Partial<ProjectBriefingInput>;
      };
      const rawSlug =
        typeof body.stagingSlug === 'string'
          ? body.stagingSlug
          : typeof body.briefing?.stagingSlug === 'string'
            ? body.briefing.stagingSlug
            : '';

      try {
        const result = await provisionStagingDirectory({
          clientesRoot: CLIENTES_ROOT,
          stagingSlug: rawSlug,
          briefing: body.briefing || null,
        });
        res.json({
          ok: true,
          slug: result.slug,
          created: result.created,
          updatedFiles: result.updatedFiles,
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Não foi possível criar a pasta de homologação em clientes/.';
        res.status(400).json({ ok: false, error: message });
      }
    },
  );

  app.get('/api/staging/:requestId/html', async (req: Request, res: Response) => {
    setStagingSecurityHeaders(res);
    const requestId = String(req.params.requestId || '');
    const signedUser = await verifySignedInUserBearer(req.headers.authorization);
    if (!signedUser) {
      res.status(401).json({ error: 'Autenticação Google obrigatória.' });
      return;
    }

    const lookup = await fetchStagingSlugForRequest(requestId, signedUser.idToken, true);
    if (lookup.status !== 200 || !lookup.stagingSlug) {
      res.status(lookup.status === 403 ? 403 : 404).json({
        error:
          lookup.status === 403
            ? 'Acesso negado à homologação deste projeto.'
            : 'Homologação não vinculada para este projeto.',
      });
      return;
    }

    let indexPath = resolveSafeStagingFile(lookup.stagingSlug, 'index.html');
    if (!indexPath) {
      res.status(400).json({ error: 'Slug de homologação inválido.' });
      return;
    }
    if (!fs.existsSync(indexPath)) {
      try {
        const provisioned = await provisionStagingDirectory({
          clientesRoot: CLIENTES_ROOT,
          stagingSlug: lookup.stagingSlug,
          briefing: lookup.briefing,
        });
        indexPath = provisioned.indexPath;
      } catch {
        res.status(404).json({ error: 'Arquivos de homologação não encontrados na pasta do cliente.' });
        return;
      }
    }

    try {
      const rawHtml = await fs.promises.readFile(indexPath, 'utf-8');
      const outputHtml = lookup.briefing
        ? hydrateStagingHtmlWithBriefing(rawHtml, lookup.briefing)
        : rawHtml;
      res.type('text/html; charset=utf-8').send(outputHtml);
    } catch {
      res.status(500).json({ error: 'Falha ao ler a página de homologação.' });
    }
  });

  app.get('/api/staging/:requestId/assets/*', async (req: Request, res: Response) => {
    setStagingSecurityHeaders(res);
    const requestId = String(req.params.requestId || '');
    const signedUser = await verifySignedInUserBearer(req.headers.authorization);
    if (!signedUser) {
      res.status(401).json({ error: 'Autenticação Google obrigatória.' });
      return;
    }

    const lookup = await fetchStagingSlugForRequest(requestId, signedUser.idToken);
    if (lookup.status !== 200 || !lookup.stagingSlug) {
      res.status(lookup.status === 403 ? 403 : 404).end();
      return;
    }

    const wildcardRel = String((req.params as Record<string, string>)[0] || '');
    const assetPath = resolveSafeStagingFile(lookup.stagingSlug, `assets/${wildcardRel}`);
    if (!assetPath || !fs.existsSync(assetPath)) {
      res.status(404).end();
      return;
    }
    try {
      const content = await fs.promises.readFile(assetPath);
      res.type(getStagingAssetMimeType(assetPath)).send(content);
    } catch {
      res.status(500).end();
    }
  });

  app.get('/homologacao/:shareToken', async (req: Request, res: Response) => {
    setStagingSecurityHeaders(res);
    const shareToken = String(req.params.shareToken || '');
    if (!SHARE_TOKEN_RE.test(shareToken)) {
      res
        .status(404)
        .type('text/html; charset=utf-8')
        .send(
          buildUnavailableStagingPage(
            'Link de homologação inválido',
            'Verifique o endereço recebido ou solicite um novo link ao titular do projeto.',
          ),
        );
      return;
    }

    const shareDoc = await fetchShareLinkDoc(shareToken);
    if (!shareDoc) {
      res
        .status(404)
        .type('text/html; charset=utf-8')
        .send(
          buildUnavailableStagingPage(
            'Homologação não encontrada',
            'Este link pode ter sido revogado ou substituído por um endereço mais recente.',
          ),
        );
      return;
    }

    if (!shareDoc.active) {
      res
        .status(410)
        .type('text/html; charset=utf-8')
        .send(
          buildUnavailableStagingPage(
            'Visualização temporariamente pausada',
            'O titular ou a equipe pausou este link de homologação para terceiros.',
          ),
        );
      return;
    }

    let indexPath = resolveSafeStagingFile(shareDoc.stagingSlug, 'index.html');
    if (!indexPath) {
      res.status(404).end();
      return;
    }
    if (!fs.existsSync(indexPath)) {
      try {
        const provisioned = await provisionStagingDirectory({
          clientesRoot: CLIENTES_ROOT,
          stagingSlug: shareDoc.stagingSlug,
        });
        indexPath = provisioned.indexPath;
      } catch {
        res
          .status(404)
          .type('text/html; charset=utf-8')
          .send(
            buildUnavailableStagingPage(
              'Ambiente em preparação',
              'A pasta de homologação deste projeto ainda está sendo preparada.',
            ),
          );
        return;
      }
    }

    try {
      const rawHtml = await fs.promises.readFile(indexPath, 'utf-8');
      const outputHtml = rewriteRelativeStagingAssets(
        rawHtml,
        `/homologacao/${encodeURIComponent(shareToken)}`,
      );
      res.type('text/html; charset=utf-8').send(outputHtml);
    } catch {
      res.status(500).end();
    }
  });

  app.get('/homologacao/:shareToken/assets/*', async (req: Request, res: Response) => {
    setStagingSecurityHeaders(res);
    const shareToken = String(req.params.shareToken || '');
    const shareDoc = await fetchShareLinkDoc(shareToken);
    if (!shareDoc || !shareDoc.active) {
      res.status(404).end();
      return;
    }
    const wildcardRel = String((req.params as Record<string, string>)[0] || '');
    const assetPath = resolveSafeStagingFile(shareDoc.stagingSlug, `assets/${wildcardRel}`);
    if (!assetPath || !fs.existsSync(assetPath)) {
      res.status(404).end();
      return;
    }
    try {
      const content = await fs.promises.readFile(assetPath);
      res.type(getStagingAssetMimeType(assetPath)).send(content);
    } catch {
      res.status(500).end();
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
