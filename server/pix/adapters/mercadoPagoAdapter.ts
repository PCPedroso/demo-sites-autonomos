import QRCode from 'qrcode';
import type { PixChargeStatus } from '../../../src/pix/types.ts';
import { verifyMercadoPagoWebhookSignature } from '../crypto.ts';
import type {
  ConsultPixChargeResult,
  CreatePixChargeParams,
  CreatePixChargeResult,
  DecryptedProviderCredentials,
  NormalizedWebhookNotification,
  PixPaymentProvider,
  ProviderConnectionTestResult,
  WebhookIncomingRequest,
} from '../providerInterface.ts';

const MP_API_BASE = 'https://api.mercadopago.com';
const MP_AUTH_BASE = 'https://auth.mercadopago.com/authorization';

function mapMercadoPagoStatus(rawStatus: string | undefined): PixChargeStatus {
  const s = (rawStatus || '').toLowerCase();
  if (s === 'approved') return 'pago';
  if (s === 'cancelled') return 'cancelado';
  if (s === 'refunded' || s === 'charged_back') return 'estornado';
  if (s === 'rejected' || s === 'expired') return 'expirado';
  return 'pendente';
}

function getHeaderCaseInsensitive(
  headers: Record<string, string | string[] | undefined>,
  target: string,
): string | undefined {
  const lower = target.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? v[0] : v;
    }
  }
  return undefined;
}

export function buildMercadoPagoOAuthAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const qs = new URLSearchParams({
    client_id: params.clientId,
    response_type: 'code',
    platform_id: 'mp',
    state: params.state,
    redirect_uri: params.redirectUri,
  });
  return `${MP_AUTH_BASE}?${qs.toString()}`;
}

export interface MercadoPagoOAuthTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  user_id?: number;
  token_type?: string;
}

export async function exchangeMercadoPagoOAuthCode(params: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}): Promise<MercadoPagoOAuthTokenResponse> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: params.redirectUri,
  });

  const res = await fetch(`${MP_API_BASE}/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(10000),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<MercadoPagoOAuthTokenResponse> & {
    message?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description ||
        data.message ||
        `Falha ao trocar código OAuth do Mercado Pago (HTTP ${res.status}).`,
    );
  }
  return data as MercadoPagoOAuthTokenResponse;
}

export async function refreshMercadoPagoOAuthToken(params: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<MercadoPagoOAuthTokenResponse> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    grant_type: 'refresh_token',
    refresh_token: params.refreshToken,
  });

  const res = await fetch(`${MP_API_BASE}/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(10000),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<MercadoPagoOAuthTokenResponse> & {
    message?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description ||
        data.message ||
        `Falha ao renovar token OAuth do Mercado Pago (HTTP ${res.status}).`,
    );
  }
  return data as MercadoPagoOAuthTokenResponse;
}

async function ensureValidMpCredentials(
  credentials: DecryptedProviderCredentials,
): Promise<{
  accessToken: string;
  updated?: DecryptedProviderCredentials;
}> {
  if (credentials.provedor !== 'mercadopago') {
    throw new Error('Credenciais incompatíveis com Mercado Pago.');
  }

  const expiresMs = credentials.tokenExpiresAtIso
    ? Date.parse(credentials.tokenExpiresAtIso)
    : Number.NaN;
  const nearExpiry =
    Number.isFinite(expiresMs) && expiresMs - Date.now() < 24 * 60 * 60 * 1000;

  if (
    nearExpiry &&
    credentials.refreshToken &&
    process.env.MERCADO_PAGO_CLIENT_ID &&
    process.env.MERCADO_PAGO_CLIENT_SECRET
  ) {
    const refreshed = await refreshMercadoPagoOAuthToken({
      clientId: process.env.MERCADO_PAGO_CLIENT_ID.trim(),
      clientSecret: process.env.MERCADO_PAGO_CLIENT_SECRET.trim(),
      refreshToken: credentials.refreshToken,
    });
    const nextExpIso = refreshed.expires_in
      ? new Date(Date.now() + refreshed.expires_in * 1000).toISOString()
      : credentials.tokenExpiresAtIso;
    const updated: DecryptedProviderCredentials = {
      ...credentials,
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token || credentials.refreshToken,
      tokenExpiresAtIso: nextExpIso,
    };
    return { accessToken: refreshed.access_token, updated };
  }

  return { accessToken: credentials.accessToken };
}

export class MercadoPagoPixProvider implements PixPaymentProvider {
  readonly providerId = 'mercadopago' as const;
  readonly supportsAutoConfirmation = true;

