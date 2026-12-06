import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildStaticPixBrCode,
  computeCrc16CcittFalse,
  formatBrlFromCents,
  parseBrlToCents,
  validatePixKey,
  verifyBrCodeCrc16,
} from '../src/pix/brCode.ts';
import {
  createSignedOAuthState,
  decryptSecretJson,
  encryptSecretJson,
  isEncryptionKeyConfigured,
  verifyMercadoPagoWebhookSignature,
  verifySignedOAuthState,
} from '../server/pix/crypto.ts';
import { PixDataStore } from '../server/pix/store.ts';
import { createPixRouter, processPixWebhookNotification } from '../server/routes/pix.ts';

const TEST_AES_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_MP_WEBHOOK_SECRET = 'mp-webhook-secret-test-12345';

function makeTestEnv(overrides: Partial<NodeJS.ProcessEnv> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'test',
    PIX_ENCRYPTION_KEY: TEST_AES_KEY,
    MERCADO_PAGO_ACCESS_TOKEN: 'APP_USR-platform-flow1-token',
    MERCADO_PAGO_WEBHOOK_SECRET: TEST_MP_WEBHOOK_SECRET,
    MERCADO_PAGO_CLIENT_ID: 'mp-client-id-123',
    MERCADO_PAGO_CLIENT_SECRET: 'mp-client-secret-456',
    ...overrides,
  };
}

function buildValidMpSignature(params: {
  dataId: string;
  requestId: string;
  ts: number;
  secret: string;
}): string {
  const manifest = `id:${params.dataId.toLowerCase()};request-id:${params.requestId};ts:${params.ts};`;
  const v1 = crypto.createHmac('sha256', params.secret).update(manifest).digest('hex');
  return `ts=${params.ts},v1=${v1}`;
}

let tmpDirs: string[] = [];
let activeServers: Server[] = [];

function createIsolatedStore(): PixDataStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pix-test-'));
  tmpDirs.push(dir);
  return new PixDataStore(path.join(dir, 'pix-store.json'));
}

