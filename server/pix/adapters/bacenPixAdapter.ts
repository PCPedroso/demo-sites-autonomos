import crypto from 'node:crypto';
import https from 'node:https';
import QRCode from 'qrcode';
import type { PixChargeStatus, PixProviderId } from '../../../src/pix/types.ts';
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

type BacenProviderId = 'efi' | 'inter' | 'bb' | 'sicoob' | 'sicredi';

interface BacenEndpointConfig {
  prodBaseUrl: string;
  sandboxBaseUrl: string;
  tokenPath: string;
  cobPathPrefix: string;
  tokenAuthStyle: 'basic_json' | 'basic_form';
  scope: string;
}

const BACEN_ENDPOINTS: Record<BacenProviderId, BacenEndpointConfig> = {
  efi: {
    prodBaseUrl: 'https://pix.api.efipay.com.br',
    sandboxBaseUrl: 'https://pix-h.api.efipay.com.br',
    tokenPath: '/oauth/token',
    cobPathPrefix: '/v2/cob',
    tokenAuthStyle: 'basic_json',
    scope: 'cob.write cob.read pix.read webhook.write',
  },
  inter: {
    prodBaseUrl: 'https://cdpj.partners.bancointer.com.br/pix/v2',
    sandboxBaseUrl: 'https://cdpj-sandbox.partners.bancointer.com.br/pix/v2',
    tokenPath: '/oauth/v2/token',
    cobPathPrefix: '/cob',
    tokenAuthStyle: 'basic_form',
    scope: 'cob.write cob.read pix.read webhook.write',
  },
  bb: {
    prodBaseUrl: 'https://api.bb.com.br/pix/v2',
    sandboxBaseUrl: 'https://api.sandbox.bb.com.br/pix/v2',
    tokenPath: '/oauth/token',
    cobPathPrefix: '/cob',
    tokenAuthStyle: 'basic_form',
    scope: 'cob.write cob.read pix.read',
  },
  sicoob: {
    prodBaseUrl: 'https://api.sicoob.com.br/pix/api/v2',
    sandboxBaseUrl: 'https://sandbox.sicoob.com.br/sicoob/sandbox/pix/api/v2',
    tokenPath: '/oauth/token',
    cobPathPrefix: '/cob',
    tokenAuthStyle: 'basic_form',
    scope: 'cob.write cob.read pix.read',
  },
  sicredi: {
    prodBaseUrl: 'https://api-pix.sicredi.com.br/api/v2',
    sandboxBaseUrl: 'https://api-pix-h.sicredi.com.br/api/v2',
    tokenPath: '/oauth/token',
    cobPathPrefix: '/cob',
    tokenAuthStyle: 'basic_form',
    scope: 'cob.write cob.read pix.read',
  },
};

function generateBacenTxid(seed: string): string {
  const hash = crypto.createHash('sha256').update(seed).digest('hex').toUpperCase();
  return `AM${hash.slice(0, 28)}`;
}

function mapBacenStatus(rawStatus: string | undefined): PixChargeStatus {
  const s = (rawStatus || '').toUpperCase();
  if (s === 'CONCLUIDA') return 'pago';
  if (s === 'REMOVIDA_PELO_USUARIO_RECEBEDOR' || s === 'REMOVIDA_PELO_PSP') {
    return 'cancelado';
  }
  return 'pendente';
}

function mTlsRequest(params: {
  url: string;
  method: 'GET' | 'POST' | 'PUT';
  headers: Record<string, string>;
  body?: string;
  certPem?: string;
  keyPem?: string;
}): Promise<{ status: number; data: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(params.url);
    const agent =
      params.certPem && params.keyPem
        ? new https.Agent({
            cert: params.certPem,
            key: params.keyPem,
            rejectUnauthorized: true,
          })
        : undefined;

    const req = https.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: `${parsed.pathname}${parsed.search}`,
        method: params.method,
        headers: params.headers,
        agent,
        timeout: 12000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let json: Record<string, unknown> = {};
          try {
            json = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
          } catch {
            json = { raw };
          }
          resolve({ status: res.statusCode || 500, data: json });
        });
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error('Tempo limite excedido ao comunicar com o provedor Pix.'));
    });
    req.on('error', (err) => reject(err));
    if (params.body) req.write(params.body);
    req.end();
  });
}

