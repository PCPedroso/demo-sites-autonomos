import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { maskPixKey } from '../../src/pix/brCode.ts';
import {
  getProviderCatalogItem,
  type PixAuditLogEntry,
  type PixChargeRecord,
  type PixChargeStatus,
  type PixConnectionStatus,
  type PixConnectionSummary,
  type PixFlowType,
  type PixProviderId,
  type PixSubscriptionRecord,
  type PixWebhookEventRecord,
  type SubscriptionBillingKind,
} from '../../src/pix/types.ts';
import { PROJECT_ROOT, sanitizeLine } from '../firebaseConfig.ts';
import { decryptSecretJson, encryptSecretJson } from './crypto.ts';
import type { DecryptedProviderCredentials } from './providerInterface.ts';

export interface StoredProfessionalAccount {
  uid: string;
  email: string;
  nome: string;
  siteSlug: string;
  siteAtivo: boolean;
  atualizadoEmIso: string;
}

export interface StoredPaymentConnection {
  profissionalUid: string;
  provedor: PixProviderId;
  status: PixConnectionStatus;
  supportsAutoConfirmation: boolean;
  sandbox: boolean;
  credenciaisCriptografadas: string;
  chavePixMasked: string;
  nomeRecebedor: string;
  cidadeRecebedora: string;
  contaExternaIdMasked: string;
  tokenExpiraEmIso: string | null;
  certificadoExpiraEmIso: string | null;
  ultimaValidacaoIso: string | null;
  ultimoErro: string | null;
  testChargeConfirmed: boolean;
  criadoEmIso: string;
  atualizadoEmIso: string;
}

export interface PixStoreData {
  profissionais: Record<string, StoredProfessionalAccount>;
  conexoes_pagamento: Record<string, StoredPaymentConnection>;
  cobrancas: Record<string, PixChargeRecord>;
  eventos_webhook: PixWebhookEventRecord[];
  assinaturas: Record<string, PixSubscriptionRecord>;
  auditoria: PixAuditLogEntry[];
}

const DEFAULT_STORE_PATH = path.join(PROJECT_ROOT, '.pix-data', 'pix-store.json');

function createEmptyStore(): PixStoreData {
  return {
    profissionais: {},
    conexoes_pagamento: {},
    cobrancas: {},
    eventos_webhook: [],
    assinaturas: {},
    auditoria: [],
  };
}

function isCertificateNearExpiry(certExpiresAtIso: string | null): boolean {
  if (!certExpiresAtIso) return false;
  const expMs = Date.parse(certExpiresAtIso);
  if (!Number.isFinite(expMs)) return false;
  const fifteenDaysMs = 15 * 24 * 60 * 60 * 1000;
  return expMs - Date.now() <= fifteenDaysMs;
}

export class PixDataStore {
  private readonly filePath: string;
  private data: PixStoreData;

  constructor(filePath: string = DEFAULT_STORE_PATH) {
    this.filePath = filePath;
    this.data = this.loadFromDisk();
  }

  private loadFromDisk(): PixStoreData {
    try {
      if (!fs.existsSync(this.filePath)) {
        return createEmptyStore();
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PixStoreData>;
      return {
        profissionais: parsed.profissionais || {},
        conexoes_pagamento: parsed.conexoes_pagamento || {},
        cobrancas: parsed.cobrancas || {},
        eventos_webhook: Array.isArray(parsed.eventos_webhook) ? parsed.eventos_webhook : [],
        assinaturas: parsed.assinaturas || {},
        auditoria: Array.isArray(parsed.auditoria) ? parsed.auditoria : [],
      };
    } catch {
      return createEmptyStore();
    }
  }

  private persist(): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
  }

  upsertProfessional(input: {
    uid: string;
    email: string;
    nome?: string;
    siteSlug?: string;
  }): StoredProfessionalAccount {
    const nowIso = new Date().toISOString();
    const prev = this.data.profissionais[input.uid];
    const next: StoredProfessionalAccount = {
      uid: input.uid,
      email: sanitizeLine(input.email || prev?.email || '', 140).toLowerCase(),
      nome: sanitizeLine(input.nome || prev?.nome || input.email || 'Profissional', 120),
      siteSlug: sanitizeLine(input.siteSlug ?? prev?.siteSlug ?? '', 80),
      siteAtivo: prev?.siteAtivo ?? true,
      atualizadoEmIso: nowIso,
    };
    this.data.profissionais[input.uid] = next;
    this.persist();
    return next;
  }