async function startTestApp(store: PixDataStore, env: NodeJS.ProcessEnv): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use(createPixRouter(store, env));
  const server = await new Promise<Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  activeServers.push(server);
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Endereço de servidor de teste inválido.');
  }
  return `http://127.0.0.1:${addr.port}`;
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(async () => {
  for (const srv of activeServers) {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
  activeServers = [];
  for (const dir of tmpDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tmpDirs = [];
});

describe('Módulo Pix — BR Code EMV CRC16 e Validação de Chaves', () => {
  it('valida chaves Pix CPF, CNPJ, e-mail, telefone e aleatória (EVP) e rejeita inválidas', () => {
    const cpfRes = validatePixKey('52998224725');
    expect(cpfRes.valid).toBe(true);
    expect(cpfRes.kind).toBe('cpf');

    const cnpjRes = validatePixKey('11.222.333/0001-81');
    expect(cnpjRes.valid).toBe(true);
    expect(cnpjRes.kind).toBe('cnpj');
    expect(cnpjRes.normalized).toBe('11222333000181');

    const emailRes = validatePixKey('Contato@Profissional.COM.BR');
    expect(emailRes.valid).toBe(true);
    expect(emailRes.kind).toBe('email');
    expect(emailRes.normalized).toBe('contato@profissional.com.br');

    const phoneRes = validatePixKey('+55 (54) 99999-8888');
    expect(phoneRes.valid).toBe(true);
    expect(phoneRes.kind).toBe('telefone');
    expect(phoneRes.normalized).toBe('+5554999998888');

    const evpRes = validatePixKey('123e4567-e89b-12d3-a456-426614174000');
    expect(evpRes.valid).toBe(true);
    expect(evpRes.kind).toBe('evp');

    expect(validatePixKey('11111111111').valid).toBe(false);
    expect(validatePixKey('chave-invalida').valid).toBe(false);
  });

  it('gera BR Code Pix estático com CRC16-CCITT válido e formata/converte valores em centavos', () => {
    const payload = buildStaticPixBrCode({
      pixKey: 'receber@exemplo.com.br',
      merchantName: 'Dra. João & Maria',
      merchantCity: 'São Paulo',
      amountCents: 15050,
      txid: 'PIXTEST1234',
      description: 'Consulta inicial',
    });

    expect(payload.startsWith('000201')).toBe(true);
    expect(payload).toContain('br.gov.bcb.pix');
    expect(payload).toContain('5406150.50');
    expect(verifyBrCodeCrc16(payload)).toBe(true);

    // Corrompe 1 caractere -> CRC16 precisa falhar
    const corrupted = `${payload.slice(0, -1)}${payload.endsWith('0') ? '1' : '0'}`;
    expect(verifyBrCodeCrc16(corrupted)).toBe(false);
    expect(computeCrc16CcittFalse(payload.slice(0, -4))).toBe(payload.slice(-4));

    expect(parseBrlToCents('R$ 490,00')).toBe(49000);
    expect(parseBrlToCents('1.250,75')).toBe(125075);
    expect(formatBrlFromCents(7900)).toContain('79,00');
  });
});

describe('Módulo Pix — Criptografia AES-256-GCM, OAuth State e Assinatura Mercado Pago', () => {
  it('criptografa e descriptografa credenciais com AES-256-GCM e rejeita adulteração', () => {
    const env = makeTestEnv();
    expect(isEncryptionKeyConfigured(env)).toBe(true);

    const secretPayload = {
      provedor: 'mercadopago',
      accessToken: 'APP_USR-secret-token-xyz',
      refreshToken: 'TG-refresh-123',
    };
    const encrypted = encryptSecretJson(secretPayload, env);
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(encrypted).not.toContain('APP_USR-secret-token-xyz');

    const decrypted = decryptSecretJson<typeof secretPayload>(encrypted, env);
    expect(decrypted).toEqual(secretPayload);

    const tampered = `${encrypted.slice(0, -2)}AA`;
    expect(() => decryptSecretJson(tampered, env)).toThrow();
  });

  it('assina e valida state OAuth anti-CSRF e assinatura HMAC x-signature do Mercado Pago', () => {
    const env = makeTestEnv();
    const state = createSignedOAuthState('uid_prof_1', 'prof@exemplo.com', env);
    const verified = verifySignedOAuthState(state, env);
    expect(verified?.uid).toBe('uid_prof_1');
    expect(verified?.email).toBe('prof@exemplo.com');
    expect(verifySignedOAuthState(`${state}x`, env)).toBeNull();

    const nowSec = 1_765_000_000;
    const validSig = buildValidMpSignature({
      dataId: 'ABC12345',
      requestId: 'req-001',
      ts: nowSec - 30,
      secret: TEST_MP_WEBHOOK_SECRET,
    });

    expect(
      verifyMercadoPagoWebhookSignature({
        signatureHeader: validSig,
        requestIdHeader: 'req-001',
        dataId: 'ABC12345',
        secret: TEST_MP_WEBHOOK_SECRET,
        nowSec,
      }).valid,
    ).toBe(true);

    expect(
      verifyMercadoPagoWebhookSignature({
        signatureHeader: validSig,
        requestIdHeader: 'req-001',
        dataId: 'ABC12345',
        secret: 'segredo-errado',
        nowSec,
      }).valid,
    ).toBe(false);

    expect(
      verifyMercadoPagoWebhookSignature({
        signatureHeader: undefined,
        requestIdHeader: 'req-001',
        dataId: 'ABC12345',
        secret: TEST_MP_WEBHOOK_SECRET,
        nowSec,
      }).valid,
    ).toBe(false);

    // Timestamp expirado (> 1h)
    expect(
      verifyMercadoPagoWebhookSignature({
        signatureHeader: validSig,
        requestIdHeader: 'req-001',
        dataId: 'ABC12345',
        secret: TEST_MP_WEBHOOK_SECRET,
        nowSec: nowSec + 5000,
      }).valid,
    ).toBe(false);
  });
});

describe('Módulo Pix — Fluxo 1 (Webhook, Confirmação Ativa na API e Inadimplência)', () => {
  it('rejeita webhook com assinatura inválida, bloqueia pagamento a menor, confirma na API com valor exato e ignora duplicidade', async () => {
    const store = createIsolatedStore();
    const env = makeTestEnv();

    const sub = store.upsertSubscription({
      id: 'sub_teste_1',
      profissionalUid: 'uid_cli_1',
      profissionalEmail: 'dra.julia@exemplo.com',
      profissionalNome: 'Dra. Julia Mendes',
      siteSlug: 'julia-mendes',
      tipoAtual: 'implantacao',
      valorImplantacaoCentavos: 49000,
      valorMensalidadeCentavos: 7900,
      cicloAtual: '2026-12',
      vencimentoIso: new Date(Date.now() + 86_400_000).toISOString(),
      toleranciaDias: 5,
    });

    store.saveCharge({
      identificadorInterno: 'PLAT-IMP-001',
      fluxo: 'plataforma_assinatura',
      profissionalUid: sub.profissionalUid,
      profissionalNome: sub.profissionalNome,
      clienteFinalNome: sub.profissionalNome,
      clienteFinalDocumentoHint: sub.profissionalEmail,
      pedidoId: sub.id,
      descricao: 'Implantação do site',
      provedor: 'mercadopago',
      idExterno: '99887766',
      txid: '99887766',
      valorCentavos: 49000,
      valorPagoCentavos: null,
      status: 'pendente',
      automatico: true,
      isTeste: false,
      qrCode: '000201...',
      qrCodeBase64: '',
      ticketUrl: '',
      expiraEmIso: new Date(Date.now() + 86_400_000).toISOString(),
      pagoEmIso: null,
      criadoEmIso: new Date().toISOString(),
      atualizadoEmIso: new Date().toISOString(),
    });

    const nativeFetch = globalThis.fetch;
    const nowSec = Math.floor(Date.now() / 1000);

    // 1. Webhook forjado com assinatura inválida -> rejeitado sem chamar API
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('https://api.mercadopago.com/v1/payments/99887766')) {
        return new Response(
          JSON.stringify({
            id: 99887766,
            status: 'approved',
            transaction_amount: 10.0, // Pagamento a menor simulado!
            external_reference: 'PLAT-IMP-001',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return nativeFetch(input, init);
    });

    const forgedRes = await processPixWebhookNotification({
      store,
      providerId: 'mercadopago',
      headers: {
        'x-signature': `ts=${nowSec},v1=${'a'.repeat(64)}`,
        'x-request-id': 'req-forged',
      },
      query: { 'data.id': '99887766' },
      body: { type: 'payment', action: 'payment.updated', data: { id: '99887766' } },
      env,
    });
    expect(forgedRes.processed).toBe(false);
    expect(forgedRes.status).toBe('invalid_signature');
    expect(fetchSpy).not.toHaveBeenCalled();

    // 2. Webhook válido, porém API retorna pagamento a menor (R$ 10,00 vs R$ 490,00) -> site NÃO é liberado
    const sigUnderpaid = buildValidMpSignature({
      dataId: '99887766',
      requestId: 'req-underpaid',
      ts: nowSec,
      secret: TEST_MP_WEBHOOK_SECRET,
    });
    const underpaidRes = await processPixWebhookNotification({
      store,
      providerId: 'mercadopago',
      headers: {
        'x-signature': sigUnderpaid,
        'x-request-id': 'req-underpaid',
      },
      query: { 'data.id': '99887766' },
      body: { type: 'payment', action: 'payment.updated', data: { id: '99887766' } },
      env,
    });
    expect(underpaidRes.status).toBe('pendente');
    expect(store.getSubscription(sub.id)?.siteLiberado).toBe(false);
    expect(store.getChargeByInternalId('PLAT-IMP-001')?.status).toBe('pendente');

    // 3. Webhook válido com consulta API confirmando R$ 490,00 -> libera site e ativa assinatura
    fetchSpy.mockImplementationOnce(async () =>
      new Response(
        JSON.stringify({
          id: 99887766,
          status: 'approved',
          transaction_amount: 490.0,
          date_approved: new Date().toISOString(),
          external_reference: 'PLAT-IMP-001',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const sigValid = buildValidMpSignature({
      dataId: '99887766',
      requestId: 'req-paid-ok',
      ts: nowSec,
      secret: TEST_MP_WEBHOOK_SECRET,
    });
    const okRes = await processPixWebhookNotification({
      store,
      providerId: 'mercadopago',
      headers: {
        'x-signature': sigValid,
        'x-request-id': 'req-paid-ok',
      },
      query: { 'data.id': '99887766' },
      body: { type: 'payment', action: 'payment.updated', data: { id: '99887766' } },
      env,
    });
    expect(okRes.processed).toBe(true);
    expect(okRes.status).toBe('pago');
    expect(store.getChargeByInternalId('PLAT-IMP-001')?.status).toBe('pago');
    expect(store.getSubscription(sub.id)?.status).toBe('ativa');
    expect(store.getSubscription(sub.id)?.siteLiberado).toBe(true);

    // 4. Reenvio do mesmo webhook (idempotência) -> ignorado sem reprocessar
    const dupRes = await processPixWebhookNotification({
      store,
      providerId: 'mercadopago',
      headers: {
        'x-signature': sigValid,
        'x-request-id': 'req-paid-ok',
      },
      query: { 'data.id': '99887766' },
      body: { type: 'payment', action: 'payment.updated', data: { id: '99887766' } },
      env,
    });
    expect(dupRes.processed).toBe(false);
    expect(dupRes.status).toBe('duplicate_ignored');
  });

  it('marca atraso dentro dos 5 dias de tolerância e suspende o site ao exceder o prazo', () => {
    const store = createIsolatedStore();
    const baseMs = Date.UTC(2026, 11, 10, 12, 0, 0);

    const sub = store.upsertSubscription({
      id: 'sub_inadimplencia',
      profissionalUid: 'uid_cli_2',
      profissionalEmail: 'dr.marcos@exemplo.com',
      profissionalNome: 'Dr. Marcos',
      siteSlug: 'marcos-adv',
      tipoAtual: 'mensalidade',
      valorImplantacaoCentavos: 49000,
      valorMensalidadeCentavos: 7900,
      cicloAtual: '2026-12',
      vencimentoIso: new Date(baseMs).toISOString(),
      toleranciaDias: 5,
    });
    // Simula site anteriormente ativo
    store.saveCharge({
      identificadorInterno: 'PLAT-INIT-2',
      fluxo: 'plataforma_assinatura',
      profissionalUid: sub.profissionalUid,
      profissionalNome: sub.profissionalNome,
      clienteFinalNome: sub.profissionalNome,
      clienteFinalDocumentoHint: sub.profissionalEmail,
      pedidoId: sub.id,
      descricao: 'Ativação',
      provedor: 'mercadopago',
      idExterno: '112233',
      txid: '112233',
      valorCentavos: 7900,
      valorPagoCentavos: null,
      status: 'pendente',
      automatico: true,
      isTeste: false,
      qrCode: '000201...',
      qrCodeBase64: '',
      ticketUrl: '',
      expiraEmIso: new Date(baseMs + 86_400_000).toISOString(),
      pagoEmIso: null,
      criadoEmIso: new Date(baseMs - 86_400_000).toISOString(),
      atualizadoEmIso: new Date(baseMs - 86_400_000).toISOString(),
    });
    store.applyConfirmedChargePayment({
      identificadorInterno: 'PLAT-INIT-2',
      valorPagoCentavos: 7900,
      atorEmail: 'admin@teste.com',
      manual: false,
    });
    expect(store.getSubscription(sub.id)?.siteLiberado).toBe(true);

    // 2 dias após o vencimento -> aviso de atraso, site ainda liberado
    const warnCycle = store.evaluateSubscriptionsDelinquency(
      'admin@teste.com',
      baseMs + 2 * 86_400_000,
    );
    expect(warnCycle.warned).toHaveLength(1);
    expect(warnCycle.suspended).toHaveLength(0);
    expect(store.getSubscription(sub.id)?.status).toBe('em_atraso');
    expect(store.getSubscription(sub.id)?.siteLiberado).toBe(true);

    // 6 dias após o vencimento (> 5 dias de tolerância) -> suspensão automática
    const suspendCycle = store.evaluateSubscriptionsDelinquency(
      'admin@teste.com',
      baseMs + 6 * 86_400_000,
    );
    expect(suspendCycle.suspended).toHaveLength(1);
    expect(store.getSubscription(sub.id)?.status).toBe('suspensa');
    expect(store.getSubscription(sub.id)?.siteLiberado).toBe(false);
  });
});

describe('Módulo Pix — Rotas HTTP, Isolamento Estrito entre Contas e Controle Admin', () => {
  it('aplica isolamento estrito no Fluxo 2 e bloqueia rotas administrativas do Fluxo 1 para não-admins', async () => {
    const store = createIsolatedStore();
    const env = makeTestEnv();
    const baseUrl = await startTestApp(store, env);

    // Cobrança estática do usuário A e cobrança automática do usuário A
    store.saveCharge({
      identificadorInterno: 'PRO-STATIC-A',
      fluxo: 'profissional_direto',
      profissionalUid: 'uid_user_a',
      profissionalNome: 'Profissional A',
      clienteFinalNome: 'Cliente Final',
      clienteFinalDocumentoHint: '',
      pedidoId: 'PED-A1',
      descricao: 'Sessão',
      provedor: 'brcode_estatico',
      idExterno: 'TXA1',
      txid: 'TXA1',
      valorCentavos: 15000,
      valorPagoCentavos: null,
      status: 'pendente',
      automatico: false,
      isTeste: false,
      qrCode: '000201...',
      qrCodeBase64: '',
      ticketUrl: '',
      expiraEmIso: new Date(Date.now() + 86_400_000).toISOString(),
      pagoEmIso: null,
      criadoEmIso: new Date().toISOString(),
      atualizadoEmIso: new Date().toISOString(),
    });
    store.saveCharge({
      identificadorInterno: 'PRO-AUTO-A',
      fluxo: 'profissional_direto',
      profissionalUid: 'uid_user_a',
      profissionalNome: 'Profissional A',
      clienteFinalNome: 'Cliente Final',
      clienteFinalDocumentoHint: '',
      pedidoId: 'PED-A2',
      descricao: 'Consulta MP',
      provedor: 'mercadopago',
      idExterno: '554433',
      txid: '554433',
      valorCentavos: 20000,
      valorPagoCentavos: null,
      status: 'pendente',
      automatico: true,
      isTeste: false,
      qrCode: '000201...',
      qrCodeBase64: '',
      ticketUrl: '',
      expiraEmIso: new Date(Date.now() + 86_400_000).toISOString(),
      pagoEmIso: null,
      criadoEmIso: new Date().toISOString(),
      atualizadoEmIso: new Date().toISOString(),
    });

    const nativeFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
        const parsed = JSON.parse(String(init?.body || '{}')) as { idToken?: string };
        if (parsed.idToken === 'token-user-a') {
          return new Response(
            JSON.stringify({
              users: [{ localId: 'uid_user_a', email: 'usera@exemplo.com', emailVerified: true }],
            }),
            { status: 200 },
          );
        }
        if (parsed.idToken === 'token-user-b') {
          return new Response(
            JSON.stringify({
              users: [{ localId: 'uid_user_b', email: 'userb@exemplo.com', emailVerified: true }],
            }),
            { status: 200 },
          );
        }
        if (parsed.idToken === 'token-admin') {
          return new Response(
            JSON.stringify({
              users: [
                {
                  localId: 'uid_admin',
                  email: 'pclpmarketing@gmail.com',
                  emailVerified: true,
                  displayName: 'Admin',
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ users: [] }), { status: 400 });
      }
      return nativeFetch(input, init);
    });

    // Catálogo público não expõe nenhum segredo
    const catRes = await nativeFetch(`${baseUrl}/api/pix/catalog`);
    expect(catRes.status).toBe(200);
    const catBody = await catRes.text();
    expect(catBody).not.toContain(TEST_AES_KEY);
    expect(catBody).not.toContain('APP_USR-platform-flow1-token');
    expect(catBody).not.toContain('mp-client-secret-456');

    // Sem autenticação -> 401/403
    const unauthPro = await nativeFetch(`${baseUrl}/api/pix/pro/status`);
    expect(unauthPro.status).toBe(401);

    const nonAdminOverview = await nativeFetch(`${baseUrl}/api/pix/admin/overview`, {
      headers: { Authorization: 'Bearer token-user-a' },
    });
    expect(nonAdminOverview.status).toBe(403);

    // Usuário B tenta marcar cobrança do usuário A -> 403
    const crossUserRes = await nativeFetch(
      `${baseUrl}/api/pix/pro/charges/PRO-STATIC-A/mark-paid`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer token-user-b' },
      },
    );
    expect(crossUserRes.status).toBe(403);

    // Usuário A tenta marcar manualmente cobrança automática -> 400
    const autoManualRes = await nativeFetch(
      `${baseUrl}/api/pix/pro/charges/PRO-AUTO-A/mark-paid`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer token-user-a' },
      },
    );
    expect(autoManualRes.status).toBe(400);

    // Usuário A marca sua própria cobrança estática -> 200
    const ownerStaticRes = await nativeFetch(
      `${baseUrl}/api/pix/pro/charges/PRO-STATIC-A/mark-paid`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer token-user-a' },
      },
    );
    expect(ownerStaticRes.status).toBe(200);
    expect(store.getChargeByInternalId('PRO-STATIC-A')?.status).toBe('pago');

    // Admin autorizado acessa overview do Fluxo 1 -> 200
    const adminOverview = await nativeFetch(`${baseUrl}/api/pix/admin/overview`, {
      headers: { Authorization: 'Bearer token-admin' },
    });
    expect(adminOverview.status).toBe(200);
    const adminJson = (await adminOverview.json()) as {
      ok: boolean;
      mercadoPagoConfigured: boolean;
      encryptionKeyConfigured: boolean;
    };
    expect(adminJson.ok).toBe(true);
    expect(adminJson.mercadoPagoConfigured).toBe(true);
    expect(adminJson.encryptionKeyConfigured).toBe(true);
  });
});
