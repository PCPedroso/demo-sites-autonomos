import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileText,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Webhook,
} from 'lucide-react';
import { getCurrentIdToken } from '../../firebase/client';
import { formatBrlFromCents, parseBrlToCents } from '../../pix/brCode';
import {
  PIX_LGPD_POLICY,
  type PixChargeRecord,
  type PixFlow1OverviewPayload,
  type PixSubscriptionRecord,
  type SubscriptionBillingKind,
  type SubscriptionStatus,
} from '../../pix/types';
import { PixChargeModal } from '../pix/PixChargeModal';
import type { AdminManualId } from './AdminManualsTab';
import { formatIsoTime } from './adminUtils';

type AdminPixSubTab = 'subscriptions' | 'webhooks' | 'audit';

function getSubscriptionBadgeClass(status: SubscriptionStatus): string {
  switch (status) {
    case 'ativa':
      return 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]';
    case 'aguardando_pagamento':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300';
    case 'em_atraso':
      return 'bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#FFDDB8]';
    case 'suspensa':
    case 'cancelada':
      return 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300';
  }
}

function getSubscriptionStatusLabel(status: SubscriptionStatus): string {
  switch (status) {
    case 'ativa':
      return 'Ativa';
    case 'aguardando_pagamento':
      return 'Aguardando pagamento';
    case 'em_atraso':
      return 'Em atraso (tolerância)';
    case 'suspensa':
      return 'Suspensa';
    case 'cancelada':
      return 'Cancelada';
  }
}

function getChargeBadgeClass(status: PixChargeRecord['status']): string {
  switch (status) {
    case 'pago':
      return 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]';
    case 'expirado':
    case 'cancelado':
      return 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
    default:
      return 'bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#FFDDB8]';
  }
}

function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function defaultDueDateInput(): string {
  const target = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  return target.toISOString().slice(0, 10);
}

interface PixPaymentsTabProps {
  onOpenManuals?: (docId?: AdminManualId) => void;
}