async function fetchBacenOAuthToken(
  cfg: BacenEndpointConfig,
  creds: Extract<DecryptedProviderCredentials, { clientId: string }>,
): Promise<string> {
  const baseUrl = creds.sandbox ? cfg.sandboxBaseUrl : cfg.prodBaseUrl;
  const basic = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64');

  const isJson = cfg.tokenAuthStyle === 'basic_json';
  const body = isJson
    ? JSON.stringify({ grant_type: 'client_credentials' })
    : new URLSearchParams({
        grant_type: 'client_credentials',
        scope: cfg.scope,
      }).toString();

  const headers: Record<string, string> = {
    Authorization: `Basic ${basic}`,
    'Content-Type': isJson ? 'application/json' : 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  };

  const tokenUrl = `${baseUrl}${cfg.tokenPath}`;
  const res = await mTlsRequest({
    url: tokenUrl,
    method: 'POST',
    headers,
    body,
    certPem: creds.certPem,
    keyPem: creds.keyPem,
  });

  const accessToken =
    typeof res.data.access_token === 'string' ? res.data.access_token : '';
  if (res.status < 200 || res.status >= 300 || !accessToken) {
    const errMsg =
      typeof res.data.error_description === 'string'
        ? res.data.error_description
        : typeof res.data.mensagem === 'string'
          ? res.data.mensagem
          : `Falha na autenticação OAuth/mTLS (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }
  return accessToken;
}

export class BacenPixProvider implements PixPaymentProvider {
  readonly providerId: PixProviderId;
  readonly supportsAutoConfirmation = true;

  constructor(providerId: BacenProviderId) {
    this.providerId = providerId;
  }

  private getConfig(): BacenEndpointConfig {
    return BACEN_ENDPOINTS[this.providerId as BacenProviderId];
  }

  private assertCredentials(
    credentials: DecryptedProviderCredentials,
  ): Extract<DecryptedProviderCredentials, { clientId: string }> {
    if (
      credentials.provedor === 'mercadopago' ||
      credentials.provedor === 'brcode_estatico' ||
      credentials.provedor !== this.providerId
    ) {
      throw new Error(`Credenciais incompatíveis com o provedor ${this.providerId}.`);
    }
    if (!credentials.certPem || !credentials.keyPem) {
      throw new Error(
        'Certificado digital mTLS (.pem) e chave privada não informados. Envie ambos no assistente para autenticar com o banco.',
      );
    }
    if (credentials.certExpiresAtIso) {
      const exp = Date.parse(credentials.certExpiresAtIso);
      if (Number.isFinite(exp) && exp < Date.now()) {
        throw new Error(
          'Seu certificado mTLS venceu. Gere um novo certificado no painel do banco e atualize aqui.',
        );
      }
    }
    return credentials;
  }

  async criarCobrancaPix(params: CreatePixChargeParams): Promise<CreatePixChargeResult> {
    const creds = this.assertCredentials(params.credentials);
    const cfg = this.getConfig();
    const token = await fetchBacenOAuthToken(cfg, creds);
    const baseUrl = creds.sandbox ? cfg.sandboxBaseUrl : cfg.prodBaseUrl;
    const txid = generateBacenTxid(params.identificadorInterno);

    const devAppQuery =
      creds.provedor === 'bb' && creds.developerAppKey
        ? `?gw-dev-app-key=${encodeURIComponent(creds.developerAppKey)}`
        : '';

    const payload = {
      calendario: {
        expiracao: Math.max(300, Math.min(86400, params.expiracaoSegundos)),
      },
      valor: {
        original: (params.valorCentavos / 100).toFixed(2),
      },
      chave: creds.chavePix,
      solicitacaoPagador: params.descricao.slice(0, 140),
    };

    const res = await mTlsRequest({
      url: `${baseUrl}${cfg.cobPathPrefix}/${txid}${devAppQuery}`,
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      certPem: creds.certPem,
      keyPem: creds.keyPem,
    });

    if (res.status < 200 || res.status >= 300) {
      const msg =
        typeof res.data.detail === 'string'
          ? res.data.detail
          : typeof res.data.mensagem === 'string'
            ? res.data.mensagem
            : `Falha ao criar cobrança Pix (${this.providerId} HTTP ${res.status}).`;
      throw new Error(msg);
    }

    const qrCode =
      typeof res.data.pixCopiaECola === 'string' ? res.data.pixCopiaECola : '';
    const qrCodeBase64 = qrCode
      ? await QRCode.toDataURL(qrCode, { width: 320, margin: 2 })
      : '';
    const expiraEmIso = new Date(
      Date.now() + Math.max(300, params.expiracaoSegundos) * 1000,
    ).toISOString();

    return {
      idExterno: txid,
      txid,
      status: mapBacenStatus(typeof res.data.status === 'string' ? res.data.status : undefined),
      automatico: true,
      qrCode,
      qrCodeBase64,
      ticketUrl: '',
      expiraEmIso,
    };
  }

  async consultarCobranca(
    idExterno: string,
    credentials: DecryptedProviderCredentials,
  ): Promise<ConsultPixChargeResult> {
    const creds = this.assertCredentials(credentials);
    const cfg = this.getConfig();
    const token = await fetchBacenOAuthToken(cfg, creds);
    const baseUrl = creds.sandbox ? cfg.sandboxBaseUrl : cfg.prodBaseUrl;
    const devAppQuery =
      creds.provedor === 'bb' && creds.developerAppKey
        ? `?gw-dev-app-key=${encodeURIComponent(creds.developerAppKey)}`
        : '';

    const res = await mTlsRequest({
      url: `${baseUrl}${cfg.cobPathPrefix}/${encodeURIComponent(idExterno)}${devAppQuery}`,
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      certPem: creds.certPem,
      keyPem: creds.keyPem,
    });

    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Falha ao consultar cobrança ${idExterno} (${this.providerId} HTTP ${res.status}).`);
    }

    const pixList = Array.isArray(res.data.pix) ? res.data.pix : [];
    const firstPix = (pixList[0] && typeof pixList[0] === 'object'
      ? pixList[0]
      : null) as { valor?: string; horario?: string } | null;
    const paidCents = firstPix?.valor ? Math.round(Number(firstPix.valor) * 100) : null;

    return {
      idExterno,
      status: mapBacenStatus(typeof res.data.status === 'string' ? res.data.status : undefined),
      valorPagoCentavos: Number.isFinite(paidCents) ? paidCents : null,
      pagoEmIso: firstPix?.horario || null,
    };
  }

  async tratarWebhook(
    requisicao: WebhookIncomingRequest,
  ): Promise<NormalizedWebhookNotification | null> {
    const body = (requisicao.body && typeof requisicao.body === 'object'
      ? requisicao.body
      : {}) as {
      pix?: Array<{ txid?: string; endToEndId?: string }>;
    };
    const first = body.pix?.[0];
    if (!first?.txid) return null;
    const txid = String(first.txid).trim();
    const e2e = String(first.endToEndId || txid);
    return {
      eventId: e2e,
      dedupeKey: `${this.providerId}:pix:${txid}:${e2e}`,
      idExterno: txid,
      action: 'pix.received',
      // Em produção, o endpoint de webhook Bacen deve estar atrás de validação mTLS no proxy/load balancer
      assinaturaValida: true,
    };
  }

  async testarConexao(
    credentials: DecryptedProviderCredentials,
  ): Promise<ProviderConnectionTestResult> {
    try {
      const creds = this.assertCredentials(credentials);
      const cfg = this.getConfig();
      await fetchBacenOAuthToken(cfg, creds);
      return {
        ok: true,
        message: `Autenticação OAuth + mTLS validada com sucesso (${this.providerId.toUpperCase()}).`,
        externalAccountLabel: creds.chavePix,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Falha ao autenticar com as credenciais mTLS informadas.',
      };
    }
  }
}
