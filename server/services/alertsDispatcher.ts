import {
  buildWebhookRequestBody,
  diagnoseAlertChannelsFromEnv,
  type AlertChannelKey,
} from '../../src/analytics/alertConfig.ts';

export interface ChannelDispatchDetail {
  channel: AlertChannelKey;
  label: string;
  ok: boolean;
  httpStatus: number | null;
  detail: string;
}

export interface DispatchLogEntry {
  protocol: string;
  event: string;
  originLabel?: string;
  atIso: string;
  attempted: string[];
  succeeded: string[];
  details: ChannelDispatchDetail[];
  mode: 'external' | 'panel_only';
}

export interface ContactAlertPayload {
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

const recentDispatches: DispatchLogEntry[] = [];
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

export function maskPhone(digits: string): string {
  if (digits.length < 6) return '***';
  const local = digits.startsWith('55') ? digits.slice(2) : digits;
  const ddd = local.slice(0, 2);
  const tail = local.slice(-4);
  return `(${ddd}) *****-${tail}`;
}

export function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const prefix = parts[0].slice(0, 3);
  return `${prefix}***@${parts[1]}`;
}

export function checkAlertRateLimit(ip: string): boolean {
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

export function getRecentDispatches(limit = 10): DispatchLogEntry[] {
  return recentDispatches.slice(0, limit);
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

export async function dispatchBackgroundAlert(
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
    originLabel: payload.preferredChannel || payload.topic || '',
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
