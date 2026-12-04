import React, { useEffect, useState } from 'react';
import { Bell, Send, Server, SlidersHorizontal, Sparkles, Volume2 } from 'lucide-react';
import { type ContactPublicConfig } from '../../analytics/metrics';
import { getCurrentIdToken, saveContactPublicConfig } from '../../firebase/client';
import { formatFirestoreActionError } from '../../firebase/errors';
import {
  formatIsoTime,
  type AlertChannelKey,
  type ChannelDiagnosisItem,
  type ChannelDispatchDetail,
  type ServerAlertStatus,
} from './adminUtils';

interface AlertsTabProps {
  browserAlertEnabled: boolean;
  soundAlertEnabled: boolean;
  notificationPermission: string;
  onToggleBrowserAlerts: () => Promise<void>;
  onToggleSoundAlerts: () => void;
  serverAlerts: ServerAlertStatus | null;
  loadingServerAlerts: boolean;
  serverAlertError: string | null;
  onRefreshServerAlerts: () => Promise<void>;
  publicConfig: Omit<ContactPublicConfig, 'updatedAtMs'>;
}

const SURFACE_CARD =
  'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31]';
const SUB_CARD =
  'rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A]';
const INPUT_BASE =
  'w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8]/70 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-[#10B981]';
const PRIMARY_BTN =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 transition-opacity disabled:opacity-45 cursor-pointer';
const SECONDARY_BTN =
  'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#1A2540] text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors disabled:opacity-45 cursor-pointer';