  getProfessional(uid: string): StoredProfessionalAccount | null {
    return this.data.profissionais[uid] || null;
  }

  saveConnection(params: {
    profissionalUid: string;
    provedor: PixProviderId;
    credentials: DecryptedProviderCredentials;
    status: PixConnectionStatus;
    sandbox?: boolean;
    chavePixRaw?: string;
    nomeRecebedor?: string;
    cidadeRecebedora?: string;
    contaExternaLabel?: string;
    tokenExpiraEmIso?: string | null;
    certificadoExpiraEmIso?: string | null;
    ultimoErro?: string | null;
    testChargeConfirmed?: boolean;
    env?: NodeJS.ProcessEnv;
  }): PixConnectionSummary {
    const nowIso = new Date().toISOString();
    const prev = this.data.conexoes_pagamento[params.profissionalUid];
    const catalog = getProviderCatalogItem(params.provedor);
    const encrypted = encryptSecretJson(params.credentials, params.env);

    let effectiveStatus = params.status;
    if (params.certificadoExpiraEmIso) {
      const expMs = Date.parse(params.certificadoExpiraEmIso);
      if (Number.isFinite(expMs) && expMs < Date.now()) {
        effectiveStatus = 'certificado_expirado';
      }
    }

    const record: StoredPaymentConnection = {
      profissionalUid: params.profissionalUid,
      provedor: params.provedor,
      status: effectiveStatus,
      supportsAutoConfirmation: catalog.supportsAutoConfirmation,
      sandbox: Boolean(params.sandbox),
      credenciaisCriptografadas: encrypted,
      chavePixMasked: params.chavePixRaw
        ? maskPixKey(params.chavePixRaw)
        : prev?.chavePixMasked || '—',
      nomeRecebedor: sanitizeLine(
        params.nomeRecebedor || prev?.nomeRecebedor || '',
        80,
      ),
      cidadeRecebedora: sanitizeLine(
        params.cidadeRecebedora || prev?.cidadeRecebedora || '',
        40,
      ),
      contaExternaIdMasked: sanitizeLine(
        params.contaExternaLabel || prev?.contaExternaIdMasked || '',
        80,
      ),
      tokenExpiraEmIso:
        params.tokenExpiraEmIso !== undefined
          ? params.tokenExpiraEmIso
          : prev?.tokenExpiraEmIso || null,
      certificadoExpiraEmIso:
        params.certificadoExpiraEmIso !== undefined
          ? params.certificadoExpiraEmIso
          : prev?.certificadoExpiraEmIso || null,
      ultimaValidacaoIso: effectiveStatus === 'conectado' ? nowIso : prev?.ultimaValidacaoIso || null,
      ultimoErro: params.ultimoErro !== undefined ? params.ultimoErro : null,
      testChargeConfirmed:
        params.testChargeConfirmed !== undefined
          ? params.testChargeConfirmed
          : prev?.provedor === params.provedor
            ? prev.testChargeConfirmed
            : false,
      criadoEmIso: prev?.criadoEmIso || nowIso,
      atualizadoEmIso: nowIso,
    };

    this.data.conexoes_pagamento[params.profissionalUid] = record;
    this.persist();
    return this.getConnectionSummary(params.profissionalUid);
  }

  getDecryptedCredentials(
    profissionalUid: string,
    env?: NodeJS.ProcessEnv,
  ): { connection: StoredPaymentConnection; credentials: DecryptedProviderCredentials } | null {
    const conn = this.data.conexoes_pagamento[profissionalUid];
    if (!conn || conn.status === 'desconectado' || !conn.credenciaisCriptografadas) {
      return null;
    }
    const credentials = decryptSecretJson<DecryptedProviderCredentials>(
      conn.credenciaisCriptografadas,
      env,
    );
    return { connection: conn, credentials };
  }

