import React, { useEffect, useState } from 'react';
import { Bell, SlidersHorizontal, Volume2 } from 'lucide-react';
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
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="space-y-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold">Alertas no painel e navegador</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Receba aviso imediato quando um visitante enviar nova mensagem enquanto o painel estiver aberto.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <Bell
                  className="w-4 h-4 text-slate-700 dark:text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold">Notificações do navegador</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {notificationPermission === 'granted'
                      ? browserAlertEnabled
                        ? 'Ativas para este navegador'
                        : 'Permissão concedida (pausadas)'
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
                onClick={() => void onToggleBrowserAlerts()}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer shrink-0 ${
                  browserAlertEnabled
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {browserAlertEnabled ? 'Ativo' : 'Ativar'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <Volume2
                  className="w-4 h-4 text-slate-700 dark:text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold">Alerta sonoro discreto</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Toca um sinal suave no painel ao chegar um novo contato
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleSoundAlerts}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer shrink-0 ${
                  soundAlertEnabled
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {soundAlertEnabled ? 'Ativo' : 'Silenciado'}
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold">
                Alertas silenciosos em segundo plano
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Teste individualmente as chaves configuradas em Secrets (Discord, Telegram e Resend) ou dispare em todos os canais ativos.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={testingServerAlert !== null}
                onClick={() => void handleTestBackgroundAlert('webhook')}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {testingServerAlert === 'webhook' ? 'Testando...' : 'Testar Discord'}
              </button>
              <button
                type="button"
                disabled={testingServerAlert !== null}
                onClick={() => void handleTestBackgroundAlert('telegram')}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {testingServerAlert === 'telegram' ? 'Testando...' : 'Testar Telegram'}
              </button>
              <button
                type="button"
                disabled={testingServerAlert !== null}
                onClick={() => void handleTestBackgroundAlert('resendEmail')}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {testingServerAlert === 'resendEmail' ? 'Testando...' : 'Testar Resend'}
              </button>
              <button
                type="button"
                disabled={testingServerAlert !== null}
                onClick={() => void handleTestBackgroundAlert()}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 whitespace-nowrap cursor-pointer shrink-0"
              >
                {testingServerAlert === 'all' ? 'Testando...' : 'Testar todos'}
              </button>
            </div>
          </div>

          {serverAlertError && (
            <p className="text-xs text-red-600 dark:text-red-400">{serverAlertError}</p>
          )}

          {loadingServerAlerts ? (
            <p className="text-xs text-slate-500">Verificando canais no servidor...</p>
          ) : serverAlerts ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1.5">
                <p>
                  <span className="text-slate-500 dark:text-slate-400">
                    Destino pré-definido:{' '}
                  </span>
                  <strong className="font-semibold tabular-nums">
                    {serverAlerts.targetMasked}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500 dark:text-slate-400">
                    Canais externos reconhecidos:{' '}
                  </span>
                  <strong className="font-semibold">
                    {activeServerChannelNames.length > 0
                      ? activeServerChannelNames.join(', ')
                      : 'Nenhum canal externo ativo no momento'}
                  </strong>
                </p>
              </div>

              {serverAlerts.diagnostics && serverAlerts.diagnostics.length > 0 && (
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-lg border border-slate-200/80 dark:border-slate-800">
                  {serverAlerts.diagnostics.map((item) => {
                    const badgeClass =
                      item.state === 'active'
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : item.state === 'disabled'
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-amber-700 dark:text-amber-400 font-semibold';
                    const stateLabel =
                      item.state === 'active'
                        ? 'Ativo'
                        : item.state === 'disabled'
                          ? 'Desativado'
                          : item.state === 'incomplete'
                            ? 'Incompleto'
                            : 'Formato inválido';

                    return (
                      <div
                        key={item.key}
                        className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 dark:text-slate-200">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.hint}
                          </p>
                        </div>
                        <span className={badgeClass}>{stateLabel}</span>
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
                        ? 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/50'
                        : 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50'
                    }`}
                  >
                    {testAlertFeedback}
                  </p>

                  {testAlertDetails.length > 0 && (
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-lg border border-slate-200/80 dark:border-slate-800">
                      {testAlertDetails.map((d, idx) => (
                        <div
                          key={`${d.channel}-${idx}`}
                          className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="font-semibold">{d.label}</span>
                          <span
                            className={
                              d.ok
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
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
                <div className="space-y-1.5 pt-1">
                  <p className="font-semibold text-slate-600 dark:text-slate-300">
                    Últimos registros de alerta do servidor
                  </p>
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-lg border border-slate-200/80 dark:border-slate-800">
                    {serverAlerts.recentDispatches.slice(0, 5).map((item, idx) => {
                      const isReferralOrigin =
                        item.protocol.startsWith('IND-') ||
                        (item.originLabel || '').toLowerCase().includes('indica');
                      const isProjectOrigin =
                        item.protocol.startsWith('PRJ-') ||
                        (item.originLabel || '').toLowerCase().includes('projeto');
                      const originBadgeText = isReferralOrigin
                        ? 'Indicação'
                        : isProjectOrigin
                          ? 'Projeto'
                          : 'Atendimento';
                      return (
                        <div
                          key={`${item.protocol}-${idx}`}
                          className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="font-medium tabular-nums">
                              {item.protocol} ·{' '}
                              {item.event === 'followup' ? 'Atualização' : 'Novo evento'}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                isReferralOrigin
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]'
                                  : isProjectOrigin
                                    ? 'bg-sky-100 text-sky-800 dark:bg-[#00354A] dark:text-[#C4E7FF]'
                                    : 'bg-slate-200 text-slate-700 dark:bg-[#1E293B] dark:text-[#94A3B8]'
                              }`}
                            >
                              {originBadgeText}
                            </span>
                          </div>
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {item.succeeded.length > 0
                              ? `Enviado (${item.succeeded.join(', ')})`
                              : item.attempted.length > 0
                                ? `Falha (${item.attempted.join(', ')})`
                                : 'Painel'}
                            {' · '}
                            {formatIsoTime(item.atIso)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6 space-y-4 h-fit">
        <div className="flex items-center gap-2">
          <SlidersHorizontal
            className="w-4 h-4 text-slate-700 dark:text-emerald-400"
            aria-hidden="true"
          />
          <div>
            <h2 className="text-base font-bold">
              Textos e horário do atendimento no site
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Atualiza instantaneamente a janela de contato direto exibida aos visitantes.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSavePublicConfig(e)} className="space-y-3.5">
          <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={publicConfigDraft.directContactEnabled}
              onChange={(e) =>
                setPublicConfigDraft((prev) => ({
                  ...prev,
                  directContactEnabled: e.target.checked,
                }))
              }
              className="rounded border-slate-300"
            />
            <span>Receber novos contatos diretos pela aplicação</span>
          </label>

          <div>
            <label htmlFor="cfg-headline" className="block text-xs font-semibold mb-1">
              Título da janela de contato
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
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
            />
          </div>

          <div>
            <label htmlFor="cfg-desc" className="block text-xs font-semibold mb-1">
              Mensagem de boas-vindas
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
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cfg-sla" className="block text-xs font-semibold mb-1">
                Prazo informado de retorno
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
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
              />
            </div>
            <div>
              <label htmlFor="cfg-hours" className="block text-xs font-semibold mb-1">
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
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
            <div>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Parâmetros comerciais públicos (seção &ldquo;Quero meu site&rdquo;)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Exibidos dinamicamente na página principal conforme a demanda atual.
              </p>
            </div>

            <div>
              <label htmlFor="cfg-delivery" className="block text-xs font-semibold mb-1">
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
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-maint-single"
                className="block text-xs font-semibold mb-1"
              >
                Manutenção avulsa (referência)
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
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
              />
            </div>

            <div>
              <label
                htmlFor="cfg-maint-monthly"
                className="block text-xs font-semibold mb-1"
              >
                Plano mensal de manutenção (referência)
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
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={savingPublicConfig}
              className="px-4 py-2.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {savingPublicConfig ? 'Salvando...' : 'Salvar configurações'}
            </button>
            {publicConfigSaved && (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Configurações atualizadas no site!
              </span>
            )}
          </div>
          {publicConfigError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">
              {publicConfigError}
            </p>
          )}
        </form>
      </section>
    </div>
  );
}
