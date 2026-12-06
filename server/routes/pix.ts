import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { buildStaticPixBrCode, validatePixKey } from '../../src/pix/brCode.ts';
import {
  getProviderCatalogItem,
  NUBANK_GUIDANCE_NOTE,
  PIX_LGPD_POLICY,
  PIX_PROVIDER_CATALOG,
  type PixChargeRecord,
  type PixFlow1OverviewPayload,
  type PixProfessionalOverviewPayload,
  type PixProviderId,
  type SubscriptionBillingKind,
} from '../../src/pix/types.ts';
import { DOC_ID_RE, sanitizeLine } from '../firebaseConfig.ts';
import {
  getAdminEmail,
  getSignedUser,
  requireAdmin,
  requireSignedInUser,
} from '../middleware/auth.ts';
import {
  buildMercadoPagoOAuthAuthorizeUrl,
  exchangeMercadoPagoOAuthCode,
} from '../pix/adapters/mercadoPagoAdapter.ts';
import {
  checkPixRateLimit,
  createSignedOAuthState,
  isEncryptionKeyConfigured,
  verifySameOriginRequest,
  verifySignedOAuthState,
} from '../pix/crypto.ts';
import type { DecryptedProviderCredentials } from '../pix/providerInterface.ts';
import { getPixProvider } from '../pix/providerRegistry.ts';
import { PixDataStore, pixStore } from '../pix/store.ts';
import { dispatchBackgroundAlert } from '../services/alertsDispatcher.ts';

function getAppBaseUrl(req: Request, env: NodeJS.ProcessEnv = process.env): string {
  const configured = (env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto =
    typeof protoHeader === 'string'
      ? protoHeader.split(',')[0].trim()
      : req.protocol || 'http';
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  return `${proto}://${host}`;
}

function getMercadoPagoOAuthConfig(env: NodeJS.ProcessEnv = process.env): {
  clientId: string;
  clientSecret: string;
  configured: boolean;
} {
  const clientId = (env.MERCADO_PAGO_CLIENT_ID || '').trim();
  const clientSecret = (env.MERCADO_PAGO_CLIENT_SECRET || '').trim();
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
  };
}

function getPlatformFlow1Credentials(
  env: NodeJS.ProcessEnv = process.env,
): Extract<DecryptedProviderCredentials, { provedor: 'mercadopago' }> | null {
  const accessToken = (env.MERCADO_PAGO_ACCESS_TOKEN || '').trim();
  if (!accessToken) return null;
  return {
    provedor: 'mercadopago',
    accessToken,
    webhookSecret: (env.MERCADO_PAGO_WEBHOOK_SECRET || '').trim() || undefined,
  };
}

function getSupportChannelHint(env: NodeJS.ProcessEnv = process.env): string {
  return (env.PIX_SUPPORT_URL || '').trim() || 'Atendimento direto no site';
}

function parseProviderId(raw: unknown): PixProviderId | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase() as PixProviderId;
  return PIX_PROVIDER_CATALOG.some((p) => p.id === clean) ? clean : null;
}

function getProfessionalChargeStats(charges: PixChargeRecord[]) {
  let pagas = 0;
  let pendentes = 0;
  let expiradas = 0;
  let totalRecebidoCentavos = 0;
  for (const c of charges) {
    if (c.status === 'pago') {
      pagas += 1;
      if (!c.isTeste) {
        totalRecebidoCentavos += c.valorPagoCentavos ?? c.valorCentavos;
      }
    } else if (c.status === 'pendente') {
      pendentes += 1;
    } else if (c.status === 'expirado') {
      expiradas += 1;
    }
  }
  return {
    total: charges.length,
    pagas,
    pendentes,
    expiradas,
    totalRecebidoCentavos,
  };
}

