export type AlertChannelKey =
  | 'webhook'
  | 'whatsappCallMeBot'
  | 'whatsappCloud'
  | 'telegram'
  | 'resendEmail';

export type WebhookProviderKind = 'Discord' | 'Slack' | 'Webhook';

export type ChannelDiagnosisState = 'active' | 'disabled' | 'incomplete' | 'invalid_format';

export interface ChannelDiagnosis {
  key: AlertChannelKey;
  label: string;
  state: ChannelDiagnosisState;
  hint: string;
}

export interface AlertChannelFlags {
  webhook: boolean;
  whatsappCallMeBot: boolean;
  whatsappCloud: boolean;
  telegram: boolean;
  resendEmail: boolean;
}

export interface ResolvedAlertConfig {
  targetPhone: string;
  targetEmail: string;
  webhookUrl: string;
  callMeBotKey: string;
  waCloudToken: string;
  waCloudPhoneId: string;
  telegramToken: string;
  telegramChatId: string;
  resendApiKey: string;
  resendFrom: string;
  channels: AlertChannelFlags;
}

const DISABLED_SENTINELS = new Set([
  'disabled',
  'disable',
  'off',
  'none',
  'null',
  'undefined',
  'false',
  '0',
  '-',
  'na',
  'n/a',
  'desativado',
  'desativada',
  'inativo',
  'inativa',
  'nao',
  'não',
  'vazio',
  'sem',
  'skip',
  'placeholder',
  'test',
  'teste',
]);

const FREEMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.com.br',
  'icloud.com',
  'me.com',
  'uol.com.br',
  'bol.com.br',
  'terra.com.br',
]);

export function sanitizeSingleLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function readConfiguredSecret(rawValue: string | undefined): string {
  if (typeof rawValue !== 'string') return '';
  let cleaned = rawValue.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned) return '';

  const lower = cleaned.toLowerCase();
  if (DISABLED_SENTINELS.has(lower)) return '';

  const upper = cleaned.toUpperCase();
  if (
    upper.startsWith('MY_') ||
    upper.startsWith('SEU_') ||
    upper.startsWith('SUA_') ||
    upper.startsWith('YOUR_') ||
    (cleaned.startsWith('<') && cleaned.endsWith('>'))
  ) {
    return '';
  }

  return cleaned;
}