export function AlertsTab({
  browserAlertEnabled,
  soundAlertEnabled,
  notificationPermission,
  onToggleBrowserAlerts,
  onToggleSoundAlerts,
  serverAlerts,
  loadingServerAlerts,
  serverAlertError,
  onRefreshServerAlerts,
  publicConfig,
}: AlertsTabProps) {
  const [testingServerAlert, setTestingServerAlert] = useState<
    AlertChannelKey | 'all' | null
  >(null);
  const [testAlertFeedback, setTestAlertFeedback] = useState<string | null>(null);
  const [testAlertDetails, setTestAlertDetails] = useState<ChannelDispatchDetail[]>([]);

  const [publicConfigDraft, setPublicConfigDraft] =
    useState<Omit<ContactPublicConfig, 'updatedAtMs'>>(publicConfig);
  const [savingPublicConfig, setSavingPublicConfig] = useState(false);
  const [publicConfigSaved, setPublicConfigSaved] = useState(false);
  const [publicConfigError, setPublicConfigError] = useState<string | null>(null);

  useEffect(() => {
    setPublicConfigDraft(publicConfig);
  }, [publicConfig]);

  const activeServerChannelNames = serverAlerts
    ? Object.entries(serverAlerts.channels)
        .filter(([, enabled]) => enabled)
        .map(([key]) => {
          const map: Record<string, string> = {
            webhook: 'Webhook automático',
            whatsappCallMeBot: 'WhatsApp silencioso (CallMeBot)',
            whatsappCloud: 'WhatsApp Cloud API',
            telegram: 'Bot Telegram',
            resendEmail: 'E-mail transacional (Resend)',
          };
          return map[key] || key;
        })
    : [];

  const handleTestBackgroundAlert = async (channel?: AlertChannelKey) => {
    setTestingServerAlert(channel || 'all');
    setTestAlertFeedback(null);
    setTestAlertDetails([]);
    try {
      const token = await getCurrentIdToken();
      if (!token) return;
      const res = await fetch('/api/alerts/test', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(channel ? { channel } : {}),
      });
      if (!res.ok) {
        setTestAlertFeedback('Não foi possível executar o disparo de teste.');
        return;
      }
      const data = (await res.json()) as {
        ok: boolean;
        entry?: {
          mode: string;
          succeeded: string[];
          attempted: string[];
          details?: ChannelDispatchDetail[];
        };
        diagnostics?: ChannelDiagnosisItem[];
      };

      const details = data.entry?.details || [];
      setTestAlertDetails(details);

      if (data.entry?.succeeded.length && details.every((d) => d.ok)) {
        setTestAlertFeedback(
          `Teste concluído com sucesso (${data.entry.succeeded.join(', ')}).`,
        );
      } else if (details.length > 0) {
        const failedCount = details.filter((d) => !d.ok).length;
        const okCount = details.filter((d) => d.ok).length;
        setTestAlertFeedback(
          okCount > 0
            ? `Teste parcial: ${okCount} canal(is) enviado(s) e ${failedCount} com erro abaixo.`
            : 'O servidor tentou o disparo, mas o provedor retornou erro (veja o detalhe abaixo).',
        );
      } else if (channel) {
        const diag = data.diagnostics?.find((d) => d.key === channel);
        setTestAlertFeedback(
          diag
            ? `${diag.label}: ${diag.hint}`
            : 'Esse canal não está ativo nas variáveis do servidor.',
        );
      } else {
        setTestAlertFeedback(
          'Nenhum canal externo está ativo no servidor agora. Confira o diagnóstico abaixo.',
        );
      }
      await onRefreshServerAlerts();
    } catch {
      setTestAlertFeedback('Erro ao testar alerta em segundo plano.');
    } finally {
      setTestingServerAlert(null);
    }
  };

  const handleSavePublicConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPublicConfig(true);
    setPublicConfigSaved(false);
    setPublicConfigError(null);
    try {
      await saveContactPublicConfig(publicConfigDraft);
      setPublicConfigSaved(true);
      window.setTimeout(() => setPublicConfigSaved(false), 3000);
    } catch (err) {
      setPublicConfigError(
        formatFirestoreActionError(err, 'Não foi possível salvar as configurações públicas.'),
      );
    } finally {
      setSavingPublicConfig(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      {/* Bloco 1 — Alertas Locais no Navegador & Diagnóstico do Servidor */}
      <div className="space-y-6">
        <section className={`${SURFACE_CARD} p-5 sm:p-6 space-y-4`}>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-[#F1F5F9]">
              Alertas locais no navegador e áudio
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
              Receba aviso imediato quando um visitante enviar nova mensagem enquanto o painel estiver aberto.
            </p>
          </div>

          <div className="space-y-3">
            <div className={`${SUB_CARD} flex items-center justify-between gap-3 p-3.5`}>
              <div className="flex items-center gap-3 min-w-0">
                <span className="p-2 rounded-lg bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-[#10B981] shrink-0">
                  <Bell className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Notificações do navegador
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    {notificationPermission === 'granted'
                      ? browserAlertEnabled
                        ? 'Permissão concedida · Alertas ativos neste navegador'
                        : 'Permissão concedida · Pausadas manualmente'
                      : notificationPermission === 'denied'
                        ? 'Bloqueadas nas permissões do navegador'
                        : notificationPermission === 'unsupported'
                          ? 'Não suportadas neste navegador'
                          : 'Clique ao lado para autorizar avisos na tela'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={browserAlertEnabled}
                onClick={() => void onToggleBrowserAlerts()}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer shrink-0 ${
                  browserAlertEnabled
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/30'
                    : 'bg-white dark:bg-[#1A2540] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-[#F1F5F9] hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {browserAlertEnabled ? 'Ativo' : 'Ativar'}
              </button>
            </div>

            <div className={`${SUB_CARD} flex items-center justify-between gap-3 p-3.5`}>
              <div className="flex items-center gap-3 min-w-0">
                <span className="p-2 rounded-lg bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-[#10B981] shrink-0">
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Alerta sonoro discreto (Chime)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Toca um sinal suave no painel ao chegar um novo contato
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={soundAlertEnabled}
                onClick={onToggleSoundAlerts}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer shrink-0 ${
                  soundAlertEnabled
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/30'
                    : 'bg-white dark:bg-[#1A2540] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-[#F1F5F9] hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {soundAlertEnabled ? 'Ativo' : 'Silenciado'}
              </button>
            </div>
          </div>
        </section>

        <section className={`${SURFACE_CARD} p-5 sm:p-6 space-y-4`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Server
                className="w-4 h-4 text-slate-700 dark:text-[#38BDF8] mt-1 shrink-0"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-[#F1F5F9]">
                  Canais em Segundo Plano no Servidor
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                  Diagnóstico das variáveis de ambiente e teste individual ou em lote dos provedores conectados.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={testingServerAlert !== null}
              onClick={() => void handleTestBackgroundAlert()}
              className={`${PRIMARY_BTN} py-2 whitespace-nowrap shrink-0`}
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {testingServerAlert === 'all'
                  ? 'Testando canais...'
                  : 'Testar todos os canais ativos'}
              </span>
            </button>
          </div>

          {serverAlertError && (
            <p className="text-xs font-medium text-red-700 dark:text-[#FFDAD7] rounded-lg border border-red-200 dark:border-[#EF4444]/40 bg-red-50 dark:bg-[#68000A]/50 px-3 py-2">
              {serverAlertError}
            </p>
          )}

          {loadingServerAlerts ? (
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Verificando canais no servidor...
            </p>
          ) : serverAlerts ? (
            <div className="space-y-3.5 text-xs">
              <div className={`${SUB_CARD} p-3.5 space-y-1.5`}>
                <p className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-500 dark:text-[#94A3B8]">
                    Destino pré-definido:
                  </span>
                  <strong className="font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
                    {serverAlerts.targetMasked}
                  </strong>
                </p>
                <p className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-500 dark:text-[#94A3B8]">
                    Canais externos reconhecidos:
                  </span>
                  <strong className="font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    {activeServerChannelNames.length > 0
                      ? activeServerChannelNames.join(', ')
                      : 'Nenhum canal externo ativo no momento'}
                  </strong>
                </p>
              </div>

              {serverAlerts.diagnostics && serverAlerts.diagnostics.length > 0 && (
                <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/50 dark:bg-[#0F172A]">
                  {serverAlerts.diagnostics.map((item) => {
                    const badgeClass =
                      item.state === 'active'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/30'
                        : item.state === 'disabled'
                          ? 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-[#1A2540] dark:text-[#94A3B8] dark:border-slate-700'
                          : 'bg-amber-100 text-amber-900 border-amber-200 dark:bg-[#472A00] dark:text-[#FFDDB8] dark:border-[#F59E0B]/30';
                    const stateLabel =
                      item.state === 'active'
                        ? 'Ativo'
                        : item.state === 'disabled'
                          ? 'Inativo'
                          : item.state === 'incomplete'
                            ? 'Incompleto'
                            : 'Formato inválido';

                    return (
                      <div
                        key={item.key}
                        className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-slate-900 dark:text-[#F1F5F9]">
                              {item.label}
                            </p>
                            <span
                              className={`px-2 py-0.5 text-[10px] font-semibold rounded-md border ${badgeClass}`}
                            >
                              {stateLabel}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            {item.hint}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={testingServerAlert !== null}
                          onClick={() => void handleTestBackgroundAlert(item.key)}
                          className={`${SECONDARY_BTN} shrink-0 whitespace-nowrap`}
                        >
                          {testingServerAlert === item.key ? 'Testando...' : 'Testar canal'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {testAlertFeedback && (
                <div className="space-y-2">
                  <p
                    className={`text-xs font-medium rounded-lg p-3 border ${
                      testAlertDetails.some((d) => !d.ok)
                        ? 'text-amber-900 dark:text-[#FFDDB8] bg-amber-50 dark:bg-[#472A00]/60 border-amber-200 dark:border-[#F59E0B]/30'
                        : 'text-emerald-800 dark:text-[#6FFBBE] bg-emerald-50 dark:bg-[#003824]/60 border-emerald-200 dark:border-[#10B981]/30'
                    }`}
                  >
                    {testAlertFeedback}
                  </p>

                  {testAlertDetails.length > 0 && (
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A]">
                      {testAlertDetails.map((d, idx) => (
                        <div
                          key={`${d.channel}-${idx}`}
                          className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="font-semibold text-slate-800 dark:text-[#F1F5F9]">
                            {d.label}
                          </span>
                          <span
                            className={
                              d.ok
                                ? 'text-emerald-700 dark:text-[#6FFBBE]'
                                : 'text-red-600 dark:text-[#FFDAD7]'
                            }
                          >
                            {d.detail}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {serverAlerts.recentDispatches.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="font-semibold text-slate-700 dark:text-[#F1F5F9]">
                    Últimos registros de alerta do servidor
                  </p>
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A]">
                    {serverAlerts.recentDispatches.slice(0, 5).map((item, idx) => (
                      <div
                        key={`${item.protocol}-${idx}`}
                        className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-[#F1F5F9]">
                          {item.protocol} ·{' '}
                          <span className="font-sans">
                            {item.event === 'followup' ? 'Nova resposta' : 'Novo contato'}
                          </span>
                        </span>
                        <span className="text-slate-500 dark:text-[#94A3B8] tabular-nums">
                          {item.succeeded.length > 0
                            ? `Enviado (${item.succeeded.join(', ')})`
                            : item.attempted.length > 0
                              ? `Falha (${item.attempted.join(', ')})`
                              : 'Painel'}
                          {' · '}
                          <span className="font-mono">{formatIsoTime(item.atIso)}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </section>
      </div>

      {/* Bloco 2 — Parâmetros Públicos do Atendimento e Seção Comercial (#quero-meu-site) */}
      <section className={`${SURFACE_CARD} p-5 sm:p-6 space-y-5 h-fit`}>
        <div className="flex items-start gap-2.5">
          <SlidersHorizontal
            className="w-4 h-4 text-slate-700 dark:text-[#10B981] mt-1 shrink-0"
            aria-hidden="true"
          />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-[#F1F5F9]">
              Parâmetros Públicos do Atendimento e Vitrine
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
              Atualiza instantaneamente a janela de contato direto e a seção comercial exibida aos visitantes.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSavePublicConfig(e)} className="space-y-4">
          <label className={`${SUB_CARD} flex items-center justify-between gap-3 p-3.5 cursor-pointer`}>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                Atendimento direto no site ativo
              </p>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                {publicConfigDraft.directContactEnabled
                  ? 'Recebendo novos contatos diretos pela aplicação'
                  : 'Atendimento direto pausado temporariamente na vitrine'}
              </p>
            </div>
            <input
              type="checkbox"
              checked={publicConfigDraft.directContactEnabled}
              onChange={(e) =>
                setPublicConfigDraft((prev) => ({
                  ...prev,
                  directContactEnabled: e.target.checked,
                }))
              }
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 accent-slate-900 dark:accent-[#10B981] shrink-0"
            />
          </label>

          <div>
            <label
              htmlFor="cfg-headline"
              className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1.5"
            >
              Título de boas-vindas da janela de contato
            </label>
            <input
              id="cfg-headline"
              type="text"
              maxLength={120}
              required
              value={publicConfigDraft.welcomeHeadline}
              onChange={(e) =>
                setPublicConfigDraft((prev) => ({
                  ...prev,
                  welcomeHeadline: e.target.value,
                }))
              }
              className={INPUT_BASE}
            />
          </div>

          <div>
            <label
              htmlFor="cfg-desc"
              className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1.5"
            >
              Descrição curta / mensagem de boas-vindas
            </label>
            <textarea
              id="cfg-desc"
              rows={3}
              maxLength={240}
              required
              value={publicConfigDraft.welcomeDescription}
              onChange={(e) =>
                setPublicConfigDraft((prev) => ({
                  ...prev,
                  welcomeDescription: e.target.value,
                }))
              }
              className={INPUT_BASE}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cfg-sla"
                className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1.5"
              >
                Prazo de retorno (SLA)
              </label>
              <input
                id="cfg-sla"
                type="text"
                maxLength={100}
                required
                value={publicConfigDraft.responseSla}
                onChange={(e) =>
                  setPublicConfigDraft((prev) => ({
                    ...prev,
                    responseSla: e.target.value,
                  }))
                }
                className={INPUT_BASE}
              />
            </div>
            <div>
              <label
                htmlFor="cfg-hours"
                className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1.5"
              >
                Horário de atendimento
              </label>
              <input
                id="cfg-hours"
                type="text"
                minLength={4}
                maxLength={120}
                required
                value={publicConfigDraft.serviceHours}
                onChange={(e) =>
                  setPublicConfigDraft((prev) => ({
                    ...prev,
                    serviceHours: e.target.value,
                  }))
                }
                className={INPUT_BASE}
              />
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200/80 dark:border-[#10B981]/25 bg-emerald-50/40 dark:bg-[#003824]/20 p-4 space-y-3">
            <div className="flex items-start gap-2">
              <Sparkles
                className="w-4 h-4 text-emerald-700 dark:text-[#10B981] mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-[#F1F5F9]">
                  Parâmetros Comerciais Exibidos na Vitrine (<code className="font-mono text-[11px]">#quero-meu-site</code>)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  Exibidos dinamicamente na página principal conforme a demanda atual.
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="cfg-delivery"
                className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1.5"
              >
                Prazo estimado de entrega
              </label>
              <input
                id="cfg-delivery"
                type="text"
                minLength={4}
                maxLength={140}
                required
                value={publicConfigDraft.deliveryEstimate}
                onChange={(e) =>
                  setPublicConfigDraft((prev) => ({
                    ...prev,
                    deliveryEstimate: e.target.value,
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-[#10B981]"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-maint-single"
                className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1.5"
              >
                Referência de manutenção avulsa
              </label>
              <input
                id="cfg-maint-single"
                type="text"
                minLength={4}
                maxLength={140}
                required
                value={publicConfigDraft.maintenanceSingleRef}
                onChange={(e) =>
                  setPublicConfigDraft((prev) => ({
                    ...prev,
                    maintenanceSingleRef: e.target.value,
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-[#10B981]"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-maint-monthly"
                className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1.5"
              >
                Referência de plano mensal de manutenção
              </label>
              <input
                id="cfg-maint-monthly"
                type="text"
                minLength={4}
                maxLength={140}
                required
                value={publicConfigDraft.maintenanceMonthlyRef}
                onChange={(e) =>
                  setPublicConfigDraft((prev) => ({
                    ...prev,
                    maintenanceMonthlyRef: e.target.value,
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-[#10B981]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={savingPublicConfig}
              className={PRIMARY_BTN}
            >
              {savingPublicConfig ? 'Salvando...' : 'Salvar configurações públicas'}
            </button>
            {publicConfigSaved && (
              <span className="text-xs font-semibold text-emerald-700 dark:text-[#6FFBBE]">
                Configurações atualizadas no site!
              </span>
            )}
          </div>
          {publicConfigError && (
            <p className="text-xs font-medium text-red-700 dark:text-[#FFDAD7]">
              {publicConfigError}
            </p>
          )}
        </form>
      </section>
    </div>
  );
}

