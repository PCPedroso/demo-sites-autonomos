import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Info,
  KeyRound,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getCurrentIdToken } from '../../firebase/client';
import { formatBrlFromCents, validatePixKey } from '../../pix/brCode';
import {
  getProviderCatalogItem,
  NUBANK_GUIDANCE_NOTE,
  PIX_LGPD_POLICY,
  PIX_PROVIDER_CATALOG,
  type PixChargeRecord,
  type PixProfessionalOverviewPayload,
  type PixProviderId,
} from '../../pix/types';
import { PixChargeModal } from './PixChargeModal';

interface PixSetupWizardProps {
  user: User;
  onOpenSupport?: () => void;
}

const BACEN_PROVIDERS: ReadonlyArray<PixProviderId> = ['efi', 'inter', 'bb', 'sicoob', 'sicredi'];

function getChargeStatusBadge(status: PixChargeRecord['status']) {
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

export function PixSetupWizard({ user, onOpenSupport }: PixSetupWizardProps) {
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<PixProfessionalOverviewPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Perguntas guiadas
  const [hasMpAccount, setHasMpAccount] = useState<'yes' | 'no' | null>(null);
  const [hasCnpjMei, setHasCnpjMei] = useState<'yes' | 'no' | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<PixProviderId>('mercadopago');

  // Campos modo estático (sem API)
  const [staticKey, setStaticKey] = useState('');
  const [staticName, setStaticName] = useState(() => (user.displayName || '').slice(0, 25));
  const [staticCity, setStaticCity] = useState('');

  // Campos modo Bacen API Pix (mTLS + OAuth)
  const [bacenClientId, setBacenClientId] = useState('');
  const [bacenClientSecret, setBacenClientSecret] = useState('');
  const [bacenPixKey, setBacenPixKey] = useState('');
  const [bacenCertPem, setBacenCertPem] = useState('');
  const [bacenKeyPem, setBacenKeyPem] = useState('');
  const [bacenCertExpIso, setBacenCertExpIso] = useState('');
  const [bacenDevAppKey, setBacenDevAppKey] = useState('');
  const [bacenSandbox, setBacenSandbox] = useState(true);

  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeTestCharge, setActiveTestCharge] = useState<PixChargeRecord | null>(null);
  const [showLgpdDetails, setShowLgpdDetails] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) {
        setLoadError('Sessão Google expirada. Faça login novamente.');
        return;
      }
      const res = await fetch('/api/pix/pro/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as PixProfessionalOverviewPayload & {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setLoadError(data.error || 'Não foi possível carregar suas configurações Pix.');
        return;
      }
      setOverview(data);
      if (data.connection.provedor) {
        setSelectedProvider(data.connection.provedor);
      }
    } catch {
      setLoadError('Falha de comunicação ao carregar o módulo Pix.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Listener seguro do popup OAuth do Mercado Pago
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        !event.origin.endsWith('.run.app') &&
        !event.origin.includes('localhost') &&
        event.origin !== window.location.origin
      ) {
        return;
      }
      const payload = event.data as { type?: string; message?: string } | undefined;
      if (payload?.type === 'PIX_MP_OAUTH_SUCCESS') {
        setFeedback('Conta Mercado Pago conectada! Agora clique em "Fazer cobrança de teste".');
        setActionError(null);
        void loadOverview();
      } else if (payload?.type === 'PIX_MP_OAUTH_ERROR') {
        setActionError(payload.message || 'Não foi possível conectar ao Mercado Pago.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadOverview]);

  const guidedRecommendation = useMemo<{
    providerId: PixProviderId;
    reason: string;
  } | null>(() => {
    if (!hasMpAccount && !hasCnpjMei) return null;
    if (hasMpAccount === 'yes') {
      return {
        providerId: 'mercadopago',
        reason:
          'Como você já usa Mercado Pago, a conexão em 1 clique por OAuth é a forma mais rápida e automática (sem certificados).',
      };
    }
    if (hasCnpjMei === 'yes') {
      return {
        providerId: 'efi',
        reason:
          'Com MEI ou CNPJ, você pode usar Efí Bank ou Banco Inter com confirmação automática (ou começar grátis com Chave Pix sem API).',
      };
    }
    return {
      providerId: 'brcode_estatico',
      reason:
        'Para conta pessoal (ou Nubank/outros bancos sem API pública), recomendamos a Chave Pix sem API (gratuita) ou abrir uma conta Mercado Pago gratuita.',
    };
  }, [hasMpAccount, hasCnpjMei]);

  const staticKeyValidation = useMemo(() => {
    if (!staticKey.trim()) return null;
    return validatePixKey(staticKey);
  }, [staticKey]);

  const bacenKeyValidation = useMemo(() => {
    if (!bacenPixKey.trim()) return null;
    return validatePixKey(bacenPixKey);
  }, [bacenPixKey]);

  const activeCatalog = useMemo(
    () => getProviderCatalogItem(selectedProvider),
    [selectedProvider],
  );

  const handleConnectMercadoPagoOAuth = async () => {
    setBusy('oauth');
    setActionError(null);
    setFeedback(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) throw new Error('Faça login novamente para conectar.');
      const res = await fetch('/api/pix/pro/oauth/mercadopago/url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = (await res.json()) as { ok?: boolean; url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(
          data.error || 'OAuth do Mercado Pago ainda não está configurado no servidor.',
        );
      }
      const popup = window.open(data.url, 'mp_pix_oauth', 'width=640,height=720');
      if (!popup) {
        throw new Error(
          'O navegador bloqueou a janela do Mercado Pago. Permita pop-ups para este site e tente de novo.',
        );
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Erro ao iniciar conexão com Mercado Pago.',
      );
    } finally {
      setBusy(null);
    }
  };

  const handleSaveStatic = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('static');
    setActionError(null);
    setFeedback(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) throw new Error('Sessão expirada.');
      const res = await fetch('/api/pix/pro/connect/static', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          chavePix: staticKey,
          nomeRecebedor: staticName,
          cidadeRecebedora: staticCity,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Não foi possível salvar sua chave Pix.');
      }
      setFeedback('Chave Pix salva! Clique em "Fazer cobrança de teste" para conferir o QR Code.');
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao salvar chave Pix.');
    } finally {
      setBusy(null);
    }
  };

  const handleSaveBacen = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('bacen');
    setActionError(null);
    setFeedback(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) throw new Error('Sessão expirada.');
      const res = await fetch('/api/pix/pro/connect/bacen', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          provedor: selectedProvider,
          clientId: bacenClientId,
          clientSecret: bacenClientSecret,
          chavePix: bacenPixKey,
          certPem: bacenCertPem,
          keyPem: bacenKeyPem,
          certExpiresAtIso: bacenCertExpIso || undefined,
          developerAppKey: bacenDevAppKey || undefined,
          sandbox: bacenSandbox,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; message?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Não foi possível validar as credenciais no banco.');
      }
      setFeedback(data.message || 'Credenciais validadas com sucesso! Faça uma cobrança de teste.');
      await loadOverview();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Erro ao validar credenciais do banco.',
      );
    } finally {
      setBusy(null);
    }
  };

  const handleCreateTestCharge = async () => {
    setBusy('test');
    setActionError(null);
    setFeedback(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) throw new Error('Sessão expirada.');
      const res = await fetch('/api/pix/pro/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ valorCentavos: 100 }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        charge?: PixChargeRecord;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.charge) {
        throw new Error(data.error || 'Não foi possível gerar a cobrança de teste.');
      }
      setActiveTestCharge(data.charge);
      setFeedback('Cobrança de teste gerada! Escaneie o QR Code para confirmar seu nome/conta.');
      await loadOverview();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Erro ao executar cobrança de teste.',
      );
    } finally {
      setBusy(null);
    }
  };

  const handleMarkPaidManual = async (chargeId: string) => {
    setBusy(`paid:${chargeId}`);
    setActionError(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) throw new Error('Sessão expirada.');
      const res = await fetch(`/api/pix/pro/charges/${encodeURIComponent(chargeId)}/mark-paid`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Não foi possível marcar como pago.');
      }
      setFeedback('Cobrança marcada como paga manualmente.');
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao atualizar cobrança.');
    } finally {
      setBusy(null);
    }
  };

  const handleDisconnect = async () => {
    setBusy('disconnect');
    setActionError(null);
    setFeedback(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) throw new Error('Sessão expirada.');
      const res = await fetch('/api/pix/pro/disconnect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Não foi possível desconectar.');
      }
      setFeedback('Conexão Pix revogada e credenciais removidas com segurança.');
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao desconectar.');
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
        Carregando assistente "Receba por Pix"...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-4 text-xs text-red-700 dark:text-red-300 space-y-2">
        <p className="font-semibold">{loadError}</p>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  const conn = overview?.connection;
  const isConnected = conn?.status === 'conectado';

  return (
    <div id="pix-setup-wizard" className="space-y-5 text-xs">
      {/* Aviso de transparência e ajuda */}
      <div className="rounded-xl border border-emerald-300/70 dark:border-emerald-700/50 bg-emerald-50/70 dark:bg-emerald-950/25 p-4 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Receba por Pix direto na sua conta
              </h3>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                O dinheiro dos seus clientes cai <strong>diretamente na sua conta bancária ou Mercado Pago</strong> — nunca passa pela conta da plataforma e não cobramos comissão por venda. Cada profissional paga apenas as tarifas normais do próprio contrato com seu banco/provedor.
              </p>
            </div>
          </div>

          {onOpenSupport && (
            <button
              type="button"
              onClick={onOpenSupport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-[#0B1120] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/60 cursor-pointer shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Precisa de ajuda? Falar com suporte</span>
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg border border-red-300 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3 text-red-700 dark:text-red-300 font-medium">
          {actionError}
        </div>
      )}
      {feedback && !actionError && (
        <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-emerald-800 dark:text-emerald-200 font-medium">
          {feedback}
        </div>
      )}

      {/* Painel de status atual */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold">
              Status do recebimento no seu site
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-sm text-slate-900 dark:text-white">
                {conn?.provedorLabel || 'Não configurado'}
              </strong>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                  isConnected
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]'
                    : conn?.status === 'certificado_expirado' || conn?.status === 'erro_token'
                      ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                      : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {isConnected
                  ? 'Conectado'
                  : conn?.status === 'certificado_expirado'
                    ? 'Certificado vencido'
                    : conn?.status === 'erro_token'
                      ? 'Atenção na conexão'
                      : 'Desconectado'}
              </span>
            </div>
            {isConnected && (
              <p className="text-slate-500 dark:text-slate-400">
                {conn.supportsAutoConfirmation
                  ? 'Confirmação automática via API/Webhook.'
                  : 'Modo gratuito manual (você marca como pago após conferir o extrato).'}{' '}
                · Conta: {conn.contaExternaIdMasked || conn.chavePixMasked}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isConnected && (
              <>
                <button
                  type="button"
                  id="pix-test-charge-btn"
                  onClick={() => void handleCreateTestCharge()}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{busy === 'test' ? 'Gerando teste...' : 'Fazer cobrança de teste (R$ 1,00)'}</span>
                </button>

                <button
                  type="button"
                  id="pix-disconnect-btn"
                  onClick={() => void handleDisconnect()}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 font-semibold hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Desconectar</span>
                </button>
              </>
            )}
          </div>
        </div>

        {conn?.certificadoProximoVencimento && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3 flex items-start gap-2 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Alerta de certificado mTLS:</strong> seu certificado vence em{' '}
              {conn.certificadoExpiraEmIso
                ? new Date(conn.certificadoExpiraEmIso).toLocaleDateString('pt-BR')
                : 'breve'}
              . Gere um novo no painel do banco para evitar interrupções.
            </span>
          </div>
        )}

        {/* KPIs rápidos */}
        {overview && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-2.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Pagas</span>
              <strong className="block text-base tabular-nums text-emerald-600 dark:text-emerald-400">
                {overview.stats.pagas}
              </strong>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-2.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Pendentes</span>
              <strong className="block text-base tabular-nums text-amber-600 dark:text-amber-400">
                {overview.stats.pendentes}
              </strong>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-2.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Expiradas</span>
              <strong className="block text-base tabular-nums text-slate-600 dark:text-slate-300">
                {overview.stats.expiradas}
              </strong>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-2.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Recebido</span>
              <strong className="block text-base tabular-nums">
                {formatBrlFromCents(overview.stats.totalRecebidoCentavos)}
              </strong>
            </div>
          </div>
        )}
      </div>

      {/* Passo 1: Escolha guiada */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2 font-bold text-sm">
          <Sparkles className="w-4 h-4 text-sky-500" aria-hidden="true" />
          <span>1. Qual opção combina mais com você?</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <span className="block font-semibold text-slate-700 dark:text-slate-200">
              Você já tem conta no Mercado Pago?
            </span>
            <div className="flex gap-2">
              {(['yes', 'no'] as const).map((ans) => (
                <button
                  key={ans}
                  type="button"
                  onClick={() => {
                    setHasMpAccount(ans);
                    if (ans === 'yes') setSelectedProvider('mercadopago');
                  }}
                  className={`flex-1 py-1.5 px-3 rounded-lg border font-semibold cursor-pointer ${
                    hasMpAccount === ans
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {ans === 'yes' ? 'Sim, tenho' : 'Não tenho'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block font-semibold text-slate-700 dark:text-slate-200">
              Você possui CNPJ ou MEI ativo?
            </span>
            <div className="flex gap-2">
              {(['yes', 'no'] as const).map((ans) => (
                <button
                  key={ans}
                  type="button"
                  onClick={() => {
                    setHasCnpjMei(ans);
                    if (hasMpAccount === 'no') {
                      setSelectedProvider(ans === 'yes' ? 'efi' : 'brcode_estatico');
                    }
                  }}
                  className={`flex-1 py-1.5 px-3 rounded-lg border font-semibold cursor-pointer ${
                    hasCnpjMei === ans
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {ans === 'yes' ? 'Sim (MEI / CNPJ)' : 'Não (uso CPF)'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {guidedRecommendation && (
          <div className="rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sky-950 dark:text-sky-100">
              <strong>Sugestão:</strong> {guidedRecommendation.reason}
            </p>
            <button
              type="button"
              onClick={() => setSelectedProvider(guidedRecommendation.providerId)}
              className="px-3 py-1.5 rounded-lg bg-sky-700 text-white font-semibold cursor-pointer shrink-0"
            >
              Usar recomendação
            </button>
          </div>
        )}

        {/* Nota Nubank */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <div className="space-y-0.5 text-slate-600 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-white">{NUBANK_GUIDANCE_NOTE.title}</strong>
            <p>
              {NUBANK_GUIDANCE_NOTE.summary} {NUBANK_GUIDANCE_NOTE.recommendation}
            </p>
          </div>
        </div>
      </div>

      {/* Passo 2: Escolha do provedor e configuração */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="space-y-2">
          <span className="block font-bold text-sm">2. Escolha e configure seu provedor</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PIX_PROVIDER_CATALOG.map((item) => {
              const active = selectedProvider === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedProvider(item.id)}
                  className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="block font-bold truncate">{item.shortLabel}</span>
                  <span
                    className={`block text-[10px] mt-0.5 ${
                      active ? 'opacity-85' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.supportsAutoConfirmation ? 'Automático (API)' : 'Gratuito (Manual)'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Detalhes e passo a passo do provedor selecionado */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold">{activeCatalog.name}</h4>
              <p className="text-slate-500 dark:text-slate-400">
                {activeCatalog.authMethodLabel} ·{' '}
                {activeCatalog.requiresPjOrMei ? 'Exige MEI ou CNPJ' : 'Aceita CPF, MEI e CNPJ'}
              </p>
            </div>
            {activeCatalog.officialDocsUrl && (
              <a
                href={activeCatalog.officialDocsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-300 hover:underline"
              >
                <span>Documentação oficial</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          <p className="text-slate-600 dark:text-slate-300">
            <strong>Tarifas:</strong> {activeCatalog.knownFeesSummary}
          </p>

          <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-300">
            {activeCatalog.setupSteps.map((stepText, idx) => (
              <li key={idx}>{stepText}</li>
            ))}
          </ol>

          {/* Formulário específico do provedor selecionado */}
          {selectedProvider === 'mercadopago' && (
            <div className="pt-2 space-y-3">
              {!overview?.mercadoPagoOAuthAvailable && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3 text-amber-900 dark:text-amber-200">
                  <strong>Configuração pendente do servidor:</strong> para liberar o botão "Conectar Mercado Pago" para seus clientes, configure <code className="font-mono">MERCADO_PAGO_CLIENT_ID</code> e <code className="font-mono">MERCADO_PAGO_CLIENT_SECRET</code> com a URL de retorno <code className="font-mono break-all">{overview?.oauthCallbackUrl}</code>.
                </div>
              )}

              <button
                type="button"
                id="pix-mp-oauth-connect-btn"
                onClick={() => void handleConnectMercadoPagoOAuth()}
                disabled={busy !== null}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold disabled:opacity-50 cursor-pointer"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>
                  {busy === 'oauth' ? 'Abrindo Mercado Pago...' : 'Conectar Mercado Pago (OAuth)'}
                </span>
              </button>
            </div>
          )}

          {selectedProvider === 'brcode_estatico' && (
            <form onSubmit={(e) => void handleSaveStatic(e)} className="pt-2 space-y-3">
              <div className="space-y-1">
                <label htmlFor="pix-static-key" className="block font-semibold">
                  Sua Chave Pix (CPF, CNPJ, e-mail, celular +55 ou chave aleatória)
                </label>
                <input
                  id="pix-static-key"
                  type="text"
                  required
                  value={staticKey}
                  onChange={(e) => setStaticKey(e.target.value)}
                  placeholder="Ex.: seu@email.com ou +5554999998888"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                />
                {staticKeyValidation && (
                  <p
                    className={`text-[11px] font-medium ${
                      staticKeyValidation.valid
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {staticKeyValidation.valid
                      ? `Chave válida (${staticKeyValidation.kind?.toUpperCase()}): ${staticKeyValidation.normalized}`
                      : staticKeyValidation.error}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="pix-static-name" className="block font-semibold">
                    Nome do titular (máx. 25 letras)
                  </label>
                  <input
                    id="pix-static-name"
                    type="text"
                    required
                    maxLength={25}
                    value={staticName}
                    onChange={(e) => setStaticName(e.target.value)}
                    placeholder="Ex.: MARIA SILVA"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="pix-static-city" className="block font-semibold">
                    Cidade (máx. 15 letras)
                  </label>
                  <input
                    id="pix-static-city"
                    type="text"
                    required
                    maxLength={15}
                    value={staticCity}
                    onChange={(e) => setStaticCity(e.target.value)}
                    placeholder="Ex.: MARAU"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-2.5 text-amber-900 dark:text-amber-200">
                <strong>Importante:</strong> neste modo gratuito o status <strong>não é automático</strong>. Você recebe o Pix direto na sua conta e clica em "Marcar como pago" no painel.
              </div>

              <button
                type="submit"
                id="pix-save-static-btn"
                disabled={busy !== null}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 font-bold disabled:opacity-50 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>{busy === 'static' ? 'Salvando...' : 'Salvar chave Pix gratuita'}</span>
              </button>
            </form>
          )}

          {BACEN_PROVIDERS.includes(selectedProvider) && (
            <form onSubmit={(e) => void handleSaveBacen(e)} className="pt-2 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-semibold">Client ID</label>
                  <input
                    type="text"
                    required
                    value={bacenClientId}
                    onChange={(e) => setBacenClientId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-semibold">Client Secret</label>
                  <input
                    type="password"
                    required
                    value={bacenClientSecret}
                    onChange={(e) => setBacenClientSecret(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-semibold">Chave Pix cadastrada no banco</label>
                  <input
                    type="text"
                    required
                    value={bacenPixKey}
                    onChange={(e) => setBacenPixKey(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  />
                  {bacenKeyValidation && !bacenKeyValidation.valid && (
                    <p className="text-[11px] text-red-600 dark:text-red-400">
                      {bacenKeyValidation.error}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="block font-semibold">Validade do certificado mTLS (opcional)</label>
                  <input
                    type="date"
                    value={bacenCertExpIso}
                    onChange={(e) => setBacenCertExpIso(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  />
                </div>
              </div>

              {selectedProvider === 'bb' && (
                <div className="space-y-1">
                  <label className="block font-semibold">Developer Application Key (gw-dev-app-key)</label>
                  <input
                    type="text"
                    value={bacenDevAppKey}
                    onChange={(e) => setBacenDevAppKey(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-semibold">Certificado público mTLS (.pem)</label>
                  <textarea
                    rows={3}
                    required
                    value={bacenCertPem}
                    onChange={(e) => setBacenCertPem(e.target.value)}
                    placeholder="-----BEGIN CERTIFICATE-----"
                    className="w-full px-3 py-2 font-mono text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-semibold">Chave privada mTLS (.pem)</label>
                  <textarea
                    rows={3}
                    required
                    value={bacenKeyPem}
                    onChange={(e) => setBacenKeyPem(e.target.value)}
                    placeholder="-----BEGIN PRIVATE KEY-----"
                    className="w-full px-3 py-2 font-mono text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bacenSandbox}
                  onChange={(e) => setBacenSandbox(e.target.checked)}
                  className="w-4 h-4 accent-emerald-500"
                />
                <span>Usar ambiente de testes (Sandbox / Homologação)</span>
              </label>

              <div>
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 font-bold disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {busy === 'bacen'
                      ? 'Validando credenciais mTLS...'
                      : 'Validar e salvar credenciais'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Últimas cobranças do profissional */}
      {overview && overview.charges.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold">Últimas cobranças emitidas no seu site</h4>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-300 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Atualizar</span>
            </button>
          </div>

          <div className="space-y-2">
            {overview.charges.slice(0, 10).map((c) => (
              <div
                key={c.identificadorInterno}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-bold truncate">
                    {c.descricao} {c.isTeste ? '(Teste)' : ''}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    {formatBrlFromCents(c.valorCentavos)} · {c.clienteFinalNome} ·{' '}
                    <span className="font-mono">{c.identificadorInterno}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${getChargeStatusBadge(c.status)}`}
                  >
                    {c.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTestCharge(c)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Ver QR
                  </button>
                  {!c.automatico && c.status === 'pendente' && (
                    <button
                      type="button"
                      onClick={() => void handleMarkPaidManual(c.identificadorInterno)}
                      disabled={busy !== null}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-500 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Marcar como pago</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* LGPD e Termos de Uso */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-slate-700 dark:text-slate-200">
            Privacidade, LGPD e Termos do Recebimento Pix
          </span>
          <button
            type="button"
            onClick={() => setShowLgpdDetails((v) => !v)}
            className="font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
          >
            {showLgpdDetails ? 'Ocultar detalhes' : 'Ver cláusulas sugeridas'}
          </button>
        </div>
        <p className="text-slate-500 dark:text-slate-400">
          {PIX_LGPD_POLICY.rolesFluxo2}
        </p>
        {showLgpdDetails && (
          <div className="pt-2 space-y-2 text-slate-600 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800">
            <p>{PIX_LGPD_POLICY.dataMinimization}</p>
            <p>{PIX_LGPD_POLICY.retention}</p>
            <p className="italic">{PIX_LGPD_POLICY.suggestedTermsParagraph}</p>
            <p className="italic">{PIX_LGPD_POLICY.suggestedPrivacyParagraph}</p>
          </div>
        )}
      </div>

      <PixChargeModal
        isOpen={Boolean(activeTestCharge)}
        charge={activeTestCharge}
        onClose={() => setActiveTestCharge(null)}
        onChargePaid={() => void loadOverview()}
      />
    </div>
  );
}