export function isSafeWebhookUrl(rawUrl: string): boolean {
  const cleaned = readConfiguredSecret(rawUrl);
  if (!cleaned) return false;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function resolveResendFromAddress(rawFrom: string | undefined): string {
  const fallback = 'Alertas do Site <onboarding@resend.dev>';
  const cleaned = sanitizeSingleLine(readConfiguredSecret(rawFrom), 120);
  if (!cleaned) return fallback;

  const emailMatch = cleaned.match(/<([^>]+)>/) || [null, cleaned];
  const addr = (emailMatch[1] || '').trim().toLowerCase();
  const atIndex = addr.lastIndexOf('@');
  if (atIndex < 1 || atIndex === addr.length - 1) return fallback;

  const domain = addr.slice(atIndex + 1);
  if (FREEMAIL_DOMAINS.has(domain)) {
    return fallback;
  }

  return cleaned;
}

export function resolveAlertConfigFromEnv(
  env: Record<string, string | undefined>,
): ResolvedAlertConfig {
  const targetPhone =
    sanitizeSingleLine(readConfiguredSecret(env.ALERT_TARGET_PHONE) || '5554992637981', 24).replace(
      /\D/g,
      '',
    ) || '5554992637981';

  const targetEmail =
    sanitizeSingleLine(readConfiguredSecret(env.ALERT_TARGET_EMAIL) || 'pclpedroso@gmail.com', 120) ||
    'pclpedroso@gmail.com';

  const webhookRaw = readConfiguredSecret(env.ALERT_WEBHOOK_URL);
  const webhookValid = isSafeWebhookUrl(webhookRaw);

  const callMeBotRaw = readConfiguredSecret(env.CALLMEBOT_API_KEY);
  const callMeBotValid = callMeBotRaw.length >= 4 && !/\s/.test(callMeBotRaw);

  const waCloudTokenRaw = readConfiguredSecret(env.WHATSAPP_CLOUD_TOKEN);
  const waCloudPhoneIdRaw = readConfiguredSecret(env.WHATSAPP_PHONE_NUMBER_ID);
  const waCloudValid =
    waCloudTokenRaw.length >= 20 && /^\d{6,30}$/.test(waCloudPhoneIdRaw);

  const telegramTokenRaw = readConfiguredSecret(env.TELEGRAM_BOT_TOKEN);
  const telegramChatIdRaw = readConfiguredSecret(env.TELEGRAM_CHAT_ID);
  const telegramValid =
    /^\d{5,20}:[A-Za-z0-9_-]{20,}$/.test(telegramTokenRaw) &&
    /^-?\d{5,20}$/.test(telegramChatIdRaw);

  const resendApiKeyRaw = readConfiguredSecret(env.RESEND_API_KEY);
  const resendValid = /^re_[A-Za-z0-9_]{8,}$/.test(resendApiKeyRaw);

  const resendFrom = resolveResendFromAddress(env.ALERT_FROM_EMAIL);

  return {
    targetPhone,
    targetEmail,
    webhookUrl: webhookValid ? webhookRaw : '',
    callMeBotKey: callMeBotValid ? callMeBotRaw : '',
    waCloudToken: waCloudValid ? waCloudTokenRaw : '',
    waCloudPhoneId: waCloudValid ? waCloudPhoneIdRaw : '',
    telegramToken: telegramValid ? telegramTokenRaw : '',
    telegramChatId: telegramValid ? telegramChatIdRaw : '',
    resendApiKey: resendValid ? resendApiKeyRaw : '',
    resendFrom,
    channels: {
      webhook: webhookValid,
      whatsappCallMeBot: callMeBotValid,
      whatsappCloud: waCloudValid,
      telegram: telegramValid,
      resendEmail: resendValid,
    },
  };
}

export interface WebhookPayloadInput {
  event: 'new_contact' | 'contact_followup';
  protocol: string;
  targetPhone: string;
  targetEmail: string;
  visitor: {
    name: string;
    phone: string;
    email: string;
  };
  profession: string;
  topic: string;
  preferredChannel: string;
  bestTime: string;
  message: string;
  plainText: string;
  createdAtIso: string;
}

export function detectWebhookProvider(webhookUrl: string): WebhookProviderKind | null {
  if (!webhookUrl) return null;
  try {
    const host = new URL(webhookUrl).hostname.toLowerCase();
    if (host === 'discord.com' || host.endsWith('.discord.com') || host === 'discordapp.com') {
      return 'Discord';
    }
    if (host === 'hooks.slack.com') {
      return 'Slack';
    }
    return 'Webhook';
  } catch {
    return null;
  }
}

export function diagnoseAlertChannelsFromEnv(env: Record<string, string | undefined>): {
  config: ResolvedAlertConfig;
  webhookProvider: WebhookProviderKind | null;
  diagnostics: ChannelDiagnosis[];
} {
  const config = resolveAlertConfigFromEnv(env);
  const webhookProvider = config.channels.webhook
    ? detectWebhookProvider(config.webhookUrl)
    : null;

  const webhookRaw = readConfiguredSecret(env.ALERT_WEBHOOK_URL);
  const callMeBotRaw = readConfiguredSecret(env.CALLMEBOT_API_KEY);
  const waTokenRaw = readConfiguredSecret(env.WHATSAPP_CLOUD_TOKEN);
  const waPhoneIdRaw = readConfiguredSecret(env.WHATSAPP_PHONE_NUMBER_ID);
  const tgTokenRaw = readConfiguredSecret(env.TELEGRAM_BOT_TOKEN);
  const tgChatIdRaw = readConfiguredSecret(env.TELEGRAM_CHAT_ID);
  const resendRaw = readConfiguredSecret(env.RESEND_API_KEY);

  const diagnostics: ChannelDiagnosis[] = [
    {
      key: 'webhook',
      label: webhookProvider === 'Discord' ? 'Discord (Webhook)' : 'Discord / Webhook',
      state: config.channels.webhook
        ? 'active'
        : !webhookRaw
          ? 'disabled'
          : 'invalid_format',
      hint: config.channels.webhook
        ? `Chave reconhecida (${webhookProvider || 'Webhook'}).`
        : !webhookRaw
          ? 'Desativado no servidor.'
          : 'URL inválida ou interna — informe uma URL https:// pública válida.',
    },
    {
      key: 'telegram',
      label: 'Telegram Bot',
      state: config.channels.telegram
        ? 'active'
        : !tgTokenRaw && !tgChatIdRaw
          ? 'disabled'
          : !tgTokenRaw || !tgChatIdRaw
            ? 'incomplete'
            : 'invalid_format',
      hint: config.channels.telegram
        ? 'Token e Chat ID com formato válido.'
        : !tgTokenRaw && !tgChatIdRaw
          ? 'Desativado no servidor.'
          : !tgTokenRaw || !tgChatIdRaw
            ? 'Preencha TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID juntos.'
            : 'Formato inválido: confira token (id:chave) e Chat ID numérico.',
    },
    {
      key: 'resendEmail',
      label: 'Resend (E-mail)',
      state: config.channels.resendEmail
        ? 'active'
        : !resendRaw
          ? 'disabled'
          : 'invalid_format',
      hint: config.channels.resendEmail
        ? `Chave válida; remetente configurado: ${config.resendFrom}.`
        : !resendRaw
          ? 'Desativado no servidor.'
          : 'Formato inválido: a RESEND_API_KEY deve iniciar com re_.',
    },
    {
      key: 'whatsappCallMeBot',
      label: 'WhatsApp (CallMeBot)',
      state: config.channels.whatsappCallMeBot
        ? 'active'
        : !callMeBotRaw
          ? 'disabled'
          : 'invalid_format',
      hint: config.channels.whatsappCallMeBot
        ? 'Chave configurada.'
        : !callMeBotRaw
          ? 'Desativado intencionalmente.'
          : 'Formato inválido para CALLMEBOT_API_KEY.',
    },
    {
      key: 'whatsappCloud',
      label: 'WhatsApp Cloud API',
      state: config.channels.whatsappCloud
        ? 'active'
        : !waTokenRaw && !waPhoneIdRaw
          ? 'disabled'
          : !waTokenRaw || !waPhoneIdRaw
            ? 'incomplete'
            : 'invalid_format',
      hint: config.channels.whatsappCloud
        ? 'Token e Phone ID configurados.'
        : !waTokenRaw && !waPhoneIdRaw
          ? 'Desativado intencionalmente.'
          : !waTokenRaw || !waPhoneIdRaw
            ? 'Falta WHATSAPP_CLOUD_TOKEN ou WHATSAPP_PHONE_NUMBER_ID.'
            : 'Formato inválido de token ou Phone Number ID.',
    },
  ];

  return { config, webhookProvider, diagnostics };
}

export function buildWebhookRequestBody(
  webhookUrl: string,
  input: WebhookPayloadInput,
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    event: input.event,
    protocol: input.protocol,
    targetPhone: input.targetPhone,
    targetEmail: input.targetEmail,
    visitor: input.visitor,
    profession: input.profession,
    topic: input.topic,
    preferredChannel: input.preferredChannel,
    bestTime: input.bestTime,
    message: input.message,
    createdAtIso: input.createdAtIso,
  };

  const provider = detectWebhookProvider(webhookUrl);
  if (provider === 'Discord') {
    base.content = input.plainText.slice(0, 1900);
  } else if (provider === 'Slack') {
    base.text = input.plainText.slice(0, 3000);
  }

  return base;
}