  async criarCobrancaPix(params: CreatePixChargeParams): Promise<CreatePixChargeResult> {
    const { accessToken, updated } = await ensureValidMpCredentials(params.credentials);
    const amountBrl = Number((params.valorCentavos / 100).toFixed(2));
    const expDateIso = new Date(
      Date.now() + Math.max(300, params.expiracaoSegundos) * 1000,
    ).toISOString();

    const payload: Record<string, unknown> = {
      transaction_amount: amountBrl,
      description: params.descricao.slice(0, 140),
      payment_method_id: 'pix',
      external_reference: params.identificadorInterno,
      date_of_expiration: expDateIso,
      payer: {
        email:
          params.pagadorEmail && params.pagadorEmail.includes('@')
            ? params.pagadorEmail
            : 'pagador@pix.local',
        first_name: (params.pagadorNome || 'Cliente').slice(0, 60),
      },
    };
    if (params.notificationUrl && params.notificationUrl.startsWith('https://')) {
      payload.notification_url = params.notificationUrl;
    }

    const res = await fetch(`${MP_API_BASE}/v1/payments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': params.identificadorInterno,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });

    const data = (await res.json().catch(() => ({}))) as {
      id?: number | string;
      status?: string;
      date_of_expiration?: string;
      point_of_interaction?: {
        transaction_data?: {
          qr_code?: string;
          qr_code_base64?: string;
          ticket_url?: string;
        };
      };
      message?: string;
      cause?: Array<{ description?: string }>;
    };

    if (!res.ok || !data.id) {
      const detail =
        data.cause?.[0]?.description ||
        data.message ||
        `Erro ao criar cobrança Pix no Mercado Pago (HTTP ${res.status}).`;
      throw new Error(detail);
    }

    const txData = data.point_of_interaction?.transaction_data;
    const qrCode = txData?.qr_code || '';
    let qrCodeBase64 = txData?.qr_code_base64
      ? `data:image/png;base64,${txData.qr_code_base64}`
      : '';
    if (!qrCodeBase64 && qrCode) {
      qrCodeBase64 = await QRCode.toDataURL(qrCode, { width: 320, margin: 2 });
    }

    return {
      idExterno: String(data.id),
      txid: String(data.id),
      status: mapMercadoPagoStatus(data.status),
      automatico: true,
      qrCode,
      qrCodeBase64,
      ticketUrl: txData?.ticket_url || '',
      expiraEmIso: data.date_of_expiration || expDateIso,
      updatedCredentials: updated,
    };
  }

  async consultarCobranca(
    idExterno: string,
    credentials: DecryptedProviderCredentials,
  ): Promise<ConsultPixChargeResult> {
    const { accessToken, updated } = await ensureValidMpCredentials(credentials);
    const res = await fetch(`${MP_API_BASE}/v1/payments/${encodeURIComponent(idExterno)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    });

    const data = (await res.json().catch(() => ({}))) as {
      id?: number | string;
      status?: string;
      transaction_amount?: number;
      date_approved?: string;
      external_reference?: string;
      message?: string;
    };

    if (!res.ok || !data.id) {
      throw new Error(
        data.message || `Falha ao consultar pagamento ${idExterno} no Mercado Pago (HTTP ${res.status}).`,
      );
    }

    const paidCents =
      typeof data.transaction_amount === 'number'
        ? Math.round(data.transaction_amount * 100)
        : null;

    return {
      idExterno: String(data.id),
      status: mapMercadoPagoStatus(data.status),
      valorPagoCentavos: paidCents,
      pagoEmIso: data.date_approved || null,
      externalReference: data.external_reference || undefined,
      updatedCredentials: updated,
    };
  }

  async tratarWebhook(
    requisicao: WebhookIncomingRequest,
    webhookSecret?: string,
  ): Promise<NormalizedWebhookNotification | null> {
    const bodyObj = (requisicao.body && typeof requisicao.body === 'object'
      ? requisicao.body
      : {}) as {
      id?: number | string;
      type?: string;
      topic?: string;
      action?: string;
      data?: { id?: string | number };
    };

    const queryDataId =
      typeof requisicao.query?.['data.id'] === 'string'
        ? requisicao.query['data.id']
        : typeof requisicao.query?.id === 'string'
          ? requisicao.query.id
          : undefined;
    const bodyDataId =
      bodyObj.data?.id !== undefined ? String(bodyObj.data.id) : undefined;
    const dataId = (queryDataId || bodyDataId || '').trim();

    const eventType = String(bodyObj.type || bodyObj.topic || requisicao.query?.type || '').toLowerCase();
    if (eventType && eventType !== 'payment') {
      return null;
    }
    if (!dataId) {
      return null;
    }

    const sigHeader = getHeaderCaseInsensitive(requisicao.headers, 'x-signature');
    const reqIdHeader = getHeaderCaseInsensitive(requisicao.headers, 'x-request-id');

    const sigCheck = verifyMercadoPagoWebhookSignature({
      signatureHeader: sigHeader,
      requestIdHeader: reqIdHeader,
      dataId,
      secret: webhookSecret,
    });

    const action = String(bodyObj.action || 'payment.updated');
    const eventId = String(bodyObj.id || reqIdHeader || `${dataId}-${Date.now()}`);
    const dedupeKey = `mercadopago:${action}:${dataId}:${reqIdHeader || eventId}`;

    return {
      eventId,
      dedupeKey,
      idExterno: dataId,
      action,
      assinaturaValida: sigCheck.valid,
      rejectionReason: sigCheck.valid ? undefined : sigCheck.reason,
    };
  }

  async testarConexao(
    credentials: DecryptedProviderCredentials,
  ): Promise<ProviderConnectionTestResult> {
    try {
      const { accessToken, updated } = await ensureValidMpCredentials(credentials);
      const res = await fetch(`${MP_API_BASE}/users/me`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8000),
      });
      const data = (await res.json().catch(() => ({}))) as {
        id?: number;
        nickname?: string;
        email?: string;
        message?: string;
      };
      if (!res.ok || !data.id) {
        return {
          ok: false,
          message:
            data.message ||
            `Mercado Pago recusou o token de acesso (HTTP ${res.status}).`,
        };
      }
      return {
        ok: true,
        message: 'Conexão ativa com a conta Mercado Pago.',
        externalAccountLabel: data.nickname || `MP #${data.id}`,
        updatedCredentials: updated,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Falha ao validar conexão com o Mercado Pago.',
      };
    }
  }
}