export async function processPixWebhookNotification(params: {
  store: PixDataStore;
  providerId: PixProviderId;
  headers: Record<string, string | string[] | undefined>;
  query: Record<string, unknown>;
  body: unknown;
  env?: NodeJS.ProcessEnv;
}): Promise<{ processed: boolean; status: string }> {
  const env = params.env || process.env;
  const provider = getPixProvider(params.providerId);
  if (!provider.supportsAutoConfirmation) {
    return { processed: false, status: 'provider_without_webhook' };
  }

  const platformSecret =
    params.providerId === 'mercadopago'
      ? (env.MERCADO_PAGO_WEBHOOK_SECRET || '').trim()
      : undefined;

  const normalized = await provider.tratarWebhook(
    {
      headers: params.headers,
      query: params.query,
      body: params.body,
    },
    platformSecret,
  );

  if (!normalized) {
    return { processed: false, status: 'ignored_event' };
  }

  if (!normalized.assinaturaValida) {
    params.store.recordWebhookEvent({
      eventId: normalized.eventId,
      dedupeKey: normalized.dedupeKey,
      provedor: params.providerId,
      fluxo: 'plataforma_assinatura',
      idExterno: normalized.idExterno,
      identificadorInterno: '',
      assinaturaValida: false,
      confirmadoNaApi: false,
      duplicado: false,
      statusAnterior: null,
      statusNovo: null,
      detalhe: normalized.rejectionReason || 'Assinatura do webhook rejeitada.',
      recebidoEmIso: new Date().toISOString(),
    });
    params.store.addAuditLog({
      fluxo: 'sistema',
      profissionalUid: 'sistema',
      atorEmail: 'webhook',
      acao: 'webhook_rejeitado',
      detalhe: `Webhook ${params.providerId} (${normalized.idExterno}) rejeitado: ${normalized.rejectionReason || 'assinatura inválida'}.`,
    });
    return { processed: false, status: 'invalid_signature' };
  }

  if (params.store.hasProcessedWebhookDedupeKey(normalized.dedupeKey)) {
    params.store.recordWebhookEvent({
      eventId: normalized.eventId,
      dedupeKey: normalized.dedupeKey,
      provedor: params.providerId,
      fluxo: 'plataforma_assinatura',
      idExterno: normalized.idExterno,
      identificadorInterno: '',
      assinaturaValida: true,
      confirmadoNaApi: false,
      duplicado: true,
      statusAnterior: null,
      statusNovo: null,
      detalhe: 'Evento duplicado ignorado com idempotência.',
      recebidoEmIso: new Date().toISOString(),
    });
    return { processed: false, status: 'duplicate_ignored' };
  }

  const charge = params.store.findChargeByExternalId(params.providerId, normalized.idExterno);
  if (!charge) {
    params.store.recordWebhookEvent({
      eventId: normalized.eventId,
      dedupeKey: normalized.dedupeKey,
      provedor: params.providerId,
      fluxo: 'plataforma_assinatura',
      idExterno: normalized.idExterno,
      identificadorInterno: '',
      assinaturaValida: true,
      confirmadoNaApi: false,
      duplicado: false,
      statusAnterior: null,
      statusNovo: null,
      detalhe: 'Cobrança não encontrada localmente para o ID externo recebido.',
      recebidoEmIso: new Date().toISOString(),
    });
    return { processed: false, status: 'charge_not_found' };
  }

  // Seleciona estritamente a credencial do fluxo correto (Fluxo 1 = plataforma; Fluxo 2 = conta do profissional)
  let credentials: DecryptedProviderCredentials | null = null;
  if (charge.fluxo === 'plataforma_assinatura') {
    credentials = getPlatformFlow1Credentials(env);
  } else {
    const decrypted = params.store.getDecryptedCredentials(charge.profissionalUid, env);
    credentials = decrypted?.credentials || null;
  }

  if (!credentials) {
    params.store.recordWebhookEvent({
      eventId: normalized.eventId,
      dedupeKey: normalized.dedupeKey,
      provedor: params.providerId,
      fluxo: charge.fluxo,
      idExterno: normalized.idExterno,
      identificadorInterno: charge.identificadorInterno,
      assinaturaValida: true,
      confirmadoNaApi: false,
      duplicado: false,
      statusAnterior: charge.status,
      statusNovo: charge.status,
      detalhe: 'Credenciais indisponíveis para consultar o status ativo na API do provedor.',
      recebidoEmIso: new Date().toISOString(),
    });
    return { processed: false, status: 'missing_credentials' };
  }

  try {
    // REGRA DE SEGURANÇA: nunca liberar apenas pelo webhook — consultar diretamente a API do provedor!
    const apiResult = await provider.consultarCobranca(normalized.idExterno, credentials);
    if (apiResult.updatedCredentials && charge.fluxo === 'profissional_direto') {
      const tokenExp =
        apiResult.updatedCredentials.provedor === 'mercadopago'
          ? apiResult.updatedCredentials.tokenExpiresAtIso
          : null;
      params.store.updateEncryptedCredentials(
        charge.profissionalUid,
        apiResult.updatedCredentials,
        tokenExp,
        env,
      );
    }

    const prevStatus = charge.status;
    let nextStatus = apiResult.status;

    if (apiResult.status === 'pago') {
      const paidCents = apiResult.valorPagoCentavos ?? 0;
      const confirmed = params.store.applyConfirmedChargePayment({
        identificadorInterno: charge.identificadorInterno,
        valorPagoCentavos: paidCents,
        pagoEmIso: apiResult.pagoEmIso,
        atorEmail: `webhook:${params.providerId}`,
        manual: false,
      });
      if (confirmed.amountMismatch) {
        nextStatus = prevStatus;
      } else if (confirmed.subscriptionActivated) {
        void dispatchBackgroundAlert({
          protocol: charge.identificadorInterno.slice(0, 14),
          name: confirmed.subscriptionActivated.profissionalNome,
          phone: confirmed.subscriptionActivated.siteSlug,
          email: confirmed.subscriptionActivated.profissionalEmail,
          profession: 'Pix Fluxo 1',
          topic: 'Pagamento Pix confirmado — site liberado/renovado',
          preferredChannel: 'Webhook Mercado Pago',
          bestTime: 'Imediato',
          message: `Cobrança ${charge.identificadorInterno} confirmada via API (${(charge.valorCentavos / 100).toFixed(2)} BRL). Site ${confirmed.subscriptionActivated.siteSlug} ativo.`,
          isFollowUp: false,
        });
      }
    } else if (apiResult.status !== prevStatus) {
      params.store.updateChargeStatus(charge.identificadorInterno, apiResult.status);
    }

    params.store.recordWebhookEvent({
      eventId: normalized.eventId,
      dedupeKey: normalized.dedupeKey,
      provedor: params.providerId,
      fluxo: charge.fluxo,
      idExterno: normalized.idExterno,
      identificadorInterno: charge.identificadorInterno,
      assinaturaValida: true,
      confirmadoNaApi: true,
      duplicado: false,
      statusAnterior: prevStatus,
      statusNovo: nextStatus,
      detalhe: `Confirmado via API do provedor (${prevStatus} → ${nextStatus}).`,
      recebidoEmIso: new Date().toISOString(),
    });
    return { processed: true, status: nextStatus };
  } catch (err) {
    params.store.recordWebhookEvent({
      eventId: normalized.eventId,
      dedupeKey: normalized.dedupeKey,
      provedor: params.providerId,
      fluxo: charge.fluxo,
      idExterno: normalized.idExterno,
      identificadorInterno: charge.identificadorInterno,
      assinaturaValida: true,
      confirmadoNaApi: false,
      duplicado: false,
      statusAnterior: charge.status,
      statusNovo: charge.status,
      detalhe: err instanceof Error ? err.message : 'Erro ao consultar API após webhook.',
      recebidoEmIso: new Date().toISOString(),
    });
    return { processed: false, status: 'api_lookup_error' };
  }
}