  updateEncryptedCredentials(
    profissionalUid: string,
    credentials: DecryptedProviderCredentials,
    tokenExpiraEmIso?: string | null,
    env?: NodeJS.ProcessEnv,
  ): void {
    const conn = this.data.conexoes_pagamento[profissionalUid];
    if (!conn) return;
    conn.credenciaisCriptografadas = encryptSecretJson(credentials, env);
    if (tokenExpiraEmIso !== undefined) {
      conn.tokenExpiraEmIso = tokenExpiraEmIso;
    }
    conn.atualizadoEmIso = new Date().toISOString();
    this.persist();
  }

  markConnectionTestResult(
    profissionalUid: string,
    ok: boolean,
    detail: string,
    confirmedTestCharge = false,
  ): PixConnectionSummary {
    const conn = this.data.conexoes_pagamento[profissionalUid];
    if (conn) {
      const nowIso = new Date().toISOString();
      conn.status = ok ? 'conectado' : 'erro_token';
      conn.ultimaValidacaoIso = nowIso;
      conn.ultimoErro = ok ? null : sanitizeLine(detail, 240);
      if (confirmedTestCharge) {
        conn.testChargeConfirmed = true;
      }
      conn.atualizadoEmIso = nowIso;
      this.persist();
    }
    return this.getConnectionSummary(profissionalUid);
  }

  disconnectProfessional(profissionalUid: string): void {
    delete this.data.conexoes_pagamento[profissionalUid];
    this.persist();
  }

  getConnectionSummary(profissionalUid: string): PixConnectionSummary {
    const prof = this.data.profissionais[profissionalUid];
    const conn = this.data.conexoes_pagamento[profissionalUid];
    if (!conn) {
      return {
        profissionalUid,
        profissionalEmail: prof?.email || '',
        profissionalNome: prof?.nome || '',
        provedor: null,
        provedorLabel: 'Não configurado',
        status: 'desconectado',
        supportsAutoConfirmation: false,
        sandbox: false,
        chavePixMasked: '—',
        nomeRecebedor: '',
        cidadeRecebedora: '',
        contaExternaIdMasked: '',
        tokenExpiraEmIso: null,
        certificadoExpiraEmIso: null,
        certificadoProximoVencimento: false,
        ultimaValidacaoIso: null,
        ultimoErro: null,
        testChargeConfirmed: false,
        atualizadoEmIso: null,
      };
    }

    const catalog = getProviderCatalogItem(conn.provedor);
    const certNear = isCertificateNearExpiry(conn.certificadoExpiraEmIso);
    let effectiveStatus = conn.status;
    if (conn.certificadoExpiraEmIso) {
      const expMs = Date.parse(conn.certificadoExpiraEmIso);
      if (Number.isFinite(expMs) && expMs < Date.now()) {
        effectiveStatus = 'certificado_expirado';
      }
    }

    return {
      profissionalUid,
      profissionalEmail: prof?.email || '',
      profissionalNome: prof?.nome || '',
      provedor: conn.provedor,
      provedorLabel: catalog.name,
      status: effectiveStatus,
      supportsAutoConfirmation: conn.supportsAutoConfirmation,
      sandbox: conn.sandbox,
      chavePixMasked: conn.chavePixMasked,
      nomeRecebedor: conn.nomeRecebedor,
      cidadeRecebedora: conn.cidadeRecebedora,
      contaExternaIdMasked: conn.contaExternaIdMasked,
      tokenExpiraEmIso: conn.tokenExpiraEmIso,
      certificadoExpiraEmIso: conn.certificadoExpiraEmIso,
      certificadoProximoVencimento: certNear,
      ultimaValidacaoIso: conn.ultimaValidacaoIso,
      ultimoErro: conn.ultimoErro,
      testChargeConfirmed: conn.testChargeConfirmed,
      atualizadoEmIso: conn.atualizadoEmIso,
    };
  }

  saveCharge(charge: PixChargeRecord): PixChargeRecord {
    this.data.cobrancas[charge.identificadorInterno] = charge;
    this.persist();
    return charge;
  }

  getChargeByInternalId(identificadorInterno: string): PixChargeRecord | null {
    const found = this.data.cobrancas[identificadorInterno];
    return found ? this.refreshChargeExpiration(found) : null;
  }