export function PixPaymentsTab({ onOpenManuals }: PixPaymentsTabProps = {}) {
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<PixFlow1OverviewPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<AdminPixSubTab>('subscriptions');
  const [showAutomaticoInfo, setShowAutomaticoInfo] = useState(false);

  // Form assinatura Fluxo 1
  const [editingSubId, setEditingSubId] = useState<string | undefined>(undefined);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [siteSlug, setSiteSlug] = useState('');
  const [billingKind, setBillingKind] = useState<SubscriptionBillingKind>('implantacao');
  const [setupPriceBrl, setSetupPriceBrl] = useState('490,00');
  const [monthlyPriceBrl, setMonthlyPriceBrl] = useState('79,00');
  const [cyclePeriod, setCyclePeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [dueDate, setDueDate] = useState(defaultDueDateInput);
  const [toleranceDays, setToleranceDays] = useState('5');

  const [activeChargeModal, setActiveChargeModal] = useState<PixChargeRecord | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) {
        setError('Sessão administrativa expirada.');
        return;
      }
      const res = await fetch('/api/pix/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as PixFlow1OverviewPayload & {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Não foi possível carregar o painel Pix.');
        return;
      }
      setOverview(data);
    } catch {
      setError('Falha de comunicação ao consultar /api/pix/admin/overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleTestMercadoPago = async () => {
    setBusyKey('test-mp');
    setError(null);
    setFeedback(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) return;
      const res = await fetch('/api/pix/admin/flow1/test', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Falha no teste de conexão com o Mercado Pago.');
        return;
      }
      setFeedback(data.message || 'Conexão com o Mercado Pago da plataforma validada.');
    } catch {
      setError('Erro de rede ao testar conexão Mercado Pago.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunDelinquencyCycle = async () => {
    setBusyKey('run-cycle');
    setError(null);
    setFeedback(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) return;
      const res = await fetch('/api/pix/admin/flow1/subscriptions/run-cycle', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        warnedIds?: string[];
        suspendedIds?: string[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Não foi possível executar a régua de inadimplência.');
        return;
      }
      const w = data.warnedIds?.length ?? 0;
      const s = data.suspendedIds?.length ?? 0;
      setFeedback(
        `Verificação concluída: ${w} assinatura(s) em aviso de tolerância e ${s} suspensa(s).`,
      );
      await loadOverview();
    } catch {
      setError('Erro de rede ao verificar inadimplência.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const setupCents = parseBrlToCents(setupPriceBrl) ?? 49000;
    const monthlyCents = parseBrlToCents(monthlyPriceBrl) ?? 7900;
    const tol = Math.max(0, Math.min(30, Number(toleranceDays) || 5));

    setBusyKey('save-sub');
    try {
      const token = await getCurrentIdToken();
      if (!token) return;
      const res = await fetch('/api/pix/admin/flow1/subscriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: editingSubId,
          profissionalNome: clientName.trim(),
          profissionalEmail: clientEmail.trim(),
          siteSlug: siteSlug.trim(),
          tipoAtual: billingKind,
          valorImplantacaoCentavos: setupCents,
          valorMensalidadeCentavos: monthlyCents,
          cicloAtual: cyclePeriod.trim(),
          vencimentoIso: dueDate
            ? new Date(`${dueDate}T23:59:59.000Z`).toISOString()
            : undefined,
          toleranciaDias: tol,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        subscription?: PixSubscriptionRecord;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Não foi possível salvar a assinatura.');
        return;
      }
      setFeedback(`Assinatura de ${data.subscription?.profissionalNome} salva com sucesso.`);
      setEditingSubId(undefined);
      setClientName('');
      setClientEmail('');
      setSiteSlug('');
      await loadOverview();
    } catch {
      setError('Erro de rede ao salvar assinatura.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleGenerateFlow1Charge = async (
    sub: PixSubscriptionRecord,
    tipo: SubscriptionBillingKind,
  ) => {
    setBusyKey(`charge-${sub.id}-${tipo}`);
    setError(null);
    setFeedback(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) return;
      const res = await fetch('/api/pix/admin/flow1/charge', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ subscriptionId: sub.id, tipo }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        charge?: PixChargeRecord;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.charge) {
        setError(data.error || 'Falha ao gerar cobrança Pix no Mercado Pago.');
        return;
      }
      setActiveChargeModal(data.charge);
      setFeedback(
        `Cobrança ${data.charge.identificadorInterno} (${formatBrlFromCents(data.charge.valorCentavos)}) criada.`,
      );
      await loadOverview();
    } catch {
      setError('Erro de rede ao criar cobrança Pix.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSyncCharge = async (chargeId: string) => {
    setBusyKey(`sync-${chargeId}`);
    setError(null);
    setFeedback(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) return;
      const res = await fetch(
        `/api/pix/admin/flow1/charges/${encodeURIComponent(chargeId)}/sync`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        },
      );
      const data = (await res.json()) as {
        ok?: boolean;
        charge?: PixChargeRecord;
        amountMismatch?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Falha ao sincronizar status no Mercado Pago.');
        return;
      }
      if (data.amountMismatch) {
        setError(
          'Divergência detectada: valor pago no provedor é menor que o valor esperado da cobrança.',
        );
      } else {
        setFeedback(`Cobrança ${chargeId} sincronizada (${data.charge?.status}).`);
      }
      await loadOverview();
    } catch {
      setError('Erro de rede ao consultar Mercado Pago.');
    } finally {
      setBusyKey(null);
    }
  };

  const loadSubscriptionIntoForm = (sub: PixSubscriptionRecord) => {
    setEditingSubId(sub.id);
    setClientName(sub.profissionalNome);
    setClientEmail(sub.profissionalEmail);
    setSiteSlug(sub.siteSlug);
    setBillingKind(sub.tipoAtual);
    setSetupPriceBrl((sub.valorImplantacaoCentavos / 100).toFixed(2).replace('.', ','));
    setMonthlyPriceBrl((sub.valorMensalidadeCentavos / 100).toFixed(2).replace('.', ','));
    setCyclePeriod(sub.cicloAtual);
    setDueDate(sub.vencimentoIso.slice(0, 10));
    setToleranceDays(String(sub.toleranciaDias));
  };

  const buildBillingMessageText = (charge: PixChargeRecord) =>
    [
      `Olá ${charge.clienteFinalNome}!`,
      `Segue o Pix referente a: ${charge.descricao}`,
      `Valor: ${formatBrlFromCents(charge.valorCentavos)}`,
      `Código Pix Copia e Cola:`,
      charge.qrCode,
      charge.ticketUrl ? `Link do comprovante/QR: ${charge.ticketUrl}` : '',
      `Assim que o pagamento for confirmado, a liberação ocorre automaticamente.`,
    ]
      .filter(Boolean)
      .join('\n');

  const subscriptions = overview?.subscriptions || [];
  const charges = overview?.charges || [];
  const webhookEvents = overview?.webhookEvents || [];
  const auditLogs = overview?.auditLogs || [];

  return (
    <div id="admin-pix-tab" className="space-y-5">
      {/* Cabeçalho Fluxo 1 + status das chaves */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <QrCode className="w-5 h-5 text-emerald-600 dark:text-[#10B981]" aria-hidden="true" />
              <span>Pagamentos Pix · Fluxo 1 (Plataforma) &amp; Segurança</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Receba pela criação e mensalidade dos sites dos seus clientes via Mercado Pago dinâmico, com liberação automática após confirmação na API e suspensão após vencimento + tolerância.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenManuals && (
              <button
                type="button"
                id="admin-pix-open-manuals-btn"
                onClick={() => onOpenManuals('pix-bancos')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-sky-300 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 text-sky-800 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-950/50 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Manuais Pix</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleTestMercadoPago()}
              disabled={busyKey !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{busyKey === 'test-mp' ? 'Testando...' : 'Testar Mercado Pago'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleRunDelinquencyCycle()}
              disabled={busyKey !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700/60 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer disabled:opacity-50"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>
                {busyKey === 'run-cycle' ? 'Verificando...' : 'Verificar inadimplência'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void loadOverview()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3 flex items-center justify-between gap-2">
            <div>
              <span className="block text-slate-500 dark:text-slate-400">Token Mercado Pago</span>
              <strong className="text-sm">
                {overview?.mercadoPagoConfigured ? 'Configurado' : 'Pendente'}
              </strong>
            </div>
            {overview?.mercadoPagoConfigured ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3 flex items-center justify-between gap-2">
            <div>
              <span className="block text-slate-500 dark:text-slate-400">Segredo Webhook HMAC</span>
              <strong className="text-sm">
                {overview?.webhookSecretConfigured ? 'Validando assinatura' : 'Não configurado'}
              </strong>
            </div>
            {overview?.webhookSecretConfigured ? (
              <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0" />
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3 flex items-center justify-between gap-2">
            <div>
              <span className="block text-slate-500 dark:text-slate-400">Criptografia (AES-256)</span>
              <strong className="text-sm">
                {overview?.encryptionKeyConfigured
                  ? 'Chave dedicada ativa'
                  : 'Usando derivação temporária'}
              </strong>
            </div>
            <Lock
              className={`w-5 h-5 shrink-0 ${
                overview?.encryptionKeyConfigured ? 'text-emerald-500' : 'text-amber-500'
              }`}
            />
          </div>
        </div>

        {/* Proposta Pix Automático */}
        {overview?.pixAutomaticoProposal && (
          <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/25 p-3.5 text-xs">
            <button
              type="button"
              onClick={() => setShowAutomaticoInfo((v) => !v)}
              className="w-full flex items-center justify-between gap-2 font-bold text-sky-900 dark:text-sky-200 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>Pix Automático / Recorrência programada (Proposta técnica)</span>
              </span>
              {showAutomaticoInfo ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>
            {showAutomaticoInfo && (
              <div className="mt-2.5 pt-2.5 border-t border-sky-200/80 dark:border-sky-800/50 space-y-1.5 text-sky-900 dark:text-sky-200 leading-relaxed">
                <p>
                  <strong>Situação:</strong> {overview.pixAutomaticoProposal.status}
                </p>
                <p>{overview.pixAutomaticoProposal.summary}</p>
                <a
                  href={overview.pixAutomaticoProposal.apiReference}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  Documentação oficial de assinaturas/recorrência Mercado Pago
                </a>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {feedback && (
          <div className="rounded-xl border border-emerald-300 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs text-emerald-800 dark:text-emerald-200">
            {feedback}
          </div>
        )}
      </section>

      {/* Navegação interna do painel Pix */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setSubTab('subscriptions')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
            subTab === 'subscriptions'
              ? 'bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113]'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
          }`}
        >
          <QrCode className="w-3.5 h-3.5" />
          <span>Assinaturas &amp; Cobranças ({subscriptions.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('webhooks')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
            subTab === 'webhooks'
              ? 'bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113]'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
          }`}
        >
          <Webhook className="w-3.5 h-3.5" />
          <span>Eventos Webhook ({webhookEvents.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('audit')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
            subTab === 'audit'
              ? 'bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113]'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Auditoria &amp; Cláusulas LGPD ({auditLogs.length})</span>
        </button>
      </div>

      {subTab === 'subscriptions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Formulário cadastrar/atualizar assinatura */}
          <form
            onSubmit={(e) => void handleSaveSubscription(e)}
            className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-3 h-fit"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-emerald-500" />
                <span>{editingSubId ? 'Editar assinatura' : 'Nova assinatura de site'}</span>
              </h3>
              {editingSubId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSubId(undefined);
                    setClientName('');
                    setClientEmail('');
                    setSiteSlug('');
                  }}
                  className="text-xs font-semibold text-slate-500 hover:underline cursor-pointer"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Nome do cliente / profissional</label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ex.: Dra. Camila Souza"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">E-mail do cliente</label>
              <input
                type="email"
                required
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="cliente@exemplo.com"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Slug do site</label>
                <input
                  type="text"
                  required
                  value={siteSlug}
                  onChange={(e) => setSiteSlug(e.target.value)}
                  placeholder="dra-camila"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Ciclo atual</label>
                <input
                  type="text"
                  required
                  value={cyclePeriod}
                  onChange={(e) => setCyclePeriod(e.target.value)}
                  placeholder="2026-12"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Criação do site (R$)</label>
                <input
                  type="text"
                  required
                  value={setupPriceBrl}
                  onChange={(e) => setSetupPriceBrl(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Mensalidade (R$)</label>
                <input
                  type="text"
                  required
                  value={monthlyPriceBrl}
                  onChange={(e) => setMonthlyPriceBrl(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Etapa atual</label>
                <select
                  value={billingKind}
                  onChange={(e) => setBillingKind(e.target.value as SubscriptionBillingKind)}
                  className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                >
                  <option value="implantacao">Criação do site</option>
                  <option value="mensalidade">Mensalidade</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tolerância (dias)</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={toleranceDays}
                  onChange={(e) => setToleranceDays(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Data de vencimento</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
              />
            </div>

            <button
              type="submit"
              disabled={busyKey !== null}
              className="w-full py-2.5 text-xs font-bold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {busyKey === 'save-sub'
                ? 'Salvando...'
                : editingSubId
                  ? 'Atualizar assinatura'
                  : 'Cadastrar assinatura'}
            </button>
          </form>

          {/* Listas de Assinaturas e Cobranças */}
          <div className="lg:col-span-8 space-y-5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-3">
              <h3 className="text-sm font-bold">Assinaturas de criação e manutenção</h3>
              {subscriptions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhuma assinatura cadastrada ainda. Use o formulário ao lado para criar a primeira e emitir o Pix dinâmico.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {subscriptions.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1120] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-sm">{sub.profissionalNome}</strong>
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-bold ${getSubscriptionBadgeClass(sub.status)}`}
                            >
                              {getSubscriptionStatusLabel(sub.status)}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                sub.siteLiberado
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {sub.siteLiberado ? 'Site liberado' : 'Aguardando / Suspenso'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {sub.profissionalEmail} · Site: <span className="font-mono">{sub.siteSlug}</span> · Ciclo: {sub.cicloAtual} · Venc.: {sub.vencimentoIso.slice(0, 10)} (tolerância {sub.toleranciaDias}d)
                          </p>
                        </div>
                        <div className="text-right text-xs tabular-nums">
                          <span className="block">
                            Criação: <strong>{formatBrlFromCents(sub.valorImplantacaoCentavos)}</strong>
                          </span>
                          <span className="block text-slate-500 dark:text-slate-400">
                            Mensalidade: {formatBrlFromCents(sub.valorMensalidadeCentavos)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleGenerateFlow1Charge(sub, 'implantacao')}
                          disabled={busyKey !== null}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] cursor-pointer disabled:opacity-50"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>Gerar Pix Criação</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleGenerateFlow1Charge(sub, 'mensalidade')}
                          disabled={busyKey !== null}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer disabled:opacity-50"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>Gerar Pix Mensalidade</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => loadSubscriptionIntoForm(sub)}
                          className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Editar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-3">
              <h3 className="text-sm font-bold">Cobranças Pix geradas pela plataforma</h3>
              {charges.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhuma cobrança gerada ainda.
                </p>
              ) : (
                <div className="space-y-2">
                  {charges.map((ch) => (
                    <div
                      key={ch.identificadorInterno}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1120] p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold">
                            {ch.identificadorInterno}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${getChargeBadgeClass(ch.status)}`}
                          >
                            {ch.status.toUpperCase()}
                          </span>
                          <strong className="text-xs tabular-nums">
                            {formatBrlFromCents(ch.valorCentavos)}
                          </strong>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {ch.clienteFinalNome} · {ch.descricao} · {formatShortDate(ch.criadoEmIso)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActiveChargeModal(ch)}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Ver QR
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyText(ch.identificadorInterno, buildBillingMessageText(ch))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>
                            {copiedKey === ch.identificadorInterno
                              ? 'Mensagem copiada!'
                              : 'Copiar cobrança'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSyncCharge(ch.identificadorInterno)}
                          disabled={busyKey === `sync-${ch.identificadorInterno}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#1A2540] dark:border dark:border-slate-700 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${busyKey === `sync-${ch.identificadorInterno}` ? 'animate-spin' : ''}`}
                          />
                          <span>Sincronizar MP</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'webhooks' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-3">
          <h3 className="text-sm font-bold">Eventos de Webhook recebidos (idempotentes)</h3>
          {webhookEvents.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nenhum evento de webhook registrado até o momento.
            </p>
          ) : (
            <div className="space-y-2">
              {webhookEvents.map((ev, idx) => (
                <div
                  key={`${ev.dedupeKey}-${idx}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold">{ev.idExterno}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-semibold ${
                          ev.assinaturaValida
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                        }`}
                      >
                        {ev.assinaturaValida ? 'Assinatura OK' : 'Assinatura Rejeitada'}
                      </span>
                      {ev.duplicado && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-semibold">
                          Duplicado ignorado
                        </span>
                      )}
                    </div>
                    <span className="text-slate-500 dark:text-slate-400">
                      {formatIsoTime(ev.recebidoEmIso)}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{ev.detalhe}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {subTab === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-3">
            <h3 className="text-sm font-bold">Log de Auditoria Financeira &amp; Conexões</h3>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhum evento registrado ainda.
              </p>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold uppercase tracking-wider text-[11px] text-emerald-700 dark:text-emerald-300">
                        {log.acao}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {formatShortDate(log.criadoEmIso)}
                      </span>
                    </div>
                    <p>{log.detalhe}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Ator: {log.atorEmail} · Fluxo: {log.fluxo}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-3">
            <h3 className="text-sm font-bold">Textos prontos de LGPD e Termos de Uso</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {PIX_LGPD_POLICY.rolesFluxo1} {PIX_LGPD_POLICY.rolesFluxo2}
            </p>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <strong>Cláusula para Termos de Uso</strong>
                <button
                  type="button"
                  onClick={() => void copyText('lgpd-terms', PIX_LGPD_POLICY.suggestedTermsParagraph)}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>{copiedKey === 'lgpd-terms' ? 'Copiado!' : 'Copiar'}</span>
                </button>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {PIX_LGPD_POLICY.suggestedTermsParagraph}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <strong>Cláusula para Política de Privacidade</strong>
                <button
                  type="button"
                  onClick={() => void copyText('lgpd-privacy', PIX_LGPD_POLICY.suggestedPrivacyParagraph)}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>{copiedKey === 'lgpd-privacy' ? 'Copiado!' : 'Copiar'}</span>
                </button>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {PIX_LGPD_POLICY.suggestedPrivacyParagraph}
              </p>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              <strong>Retenção:</strong> {PIX_LGPD_POLICY.retention}
            </p>
          </section>
        </div>
      )}

      <PixChargeModal
        isOpen={Boolean(activeChargeModal)}
        charge={activeChargeModal}
        onClose={() => setActiveChargeModal(null)}
        onChargePaid={() => {
          void loadOverview();
        }}
      />
    </div>
  );
}