export function createPixRouter(
  store: PixDataStore = pixStore,
  env: NodeJS.ProcessEnv = process.env,
): Router {
  const router = Router();

  // Catálogo público de provedores e textos LGPD (sem nenhum segredo)
  router.get('/api/pix/catalog', (req: Request, res: Response) => {
    const mpOAuth = getMercadoPagoOAuthConfig(env);
    const callbackUrl = `${getAppBaseUrl(req, env)}/api/pix/oauth/mercadopago/callback`;
    res.json({
      ok: true,
      providers: PIX_PROVIDER_CATALOG,
      nubankGuidance: NUBANK_GUIDANCE_NOTE,
      lgpd: PIX_LGPD_POLICY,
      mercadoPagoOAuthAvailable: mpOAuth.configured,
      oauthCallbackUrl: callbackUrl,
      supportChannelHint: getSupportChannelHint(env),
    });
  });

  // =========================================================================
  // FLUXO 2: Painel do Profissional ("Receba por Pix") — Isolado por uid
  // =========================================================================

  router.get(
    '/api/pix/pro/status',
    requireSignedInUser,
    (req: Request, res: Response) => {
      const user = getSignedUser(res);
      store.upsertProfessional({
        uid: user.uid,
        email: user.email,
        nome: user.name,
      });
      const connection = store.getConnectionSummary(user.uid);
      const charges = store.listChargesForProfessional(user.uid, 30);
      const mpOAuth = getMercadoPagoOAuthConfig(env);
      const payload: PixProfessionalOverviewPayload = {
        connection,
        charges,
        stats: getProfessionalChargeStats(charges),
        auditLogs: store.listAuditLogs({
          fluxo: 'profissional_direto',
          profissionalUid: user.uid,
          max: 25,
        }),
        mercadoPagoOAuthAvailable: mpOAuth.configured,
        oauthCallbackUrl: `${getAppBaseUrl(req, env)}/api/pix/oauth/mercadopago/callback`,
        supportChannelHint: getSupportChannelHint(env),
      };
      res.json({ ok: true, ...payload });
    },
  );

  router.post(
    '/api/pix/pro/oauth/mercadopago/url',
    requireSignedInUser,
    (req: Request, res: Response) => {
      if (!verifySameOriginRequest(req.headers)) {
        res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada (CSRF).' });
        return;
      }
      const user = getSignedUser(res);
      const mpOAuth = getMercadoPagoOAuthConfig(env);
      const callbackUrl = `${getAppBaseUrl(req, env)}/api/pix/oauth/mercadopago/callback`;
      if (!mpOAuth.configured) {
        res.status(400).json({
          ok: false,
          callbackUrl,
          error:
            'MERCADO_PAGO_CLIENT_ID e MERCADO_PAGO_CLIENT_SECRET ainda não foram configurados nas variáveis do servidor.',
        });
        return;
      }

      const state = createSignedOAuthState(user.uid, user.email, env);
      const url = buildMercadoPagoOAuthAuthorizeUrl({
        clientId: mpOAuth.clientId,
        redirectUri: callbackUrl,
        state,
      });
      store.addAuditLog({
        fluxo: 'profissional_direto',
        profissionalUid: user.uid,
        atorEmail: user.email,
        acao: 'conexao_iniciada',
        detalhe: 'Iniciou autorização OAuth com Mercado Pago.',
      });
      res.json({ ok: true, url, callbackUrl });
    },
  );

  const handleMpOAuthCallback = async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const oauthErr = typeof req.query.error === 'string' ? req.query.error.trim() : '';

    const renderPopupPage = (ok: boolean, message: string) => {
      const safeJson = JSON.stringify({
        type: ok ? 'PIX_MP_OAUTH_SUCCESS' : 'PIX_MP_OAUTH_ERROR',
        provider: 'mercadopago',
        message,
      }).replace(/</g, '\\u003c');
      return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Conexão Mercado Pago</title><style>body{font-family:system-ui,sans-serif;background:#0B1120;color:#F8FAFC;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center}.card{max-width:420px;background:#131C31;border:1px solid #334155;border-radius:14px;padding:24px}</style></head><body><div class="card"><h2>${ok ? 'Conta Mercado Pago conectada!' : 'Não foi possível concluir a conexão'}</h2><p>${message.replace(/</g, '&lt;')}</p><p style="font-size:12px;color:#94A3B8">Esta janela pode ser fechada.</p></div><script>if(window.opener){window.opener.postMessage(${safeJson},'*');setTimeout(function(){window.close();},600);}</script></body></html>`;
    };

    if (oauthErr) {
      res.status(400).type('text/html; charset=utf-8').send(
        renderPopupPage(false, 'Autorização cancelada no Mercado Pago.'),
      );
      return;
    }

    const statePayload = verifySignedOAuthState(state, env);
    if (!statePayload || !code) {
      res.status(400).type('text/html; charset=utf-8').send(
        renderPopupPage(false, 'Sessão OAuth expirada ou inválida. Tente conectar novamente.'),
      );
      return;
    }

    const mpOAuth = getMercadoPagoOAuthConfig(env);
    if (!mpOAuth.configured) {
      res.status(500).type('text/html; charset=utf-8').send(
        renderPopupPage(false, 'Credenciais do aplicativo Mercado Pago não configuradas no servidor.'),
      );
      return;
    }

    try {
      const callbackUrl = `${getAppBaseUrl(req, env)}/api/pix/oauth/mercadopago/callback`;
      const tokens = await exchangeMercadoPagoOAuthCode({
        clientId: mpOAuth.clientId,
        clientSecret: mpOAuth.clientSecret,
        code,
        redirectUri: callbackUrl,
      });

      const credentials: DecryptedProviderCredentials = {
        provedor: 'mercadopago',
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        tokenExpiresAtIso: tokens.expires_in
          ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
          : undefined,
        externalUserId: tokens.user_id ? String(tokens.user_id) : undefined,
      };

      const mpProvider = getPixProvider('mercadopago');
      const testRes = await mpProvider.testarConexao(credentials);

      store.upsertProfessional({
        uid: statePayload.uid,
        email: statePayload.email,
      });
      store.saveConnection({
        profissionalUid: statePayload.uid,
        provedor: 'mercadopago',
        credentials,
        status: testRes.ok ? 'conectado' : 'erro_token',
        contaExternaLabel: testRes.externalAccountLabel || (tokens.user_id ? `MP #${tokens.user_id}` : 'Mercado Pago'),
        tokenExpiraEmIso: credentials.tokenExpiresAtIso || null,
        ultimoErro: testRes.ok ? null : testRes.message,
        env,
      });
      store.addAuditLog({
        fluxo: 'profissional_direto',
        profissionalUid: statePayload.uid,
        atorEmail: statePayload.email,
        acao: testRes.ok ? 'conexao_ativada' : 'conexao_falhou',
        detalhe: testRes.ok
          ? 'Conta Mercado Pago do profissional conectada via OAuth.'
          : testRes.message,
      });

      res.type('text/html; charset=utf-8').send(
        renderPopupPage(
          testRes.ok,
          testRes.ok
            ? 'Conexão confirmada! Volte para o assistente e faça uma cobrança de teste.'
            : testRes.message,
        ),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao conectar conta Mercado Pago.';
      store.addAuditLog({
        fluxo: 'profissional_direto',
        profissionalUid: statePayload.uid,
        atorEmail: statePayload.email,
        acao: 'conexao_falhou',
        detalhe: msg,
      });
      res.status(500).type('text/html; charset=utf-8').send(renderPopupPage(false, msg));
    }
  };

  router.get(
    ['/api/pix/oauth/mercadopago/callback', '/api/pix/oauth/mercadopago/callback/'],
    handleMpOAuthCallback,
  );

  router.post(
    '/api/pix/pro/connect/static',
    requireSignedInUser,
    (req: Request, res: Response) => {
      if (!verifySameOriginRequest(req.headers)) {
        res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada (CSRF).' });
        return;
      }
      const user = getSignedUser(res);
      const ip = req.ip || 'unknown';
      if (!checkPixRateLimit('pro_connect', `${user.uid}:${ip}`, 20, 60_000)) {
        res.status(429).json({ ok: false, error: 'Muitas tentativas. Aguarde um minuto.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const rawKey = typeof body.chavePix === 'string' ? body.chavePix : '';
      const nomeRecebedor = sanitizeLine(body.nomeRecebedor, 25);
      const cidadeRecebedora = sanitizeLine(body.cidadeRecebedora, 15);

      const keyCheck = validatePixKey(rawKey);
      if (!keyCheck.valid) {
        res.status(400).json({ ok: false, error: keyCheck.error });
        return;
      }
      if (nomeRecebedor.length < 2) {
        res.status(400).json({
          ok: false,
          error: 'Informe o nome do recebedor (como aparece no banco, mín. 2 letras).',
        });
        return;
      }
      if (cidadeRecebedora.length < 2) {
        res.status(400).json({
          ok: false,
          error: 'Informe a cidade do recebedor (sem acentos, mín. 2 letras).',
        });
        return;
      }

      try {
        buildStaticPixBrCode({
          pixKey: keyCheck.normalized,
          merchantName: nomeRecebedor,
          merchantCity: cidadeRecebedora,
          amountCents: 100,
          txid: 'TESTE',
        });
      } catch (err) {
        res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Dados inválidos para BR Code.',
        });
        return;
      }

      store.upsertProfessional({ uid: user.uid, email: user.email, nome: user.name });
      const summary = store.saveConnection({
        profissionalUid: user.uid,
        provedor: 'brcode_estatico',
        credentials: {
          provedor: 'brcode_estatico',
          chavePix: keyCheck.normalized,
          nomeRecebedor,
          cidadeRecebedora,
        },
        status: 'conectado',
        chavePixRaw: keyCheck.normalized,
        nomeRecebedor,
        cidadeRecebedora,
        contaExternaLabel: `${nomeRecebedor} (${cidadeRecebedora})`,
        env,
      });

      store.addAuditLog({
        fluxo: 'profissional_direto',
        profissionalUid: user.uid,
        atorEmail: user.email,
        acao: 'conexao_ativada',
        detalhe: 'Modo gratuito BR Code Estático ativado (confirmação manual).',
      });

      res.json({ ok: true, connection: summary });
    },
  );

  router.post(
    '/api/pix/pro/connect/bacen',
    requireSignedInUser,
    async (req: Request, res: Response) => {
      if (!verifySameOriginRequest(req.headers)) {
        res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada (CSRF).' });
        return;
      }
      const user = getSignedUser(res);
      const ip = req.ip || 'unknown';
      if (!checkPixRateLimit('pro_connect', `${user.uid}:${ip}`, 15, 60_000)) {
        res.status(429).json({ ok: false, error: 'Muitas tentativas. Aguarde um minuto.' });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const provedor = parseProviderId(body.provedor);
      if (!provedor || provedor === 'mercadopago' || provedor === 'brcode_estatico') {
        res.status(400).json({ ok: false, error: 'Provedor Bacen inválido.' });
        return;
      }

      const clientId = sanitizeLine(body.clientId, 200);
      const clientSecret = typeof body.clientSecret === 'string' ? body.clientSecret.trim() : '';
      const rawKey = typeof body.chavePix === 'string' ? body.chavePix.trim() : '';
      const certPem = typeof body.certPem === 'string' ? body.certPem.trim() : '';
      const keyPem = typeof body.keyPem === 'string' ? body.keyPem.trim() : '';
      const certExpiresAtIso =
        typeof body.certExpiresAtIso === 'string' && body.certExpiresAtIso.trim()
          ? body.certExpiresAtIso.trim()
          : null;
      const developerAppKey = sanitizeLine(body.developerAppKey, 120);
      const sandbox = body.sandbox === true;

      const keyCheck = validatePixKey(rawKey);
      if (!keyCheck.valid) {
        res.status(400).json({ ok: false, error: keyCheck.error });
        return;
      }
      if (clientId.length < 4 || clientSecret.length < 4) {
        res.status(400).json({
          ok: false,
          error: 'Informe Client ID e Client Secret válidos gerados no portal do seu banco.',
        });
        return;
      }
      if (!certPem.includes('BEGIN CERTIFICATE') || !keyPem.includes('PRIVATE KEY')) {
        res.status(400).json({
          ok: false,
          error:
            'Envie o certificado público (.pem contendo BEGIN CERTIFICATE) e a chave privada (.pem contendo PRIVATE KEY) para autenticação mTLS.',
        });
        return;
      }

      const credentials: DecryptedProviderCredentials = {
        provedor,
        clientId,
        clientSecret,
        chavePix: keyCheck.normalized,
        certPem,
        keyPem,
        certExpiresAtIso: certExpiresAtIso || undefined,
        developerAppKey: developerAppKey || undefined,
        sandbox,
      };

      const adapter = getPixProvider(provedor);
      const testRes = await adapter.testarConexao(credentials);

      store.upsertProfessional({ uid: user.uid, email: user.email, nome: user.name });
      const summary = store.saveConnection({
        profissionalUid: user.uid,
        provedor,
        credentials,
        status: testRes.ok ? 'conectado' : 'erro_token',
        sandbox,
        chavePixRaw: keyCheck.normalized,
        contaExternaLabel: `${provedor.toUpperCase()} (${sandbox ? 'Sandbox' : 'Produção'})`,
        certificadoExpiraEmIso: certExpiresAtIso,
        ultimoErro: testRes.ok ? null : testRes.message,
        env,
      });

      store.addAuditLog({
        fluxo: 'profissional_direto',
        profissionalUid: user.uid,
        atorEmail: user.email,
        acao: testRes.ok ? 'conexao_ativada' : 'conexao_falhou',
        detalhe: testRes.ok
          ? `Provedor ${provedor.toUpperCase()} conectado e validado com mTLS.`
          : `Falha ao validar ${provedor.toUpperCase()}: ${testRes.message}`,
      });

      if (!testRes.ok) {
        res.status(400).json({ ok: false, error: testRes.message, connection: summary });
        return;
      }

      res.json({ ok: true, connection: summary, message: testRes.message });
    },
  );

  router.post(
    '/api/pix/pro/test',
    requireSignedInUser,
    async (req: Request, res: Response) => {
      if (!verifySameOriginRequest(req.headers)) {
        res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada (CSRF).' });
        return;
      }
      const user = getSignedUser(res);
      const ip = req.ip || 'unknown';
      if (!checkPixRateLimit('pro_test', `${user.uid}:${ip}`, 15, 60_000)) {
        res.status(429).json({ ok: false, error: 'Muitas tentativas. Aguarde um minuto.' });
        return;
      }

      const decrypted = store.getDecryptedCredentials(user.uid, env);
      if (!decrypted) {
        res.status(400).json({
          ok: false,
          error: 'Conecte primeiro um provedor de pagamento ou chave Pix antes de testar.',
        });
        return;
      }

      const adapter = getPixProvider(decrypted.connection.provedor);
      const connTest = await adapter.testarConexao(decrypted.credentials);
      if (!connTest.ok) {
        store.markConnectionTestResult(user.uid, false, connTest.message, false);
        res.status(400).json({ ok: false, error: connTest.message });
        return;
      }

      const activeCreds = connTest.updatedCredentials || decrypted.credentials;
      const body = (req.body || {}) as Record<string, unknown>;
      const rawCents = typeof body.valorCentavos === 'number' ? Math.round(body.valorCentavos) : 100;
      const valorCentavos = Math.max(10, Math.min(500, rawCents));

      const identificadorInterno = `PIXTEST-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
      try {
        const created = await adapter.criarCobrancaPix({
          identificadorInterno,
          fluxo: 'profissional_direto',
          valorCentavos,
          descricao: 'Teste de recebimento Pix (meu site)',
          expiracaoSegundos: 900,
          pagadorEmail: user.email,
          pagadorNome: user.name,
          notificationUrl: `${getAppBaseUrl(req, env)}/api/pix/webhooks/${decrypted.connection.provedor}`,
          credentials: activeCreds,
        });

        if (created.updatedCredentials || connTest.updatedCredentials) {
          const finalCreds = created.updatedCredentials || activeCreds;
          const tokenExp =
            finalCreds.provedor === 'mercadopago' ? finalCreds.tokenExpiresAtIso : null;
          store.updateEncryptedCredentials(user.uid, finalCreds, tokenExp, env);
        }

        const nowIso = new Date().toISOString();
        const charge: PixChargeRecord = {
          identificadorInterno,
          fluxo: 'profissional_direto',
          profissionalUid: user.uid,
          profissionalNome: user.name,
          clienteFinalNome: 'Teste do próprio profissional',
          clienteFinalDocumentoHint: '',
          pedidoId: 'TESTE-WIZARD',
          descricao: 'Cobrança de teste de ponta a ponta',
          provedor: decrypted.connection.provedor,
          idExterno: created.idExterno,
          txid: created.txid,
          valorCentavos,
          valorPagoCentavos: null,
          status: created.status,
          automatico: created.automatico,
          isTeste: true,
          qrCode: created.qrCode,
          qrCodeBase64: created.qrCodeBase64,
          ticketUrl: created.ticketUrl,
          expiraEmIso: created.expiraEmIso,
          pagoEmIso: null,
          criadoEmIso: nowIso,
          atualizadoEmIso: nowIso,
        };
        store.saveCharge(charge);
        const updatedConnection = store.markConnectionTestResult(
          user.uid,
          true,
          connTest.message,
          true,
        );
        store.addAuditLog({
          fluxo: 'profissional_direto',
          profissionalUid: user.uid,
          atorEmail: user.email,
          acao: 'cobranca_teste_criada',
          detalhe: `Cobrança de teste ${identificadorInterno} criada via ${decrypted.connection.provedor}.`,
        });

        res.json({
          ok: true,
          charge,
          connection: updatedConnection,
          connectionMessage: connTest.message,
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Não foi possível gerar a cobrança de teste no provedor.';
        store.markConnectionTestResult(user.uid, false, msg, false);
        res.status(400).json({ ok: false, error: msg });
      }
    },
  );

  router.post(
    '/api/pix/pro/charges/:chargeId/mark-paid',
    requireSignedInUser,
    (req: Request, res: Response) => {
      if (!verifySameOriginRequest(req.headers)) {
        res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada (CSRF).' });
        return;
      }
      const user = getSignedUser(res);
      const chargeId = String(req.params.chargeId || '').trim();
      const charge = store.getChargeByInternalId(chargeId);
      if (!charge || charge.fluxo !== 'profissional_direto') {
        res.status(404).json({ ok: false, error: 'Cobrança não encontrada.' });
        return;
      }
      // Isolamento estrito entre contas: um profissional jamais altera cobrança de outro
      if (charge.profissionalUid !== user.uid) {
        res.status(403).json({ ok: false, error: 'Acesso negado a esta cobrança.' });
        return;
      }
      if (charge.automatico) {
        res.status(400).json({
          ok: false,
          error:
            'Cobranças automáticas via API são confirmadas exclusivamente pelo provedor/webhook.',
        });
        return;
      }

      const result = store.applyConfirmedChargePayment({
        identificadorInterno: charge.identificadorInterno,
        valorPagoCentavos: charge.valorCentavos,
        atorEmail: user.email,
        manual: true,
      });
      res.json({ ok: true, charge: result.charge });
    },
  );

  router.post(
    '/api/pix/pro/disconnect',
    requireSignedInUser,
    (req: Request, res: Response) => {
      if (!verifySameOriginRequest(req.headers)) {
        res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada (CSRF).' });
        return;
      }
      const user = getSignedUser(res);
      store.disconnectProfessional(user.uid);
      store.addAuditLog({
        fluxo: 'profissional_direto',
        profissionalUid: user.uid,
        atorEmail: user.email,
        acao: 'conexao_revogada',
        detalhe: 'Profissional desconectou e revogou suas credenciais Pix.',
      });
      res.json({ ok: true, connection: store.getConnectionSummary(user.uid) });
    },
  );

  // =========================================================================
  // FLUXO 2 (Público no site do profissional): criar cobrança direta e consultar status
  // =========================================================================

  router.get('/api/pix/checkout/:profissionalUid/info', (req: Request, res: Response) => {
    const uid = String(req.params.profissionalUid || '').trim();
    if (!DOC_ID_RE.test(uid)) {
      res.status(400).json({ ok: false, error: 'Identificador inválido.' });
      return;
    }
    const summary = store.getConnectionSummary(uid);
    const enabled = summary.status === 'conectado' && summary.provedor !== null;
    res.json({
      ok: true,
      enabled,
      displayName: summary.nomeRecebedor || summary.profissionalNome || 'Profissional',
      providerLabel: summary.provedorLabel,
      supportsAutoConfirmation: summary.supportsAutoConfirmation,
    });
  });

  router.post(
    '/api/pix/checkout/:profissionalUid/charge',
    async (req: Request, res: Response) => {
      const uid = String(req.params.profissionalUid || '').trim();
      const ip = req.ip || 'unknown';
      if (!checkPixRateLimit('public_checkout', `${uid}:${ip}`, 15, 60_000)) {
        res.status(429).json({ ok: false, error: 'Muitas solicitações. Aguarde um instante.' });
        return;
      }
      if (!DOC_ID_RE.test(uid)) {
        res.status(400).json({ ok: false, error: 'Profissional inválido.' });
        return;
      }

      const decrypted = store.getDecryptedCredentials(uid, env);
      if (!decrypted || decrypted.connection.status !== 'conectado') {
        res.status(400).json({
          ok: false,
          error: 'Este profissional ainda não ativou o recebimento por Pix.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const valorCentavos =
        typeof body.valorCentavos === 'number' ? Math.round(body.valorCentavos) : 0;
      if (valorCentavos < 100 || valorCentavos > 50_000_00) {
        res.status(400).json({
          ok: false,
          error: 'Valor inválido (permitido entre R$ 1,00 e R$ 50.000,00).',
        });
        return;
      }

      const descricao =
        sanitizeLine(body.descricao, 120) || 'Atendimento / Serviço profissional';
      const clienteFinalNome = sanitizeLine(body.clienteNome, 80) || 'Cliente';
      const pagadorEmail = sanitizeLine(body.clienteEmail, 120);
      const pedidoId = sanitizeLine(body.pedidoId, 60) || `PED-${Date.now()}`;
      const identificadorInterno = `PIX-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;

      const adapter = getPixProvider(decrypted.connection.provedor);
      try {
        const created = await adapter.criarCobrancaPix({
          identificadorInterno,
          fluxo: 'profissional_direto',
          valorCentavos,
          descricao,
          expiracaoSegundos: 1800,
          pagadorEmail: pagadorEmail || undefined,
          pagadorNome: clienteFinalNome,
          notificationUrl: `${getAppBaseUrl(req, env)}/api/pix/webhooks/${decrypted.connection.provedor}`,
          credentials: decrypted.credentials,
        });

        if (created.updatedCredentials) {
          const tokenExp =
            created.updatedCredentials.provedor === 'mercadopago'
              ? created.updatedCredentials.tokenExpiresAtIso
              : null;
          store.updateEncryptedCredentials(uid, created.updatedCredentials, tokenExp, env);
        }

        const nowIso = new Date().toISOString();
        const charge: PixChargeRecord = {
          identificadorInterno,
          fluxo: 'profissional_direto',
          profissionalUid: uid,
          profissionalNome:
            decrypted.connection.nomeRecebedor ||
            store.getProfessional(uid)?.nome ||
            'Profissional',
          clienteFinalNome,
          clienteFinalDocumentoHint: '',
          pedidoId,
          descricao,
          provedor: decrypted.connection.provedor,
          idExterno: created.idExterno,
          txid: created.txid,
          valorCentavos,
          valorPagoCentavos: null,
          status: created.status,
          automatico: created.automatico,
          isTeste: false,
          qrCode: created.qrCode,
          qrCodeBase64: created.qrCodeBase64,
          ticketUrl: created.ticketUrl,
          expiraEmIso: created.expiraEmIso,
          pagoEmIso: null,
          criadoEmIso: nowIso,
          atualizadoEmIso: nowIso,
        };
        store.saveCharge(charge);
        store.addAuditLog({
          fluxo: 'profissional_direto',
          profissionalUid: uid,
          atorEmail: 'checkout_publico',
          acao: 'cobranca_criada',
          detalhe: `Cobrança direta ${identificadorInterno} criada (${valorCentavos}c) via ${decrypted.connection.provedor}.`,
        });

        res.json({
          ok: true,
          charge: {
            identificadorInterno: charge.identificadorInterno,
            valorCentavos: charge.valorCentavos,
            status: charge.status,
            automatico: charge.automatico,
            provedor: charge.provedor,
            qrCode: charge.qrCode,
            qrCodeBase64: charge.qrCodeBase64,
            expiraEmIso: charge.expiraEmIso,
          },
        });
      } catch (err) {
        res.status(400).json({
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Não foi possível gerar o Pix agora.',
        });
      }
    },
  );

  router.get('/api/pix/charges/:chargeId/status', (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkPixRateLimit('charge_status', ip, 60, 60_000)) {
      res.status(429).json({ ok: false, error: 'Limite de consultas atingido.' });
      return;
    }
    const chargeId = String(req.params.chargeId || '').trim();
    const charge = store.getChargeByInternalId(chargeId);
    if (!charge) {
      res.status(404).json({ ok: false, error: 'Cobrança não encontrada.' });
      return;
    }
    res.json({
      ok: true,
      identificadorInterno: charge.identificadorInterno,
      status: charge.status,
      automatico: charge.automatico,
      valorCentavos: charge.valorCentavos,
      pagoEmIso: charge.pagoEmIso,
      expiraEmIso: charge.expiraEmIso,
    });
  });

  // =========================================================================
  // WEBHOOKS (Fluxo 1 e Fluxo 2) — Resposta rápida + processamento assíncrono
  // =========================================================================

  router.post('/api/pix/webhooks/:provider', (req: Request, res: Response) => {
    const providerId = parseProviderId(req.params.provider);
    if (!providerId) {
      res.status(400).json({ ok: false, error: 'Provedor inválido.' });
      return;
    }
    const ip = req.ip || 'unknown';
    if (!checkPixRateLimit('webhook', `${providerId}:${ip}`, 120, 60_000)) {
      res.status(429).json({ ok: false });
      return;
    }

    // Responde imediatamente HTTP 200 (boas práticas Mercado Pago/Bacen) e processa de forma assíncrona
    res.status(200).json({ ok: true, received: true });

    const headersCopy = { ...req.headers };
    const queryCopy = { ...(req.query as Record<string, unknown>) };
    const bodyCopy = req.body;

    setImmediate(() => {
      void processPixWebhookNotification({
        store,
        providerId,
        headers: headersCopy,
        query: queryCopy,
        body: bodyCopy,
        env,
      }).catch((err) => {
        console.error('[Pix Webhook] Falha no processamento assíncrono:', err);
      });
    });
  });

  // =========================================================================
  // FLUXO 1 (Admin): Receber dos seus clientes (criação do site + mensalidade)
  // =========================================================================

  router.get(
    '/api/pix/admin/overview',
    requireAdmin(),
    (_req: Request, res: Response) => {
      const platformCreds = getPlatformFlow1Credentials(env);
      const payload: PixFlow1OverviewPayload = {
        mercadoPagoConfigured: Boolean(platformCreds),
        webhookSecretConfigured: Boolean((env.MERCADO_PAGO_WEBHOOK_SECRET || '').trim()),
        encryptionKeyConfigured: isEncryptionKeyConfigured(env),
        defaultToleranceDays: 5,
        pixAutomaticoProposal: {
          status:
            'Disponível como evolução via Mercado Pago Preapproval / Orders com recorrência programada',
          apiReference: 'https://www.mercadopago.com.br/developers/pt/docs/subscriptions/landing',
          summary:
            'No Mercado Pago, cobranças recorrentes por API usam /preapproval_plan e /preapproval (ou /v1/orders recorrente). Como o Pix Automático regulado pelo Banco Central exige consentimento/mandato explícito no banco do pagador, este módulo gera automaticamente o Pix dinâmico mensal de cada ciclo com link pronto para WhatsApp/E-mail e prepara a transição futura para mandato recorrente.',
        },
        subscriptions: store.listSubscriptions(),
        charges: store.listChargesByFlow('plataforma_assinatura', 100),
        webhookEvents: store.listWebhookEvents(60),
        auditLogs: store.listAuditLogs({ max: 80 }),
      };
      res.json({ ok: true, ...payload });
    },
  );

  router.post(
    '/api/pix/admin/flow1/test',
    requireAdmin(),
    async (_req: Request, res: Response) => {
      const creds = getPlatformFlow1Credentials(env);
      if (!creds) {
        res.status(400).json({
          ok: false,
          error:
            'MERCADO_PAGO_ACCESS_TOKEN não está configurado nas variáveis do servidor.',
        });
        return;
      }
      const mpProvider = getPixProvider('mercadopago');
      const result = await mpProvider.testarConexao(creds);
      if (!result.ok) {
        res.status(400).json({ ok: false, error: result.message });
        return;
      }
      res.json(result);
    },
  );

  router.post(
    '/api/pix/admin/flow1/subscriptions',
    requireAdmin(),
    (req: Request, res: Response) => {
      const adminEmail = getAdminEmail(res);
      const body = (req.body || {}) as Record<string, unknown>;
      const profissionalUid =
        sanitizeLine(body.profissionalUid, 128) ||
        `cli_${crypto.randomUUID().slice(0, 10)}`;
      const profissionalEmail = sanitizeLine(body.profissionalEmail, 140);
      const profissionalNome = sanitizeLine(body.profissionalNome, 120);
      const siteSlug = sanitizeLine(body.siteSlug, 80);
      const projetoId = sanitizeLine(body.projetoId, 128);
      const tipoAtual: SubscriptionBillingKind =
        body.tipoAtual === 'implantacao' ? 'implantacao' : 'mensalidade';
      const valorImplantacaoCentavos =
        typeof body.valorImplantacaoCentavos === 'number'
          ? Math.round(body.valorImplantacaoCentavos)
          : 49000;
      const valorMensalidadeCentavos =
        typeof body.valorMensalidadeCentavos === 'number'
          ? Math.round(body.valorMensalidadeCentavos)
          : 7900;
      const cicloAtual =
        sanitizeLine(body.cicloAtual, 7) || new Date().toISOString().slice(0, 7);
      const vencimentoIso =
        typeof body.vencimentoIso === 'string' && body.vencimentoIso.trim()
          ? body.vencimentoIso.trim()
          : new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
      const toleranciaDias =
        typeof body.toleranciaDias === 'number' ? Math.round(body.toleranciaDias) : 5;

      if (!profissionalEmail || !profissionalNome || !siteSlug) {
        res.status(400).json({
          ok: false,
          error: 'Informe nome do cliente, e-mail e slug do site.',
        });
        return;
      }

      const sub = store.upsertSubscription({
        id: typeof body.id === 'string' ? body.id.trim() : undefined,
        profissionalUid,
        profissionalEmail,
        profissionalNome,
        siteSlug,
        projetoId,
        tipoAtual,
        valorImplantacaoCentavos,
        valorMensalidadeCentavos,
        cicloAtual,
        vencimentoIso,
        toleranciaDias,
      });

      store.addAuditLog({
        fluxo: 'plataforma_assinatura',
        profissionalUid: sub.profissionalUid,
        atorEmail: adminEmail,
        acao: 'assinatura_criada',
        detalhe: `Assinatura ${sub.id} (${sub.siteSlug}) salva com tolerância de ${sub.toleranciaDias} dia(s).`,
      });

      res.json({ ok: true, subscription: sub });
    },
  );

  router.post(
    '/api/pix/admin/flow1/charge',
    requireAdmin(),
    async (req: Request, res: Response) => {
      const adminEmail = getAdminEmail(res);
      const creds = getPlatformFlow1Credentials(env);
      if (!creds) {
        res.status(400).json({
          ok: false,
          error:
            'Configure MERCADO_PAGO_ACCESS_TOKEN no servidor para gerar cobranças Pix dinâmicas da plataforma.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const subscriptionId = sanitizeLine(body.subscriptionId, 80);
      const sub = subscriptionId ? store.getSubscription(subscriptionId) : null;
      if (!sub) {
        res.status(404).json({ ok: false, error: 'Assinatura não encontrada.' });
        return;
      }

      const tipo: SubscriptionBillingKind =
        body.tipo === 'implantacao' ? 'implantacao' : sub.tipoAtual;
      const valorCentavos =
        typeof body.valorCentavos === 'number' && body.valorCentavos >= 100
          ? Math.round(body.valorCentavos)
          : tipo === 'implantacao'
            ? sub.valorImplantacaoCentavos
            : sub.valorMensalidadeCentavos;
      if (valorCentavos < 100) {
        res.status(400).json({ ok: false, error: 'Valor mínimo de cobrança é R$ 1,00.' });
        return;
      }

      const identificadorInterno = `PLAT-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
      const descricao =
        tipo === 'implantacao'
          ? `Criação do site ${sub.siteSlug}`
          : `Mensalidade manutenção ${sub.siteSlug} (${sub.cicloAtual})`;

      const mpProvider = getPixProvider('mercadopago');
      try {
        const created = await mpProvider.criarCobrancaPix({
          identificadorInterno,
          fluxo: 'plataforma_assinatura',
          valorCentavos,
          descricao,
          expiracaoSegundos: 3 * 24 * 60 * 60, // 72h
          pagadorEmail: sub.profissionalEmail,
          pagadorNome: sub.profissionalNome,
          notificationUrl: `${getAppBaseUrl(req, env)}/api/pix/webhooks/mercadopago`,
          credentials: creds,
        });

        const nowIso = new Date().toISOString();
        const charge: PixChargeRecord = {
          identificadorInterno,
          fluxo: 'plataforma_assinatura',
          profissionalUid: sub.profissionalUid,
          profissionalNome: sub.profissionalNome,
          clienteFinalNome: sub.profissionalNome,
          clienteFinalDocumentoHint: sub.profissionalEmail,
          pedidoId: sub.id,
          descricao,
          provedor: 'mercadopago',
          idExterno: created.idExterno,
          txid: created.txid,
          valorCentavos,
          valorPagoCentavos: null,
          status: created.status,
          automatico: true,
          isTeste: false,
          qrCode: created.qrCode,
          qrCodeBase64: created.qrCodeBase64,
          ticketUrl: created.ticketUrl,
          expiraEmIso: created.expiraEmIso,
          pagoEmIso: null,
          criadoEmIso: nowIso,
          atualizadoEmIso: nowIso,
        };
        store.saveCharge(charge);
        store.linkChargeToSubscription(sub.id, charge.identificadorInterno);
        store.addAuditLog({
          fluxo: 'plataforma_assinatura',
          profissionalUid: sub.profissionalUid,
          atorEmail: adminEmail,
          acao: 'cobranca_criada',
          detalhe: `Cobrança ${identificadorInterno} (${descricao}) criada no Mercado Pago da plataforma.`,
        });

        res.json({ ok: true, charge, subscription: store.getSubscription(sub.id) });
      } catch (err) {
        res.status(400).json({
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Erro ao gerar cobrança Pix no Mercado Pago.',
        });
      }
    },
  );

  router.post(
    '/api/pix/admin/flow1/charges/:chargeId/sync',
    requireAdmin(),
    async (req: Request, res: Response) => {
      const adminEmail = getAdminEmail(res);
      const chargeId = String(req.params.chargeId || '').trim();
      const charge = store.getChargeByInternalId(chargeId);
      if (!charge || charge.fluxo !== 'plataforma_assinatura') {
        res.status(404).json({ ok: false, error: 'Cobrança do Fluxo 1 não encontrada.' });
        return;
      }

      const creds = getPlatformFlow1Credentials(env);
      if (!creds) {
        res.status(400).json({
          ok: false,
          error: 'MERCADO_PAGO_ACCESS_TOKEN não configurado.',
        });
        return;
      }

      const mpProvider = getPixProvider('mercadopago');
      try {
        const result = await mpProvider.consultarCobranca(charge.idExterno, creds);
        if (result.status === 'pago') {
          const applied = store.applyConfirmedChargePayment({
            identificadorInterno: charge.identificadorInterno,
            valorPagoCentavos: result.valorPagoCentavos ?? 0,
            pagoEmIso: result.pagoEmIso,
            atorEmail: adminEmail,
            manual: false,
          });
          res.json({
            ok: true,
            charge: applied.charge,
            subscription: applied.subscriptionActivated,
            amountMismatch: applied.amountMismatch,
          });
          return;
        }
        const updated = store.updateChargeStatus(charge.identificadorInterno, result.status);
        res.json({ ok: true, charge: updated, subscription: null });
      } catch (err) {
        res.status(400).json({
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Falha ao consultar cobrança no Mercado Pago.',
        });
      }
    },
  );

  router.post(
    '/api/pix/admin/flow1/subscriptions/run-cycle',
    requireAdmin(),
    (_req: Request, res: Response) => {
      const adminEmail = getAdminEmail(res);
      const result = store.evaluateSubscriptionsDelinquency(adminEmail);
      res.json({ ok: true, ...result });
    },
  );

  return router;
}