  findChargeByExternalId(
    provedor: PixProviderId,
    idExterno: string,
  ): PixChargeRecord | null {
    for (const c of Object.values(this.data.cobrancas)) {
      if (c.provedor === provedor && (c.idExterno === idExterno || c.txid === idExterno)) {
        return this.refreshChargeExpiration(c);
      }
    }
    return null;
  }

  private refreshChargeExpiration(charge: PixChargeRecord): PixChargeRecord {
    if (charge.status === 'pendente' && charge.expiraEmIso) {
      const expMs = Date.parse(charge.expiraEmIso);
      if (Number.isFinite(expMs) && expMs < Date.now()) {
        charge.status = 'expirado';
        charge.atualizadoEmIso = new Date().toISOString();
        this.persist();
      }
    }
    return charge;
  }

  listChargesByFlow(fluxo: PixFlowType, max = 100): PixChargeRecord[] {
    return Object.values(this.data.cobrancas)
      .filter((c) => c.fluxo === fluxo)
      .map((c) => this.refreshChargeExpiration(c))
      .sort((a, b) => Date.parse(b.criadoEmIso) - Date.parse(a.criadoEmIso))
      .slice(0, max);
  }

  listChargesForProfessional(profissionalUid: string, max = 50): PixChargeRecord[] {
    return Object.values(this.data.cobrancas)
      .filter(
        (c) => c.fluxo === 'profissional_direto' && c.profissionalUid === profissionalUid,
      )
      .map((c) => this.refreshChargeExpiration(c))
      .sort((a, b) => Date.parse(b.criadoEmIso) - Date.parse(a.criadoEmIso))
      .slice(0, max);
  }

  hasProcessedWebhookDedupeKey(dedupeKey: string): boolean {
    return this.data.eventos_webhook.some(
      (ev) => ev.dedupeKey === dedupeKey && ev.assinaturaValida && !ev.duplicado,
    );
  }

  recordWebhookEvent(event: PixWebhookEventRecord): void {
    this.data.eventos_webhook.unshift(event);
    if (this.data.eventos_webhook.length > 300) {
      this.data.eventos_webhook = this.data.eventos_webhook.slice(0, 300);
    }
    this.persist();
  }

  listWebhookEvents(max = 60): PixWebhookEventRecord[] {
    return this.data.eventos_webhook.slice(0, max);
  }

  upsertSubscription(input: {
    id?: string;
    profissionalUid: string;
    profissionalEmail: string;
    profissionalNome: string;
    siteSlug: string;
    projetoId?: string;
    tipoAtual: SubscriptionBillingKind;
    valorImplantacaoCentavos: number;
    valorMensalidadeCentavos: number;
    cicloAtual: string;
    vencimentoIso: string;
    toleranciaDias: number;
  }): PixSubscriptionRecord {
    const nowIso = new Date().toISOString();
    const id = input.id || `sub_${crypto.randomUUID().slice(0, 12)}`;
    const prev = this.data.assinaturas[id];
    const record: PixSubscriptionRecord = {
      id,
      profissionalUid: input.profissionalUid,
      profissionalEmail: sanitizeLine(input.profissionalEmail, 140).toLowerCase(),
      profissionalNome: sanitizeLine(input.profissionalNome, 120),
      siteSlug: sanitizeLine(input.siteSlug, 80),
      projetoId: sanitizeLine(input.projetoId || prev?.projetoId || '', 128),
      tipoAtual: input.tipoAtual,
      valorImplantacaoCentavos: Math.max(0, Math.round(input.valorImplantacaoCentavos)),
      valorMensalidadeCentavos: Math.max(0, Math.round(input.valorMensalidadeCentavos)),
      cicloAtual: input.cicloAtual,
      vencimentoIso: input.vencimentoIso,
      toleranciaDias: Math.max(1, Math.min(30, Math.round(input.toleranciaDias))),
      status: prev?.status || 'aguardando_pagamento',
      siteLiberado: prev?.siteLiberado ?? false,
      avisoInadimplenciaEnviadoEmIso: prev?.avisoInadimplenciaEnviadoEmIso || null,
      ultimaCobrancaId: prev?.ultimaCobrancaId || null,
      criadoEmIso: prev?.criadoEmIso || nowIso,
      atualizadoEmIso: nowIso,
    };
    this.data.assinaturas[id] = record;
    this.upsertProfessional({
      uid: input.profissionalUid,
      email: input.profissionalEmail,
      nome: input.profissionalNome,
      siteSlug: input.siteSlug,
    });
    this.persist();
    return record;
  }

  getSubscription(id: string): PixSubscriptionRecord | null {
    return this.data.assinaturas[id] || null;
  }

  listSubscriptions(): PixSubscriptionRecord[] {
    return Object.values(this.data.assinaturas).sort(
      (a, b) => Date.parse(b.atualizadoEmIso) - Date.parse(a.atualizadoEmIso),
    );
  }

  linkChargeToSubscription(subscriptionId: string, chargeId: string): void {
    const sub = this.data.assinaturas[subscriptionId];
    if (!sub) return;
    sub.ultimaCobrancaId = chargeId;
    sub.atualizadoEmIso = new Date().toISOString();
    this.persist();
  }

  applyConfirmedChargePayment(params: {
    identificadorInterno: string;
    valorPagoCentavos: number;
    pagoEmIso?: string | null;
    atorEmail: string;
    manual: boolean;
  }): {
    updated: boolean;
    amountMismatch: boolean;
    charge: PixChargeRecord | null;
    subscriptionActivated: PixSubscriptionRecord | null;
  } {
    const charge = this.data.cobrancas[params.identificadorInterno];
    if (!charge) {
      return {
        updated: false,
        amountMismatch: false,
        charge: null,
        subscriptionActivated: null,
      };
    }

    // Regra de segurança: validar que o valor pago confere com o esperado (tolerância zero para pagamento a menor)
    if (params.valorPagoCentavos < charge.valorCentavos) {
      this.addAuditLog({
        fluxo: charge.fluxo,
        profissionalUid: charge.profissionalUid,
        atorEmail: params.atorEmail,
        acao: 'webhook_rejeitado',
        detalhe: `Valor pago (${params.valorPagoCentavos}c) inferior ao esperado (${charge.valorCentavos}c) na cobrança ${charge.identificadorInterno}.`,
      });
      return {
        updated: false,
        amountMismatch: true,
        charge,
        subscriptionActivated: null,
      };
    }

    const wasAlreadyPaid = charge.status === 'pago';
    const nowIso = new Date().toISOString();
    charge.status = 'pago';
    charge.valorPagoCentavos = params.valorPagoCentavos;
    charge.pagoEmIso = params.pagoEmIso || nowIso;
    charge.atualizadoEmIso = nowIso;

    if (charge.isTeste && this.data.conexoes_pagamento[charge.profissionalUid]) {
      this.data.conexoes_pagamento[charge.profissionalUid].testChargeConfirmed = true;
    }

    let activatedSub: PixSubscriptionRecord | null = null;
    if (charge.fluxo === 'plataforma_assinatura' && charge.pedidoId) {
      const sub = this.data.assinaturas[charge.pedidoId];
      if (sub) {
        sub.status = 'ativa';
        sub.siteLiberado = true;
        sub.avisoInadimplenciaEnviadoEmIso = null;
        sub.atualizadoEmIso = nowIso;
        if (this.data.profissionais[sub.profissionalUid]) {
          this.data.profissionais[sub.profissionalUid].siteAtivo = true;
          this.data.profissionais[sub.profissionalUid].atualizadoEmIso = nowIso;
        }
        activatedSub = sub;
        if (!wasAlreadyPaid) {
          this.addAuditLog({
            fluxo: 'plataforma_assinatura',
            profissionalUid: sub.profissionalUid,
            atorEmail: params.atorEmail,
            acao: 'site_liberado',
            detalhe: `Site "${sub.siteSlug}" liberado/renovado automaticamente após confirmação do Pix ${charge.identificadorInterno}.`,
          });
        }
      }
    }

    if (!wasAlreadyPaid) {
      this.addAuditLog({
        fluxo: charge.fluxo,
        profissionalUid: charge.profissionalUid,
        atorEmail: params.atorEmail,
        acao: params.manual ? 'pagamento_marcado_manual' : 'pagamento_confirmado_api',
        detalhe: `Cobrança ${charge.identificadorInterno} confirmada (${charge.valorCentavos} centavos).`,
      });
    }

    this.persist();
    return {
      updated: !wasAlreadyPaid,
      amountMismatch: false,
      charge,
      subscriptionActivated: activatedSub,
    };
  }

  evaluateSubscriptionsDelinquency(
    atorEmail: string,
    nowMs: number = Date.now(),
  ): {
    checked: number;
    warned: PixSubscriptionRecord[];
    suspended: PixSubscriptionRecord[];
  } {
    const warned: PixSubscriptionRecord[] = [];
    const suspended: PixSubscriptionRecord[] = [];
    const nowIso = new Date(nowMs).toISOString();

    for (const sub of Object.values(this.data.assinaturas)) {
      if (sub.status === 'cancelada') continue;
      const dueMs = Date.parse(sub.vencimentoIso);
      if (!Number.isFinite(dueMs)) continue;

      const graceMs = sub.toleranciaDias * 24 * 60 * 60 * 1000;
      if (nowMs > dueMs + graceMs) {
        if (sub.status !== 'suspensa' || sub.siteLiberado) {
          sub.status = 'suspensa';
          sub.siteLiberado = false;
          sub.atualizadoEmIso = nowIso;
          if (this.data.profissionais[sub.profissionalUid]) {
            this.data.profissionais[sub.profissionalUid].siteAtivo = false;
            this.data.profissionais[sub.profissionalUid].atualizadoEmIso = nowIso;
          }
          suspended.push(sub);
          this.addAuditLog({
            fluxo: 'plataforma_assinatura',
            profissionalUid: sub.profissionalUid,
            atorEmail,
            acao: 'site_suspenso_inadimplencia',
            detalhe: `Site "${sub.siteSlug}" suspenso após vencer tolerância de ${sub.toleranciaDias} dia(s) (ciclo ${sub.cicloAtual}).`,
          });
        }
      } else if (nowMs > dueMs) {
        if (sub.status === 'ativa' || sub.status === 'aguardando_pagamento') {
          sub.status = 'em_atraso';
          sub.avisoInadimplenciaEnviadoEmIso = sub.avisoInadimplenciaEnviadoEmIso || nowIso;
          sub.atualizadoEmIso = nowIso;
          warned.push(sub);
        }
      }
    }

    if (warned.length > 0 || suspended.length > 0) {
      this.persist();
    }
    return {
      checked: Object.keys(this.data.assinaturas).length,
      warned,
      suspended,
    };
  }

  updateChargeStatus(
    identificadorInterno: string,
    status: PixChargeStatus,
  ): PixChargeRecord | null {
    const charge = this.data.cobrancas[identificadorInterno];
    if (!charge) return null;
    charge.status = status;
    charge.atualizadoEmIso = new Date().toISOString();
    this.persist();
    return charge;
  }

  addAuditLog(entry: Omit<PixAuditLogEntry, 'id' | 'criadoEmIso'>): PixAuditLogEntry {
    const full: PixAuditLogEntry = {
      id: `aud_${crypto.randomUUID().slice(0, 12)}`,
      ...entry,
      detalhe: sanitizeLine(entry.detalhe, 320),
      criadoEmIso: new Date().toISOString(),
    };
    this.data.auditoria.unshift(full);
    if (this.data.auditoria.length > 400) {
      this.data.auditoria = this.data.auditoria.slice(0, 400);
    }
    this.persist();
    return full;
  }

  listAuditLogs(filter?: {
    fluxo?: PixFlowType;
    profissionalUid?: string;
    max?: number;
  }): PixAuditLogEntry[] {
    const max = filter?.max ?? 80;
    return this.data.auditoria
      .filter((entry) => {
        if (filter?.fluxo && entry.fluxo !== filter.fluxo) return false;
        if (filter?.profissionalUid && entry.profissionalUid !== filter.profissionalUid) {
          return false;
        }
        return true;
      })
      .slice(0, max);
  }
}

export const pixStore = new PixDataStore();
