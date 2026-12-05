import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  BellRing,
  Download,
  Gift,
  GitBranch,
  Inbox,
  Layers,
  LogOut,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  aggregateMetrics,
  buildVisitsCsv,
  createDefaultVisitColumnFilters,
  DEFAULT_CONTACT_PUBLIC_CONFIG,
  DEFAULT_TELEMETRY_EXCLUSIONS,
  filterVisitsByColumns,
  filterVisitsByPeriod,
  splitVisitsByExclusion,
  type AuthorizedAdminRecord,
  type ContactPublicConfig,
  type ContactRecord,
  type PeriodFilter,
  type TelemetryExclusionConfig,
  type VisitColumnFilters,
  type VisitRecord,
} from '../analytics/metrics';
import {
  fetchVisitorOriginMeta,
  getOrCreateBrowserId,
  isLocalTelemetryPaused,
  setLocalTelemetryPaused,
  type ClientOriginMeta,
} from '../analytics/telemetry';
import {
  fetchDashboardVisits,
  getCurrentIdToken,
  signOutAdmin,
  subscribeAllReferralLedger,
  subscribeAllReferralProfiles,
  subscribeAllReferrals,
  subscribeAuthorizedAdmins,
  subscribeContactMessages,
  subscribeContactPublicConfig,
  subscribeTelemetryExclusions,
} from '../firebase/client';
import { formatFirestoreActionError } from '../firebase/errors';
import type {
  ReferralLedgerEntry,
  ReferralProfileRecord,
  ReferralRecord,
} from '../referrals/referralEngine';
import { AdminProjectBuilder } from './AdminProjectBuilder';
import { AdminsTab } from './admin/AdminsTab';
import { AlertsTab } from './admin/AlertsTab';
import {
  downloadCsvFile,
  playNotificationChime,
  type AdminTab,
  type ServerAlertStatus,
} from './admin/adminUtils';
import { GithubSyncTab } from './admin/GithubSyncTab';
import { MessagesTab } from './admin/MessagesTab';
import { OverviewTab } from './admin/OverviewTab';
import { ReferralsTab } from './admin/ReferralsTab';

interface AdminDashboardProps {
  user: User;
  onClose: () => void;
}

export default function AdminDashboard({ user, onClose }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [period, setPeriod] = useState<PeriodFilter>('7d');

  const [visits, setVisits] = useState<VisitRecord[]>([]);
  const [loadingVisits, setLoadingVisits] = useState<boolean>(true);
  const [visitsError, setVisitsError] = useState<string | null>(null);

  const [exclusions, setExclusions] = useState<TelemetryExclusionConfig>(
    DEFAULT_TELEMETRY_EXCLUSIONS,
  );
  const [rulesPendingSync, setRulesPendingSync] = useState(false);
  const [hideExcludedVisits, setHideExcludedVisits] = useState(true);
  const [currentOrigin, setCurrentOrigin] = useState<ClientOriginMeta | null>(null);
  const currentBrowserId = useMemo(() => getOrCreateBrowserId(), []);
  const [localPaused, setLocalPaused] = useState<boolean>(() =>
    isLocalTelemetryPaused(),
  );
  const [columnFilters, setColumnFilters] = useState<VisitColumnFilters>(
    createDefaultVisitColumnFilters,
  );

  const [messages, setMessages] = useState<ContactRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(true);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);

  const [browserAlertEnabled, setBrowserAlertEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('admin_browser_alerts') === '1';
    } catch {
      return false;
    }
  });
  const [soundAlertEnabled, setSoundAlertEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('admin_sound_alerts') !== '0';
    } catch {
      return true;
    }
  });
  const [notificationPermission, setNotificationPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );
  const [liveIncomingBanner, setLiveIncomingBanner] = useState<{
    id: string;
    name: string;
    protocol: string;
  } | null>(null);

  const [serverAlerts, setServerAlerts] = useState<ServerAlertStatus | null>(null);
  const [loadingServerAlerts, setLoadingServerAlerts] = useState(false);
  const [serverAlertError, setServerAlertError] = useState<string | null>(null);

  const [publicConfig, setPublicConfig] = useState<
    Omit<ContactPublicConfig, 'updatedAtMs'>
  >({
    directContactEnabled: DEFAULT_CONTACT_PUBLIC_CONFIG.directContactEnabled,
    welcomeHeadline: DEFAULT_CONTACT_PUBLIC_CONFIG.welcomeHeadline,
    welcomeDescription: DEFAULT_CONTACT_PUBLIC_CONFIG.welcomeDescription,
    responseSla: DEFAULT_CONTACT_PUBLIC_CONFIG.responseSla,
    serviceHours: DEFAULT_CONTACT_PUBLIC_CONFIG.serviceHours,
    deliveryEstimate: DEFAULT_CONTACT_PUBLIC_CONFIG.deliveryEstimate,
    maintenanceSingleRef: DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceSingleRef,
    maintenanceMonthlyRef: DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceMonthlyRef,
    referralEnabled: DEFAULT_CONTACT_PUBLIC_CONFIG.referralEnabled,
    referralSiteBaseBrl: DEFAULT_CONTACT_PUBLIC_CONFIG.referralSiteBaseBrl,
    referralMonthlyBaseBrl: DEFAULT_CONTACT_PUBLIC_CONFIG.referralMonthlyBaseBrl,
    referralFreeMonthsCap: DEFAULT_CONTACT_PUBLIC_CONFIG.referralFreeMonthsCap,
    referralClientOverflowPct: DEFAULT_CONTACT_PUBLIC_CONFIG.referralClientOverflowPct,
    referralNonClientPct: DEFAULT_CONTACT_PUBLIC_CONFIG.referralNonClientPct,
    referralReferredBenefitText:
      DEFAULT_CONTACT_PUBLIC_CONFIG.referralReferredBenefitText,
  });

  const [admins, setAdmins] = useState<AuthorizedAdminRecord[]>([]);
  const [adminsLoadError, setAdminsLoadError] = useState<string | null>(null);
  const [quotaWarning, setQuotaWarning] = useState<string | null>(null);
  const [projectsCount, setProjectsCount] = useState<number | null>(null);

  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [referralProfiles, setReferralProfiles] = useState<ReferralProfileRecord[]>([]);
  const [referralLedger, setReferralLedger] = useState<ReferralLedgerEntry[]>([]);
  const [loadingReferrals, setLoadingReferrals] = useState<boolean>(true);
  const [referralsError, setReferralsError] = useState<string | null>(null);

  const seenMessageIdsRef = useRef<Set<string> | null>(null);

  const handleLoadError = useCallback(
    (err: unknown, target: 'visits' | 'messages') => {
      const friendly = formatFirestoreActionError(
        err,
        'Não foi possível carregar os dados no momento.',
      );
      if (friendly.toLowerCase().includes('limite diário')) {
        setQuotaWarning(friendly);
      }
      if (target === 'visits') setVisitsError(friendly);
      else setMessagesError(friendly);
    },
    [],
  );

  const loadVisits = useCallback(async () => {
    setLoadingVisits(true);
    setVisitsError(null);
    try {
      const rows = await fetchDashboardVisits(1500);
      setVisits(rows);
    } catch (error) {
      handleLoadError(error, 'visits');
    } finally {
      setLoadingVisits(false);
    }
  }, [handleLoadError]);

  const loadServerAlertStatus = useCallback(async () => {
    setLoadingServerAlerts(true);
    setServerAlertError(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) {
        setServerAlertError('Sessão não autenticada.');
        return;
      }
      const res = await fetch('/api/alerts/admin-status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setServerAlertError(
          'Não foi possível consultar o status dos alertas em segundo plano.',
        );
        return;
      }
      const data = (await res.json()) as ServerAlertStatus;
      setServerAlerts(data);
    } catch {
      setServerAlertError(
        'Serviço de alertas em segundo plano indisponível no momento.',
      );
    } finally {
      setLoadingServerAlerts(false);
    }
  }, []);

  useEffect(() => {
    void loadVisits();
    void loadServerAlertStatus();
    void fetchVisitorOriginMeta()
      .then((ctx) => setCurrentOrigin(ctx))
      .catch(() => {});
  }, [loadVisits, loadServerAlertStatus]);

  useEffect(() => {
    setLoadingMessages(true);
    const unsubMessages = subscribeContactMessages(
      (rows) => {
        if (seenMessageIdsRef.current === null) {
          seenMessageIdsRef.current = new Set(rows.map((r) => r.id));
        } else {
          const newlyArrived = rows.filter(
            (r) => !seenMessageIdsRef.current!.has(r.id) && r.status === 'novo',
          );
          for (const item of rows) {
            seenMessageIdsRef.current.add(item.id);
          }
          if (newlyArrived.length > 0) {
            const latest = newlyArrived[0];
            setLiveIncomingBanner({
              id: latest.id,
              name: latest.name,
              protocol: latest.protocol,
            });
            if (soundAlertEnabled) {
              playNotificationChime();
            }
            if (
              browserAlertEnabled &&
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted'
            ) {
              try {
                new Notification(`Novo contato (${latest.protocol})`, {
                  body: `${latest.name} enviou uma mensagem pelo site.`,
                });
              } catch {
                // Ignore browser notification errors
              }
            }
          }
        }

        setMessages(rows);
        setLoadingMessages(false);
        setMessagesError(null);
      },
      (err) => {
        setLoadingMessages(false);
        handleLoadError(err, 'messages');
      },
    );

    const unsubAdmins = subscribeAuthorizedAdmins(
      (rows) => {
        setAdmins(rows);
      },
      (err) => {
        setAdminsLoadError(err.message);
      },
    );

    const unsubPublicConfig = subscribeContactPublicConfig((cfg) => {
      setPublicConfig({
        directContactEnabled: cfg.directContactEnabled,
        welcomeHeadline: cfg.welcomeHeadline,
        welcomeDescription: cfg.welcomeDescription,
        responseSla: cfg.responseSla,
        serviceHours: cfg.serviceHours,
        deliveryEstimate: cfg.deliveryEstimate,
        maintenanceSingleRef: cfg.maintenanceSingleRef,
        maintenanceMonthlyRef: cfg.maintenanceMonthlyRef,
        referralEnabled: cfg.referralEnabled,
        referralSiteBaseBrl: cfg.referralSiteBaseBrl,
        referralMonthlyBaseBrl: cfg.referralMonthlyBaseBrl,
        referralFreeMonthsCap: cfg.referralFreeMonthsCap,
        referralClientOverflowPct: cfg.referralClientOverflowPct,
        referralNonClientPct: cfg.referralNonClientPct,
        referralReferredBenefitText: cfg.referralReferredBenefitText,
      });
    });

    const unsubExclusions = subscribeTelemetryExclusions((cfg, meta) => {
      setExclusions(cfg);
      if (meta && typeof meta.rulesPending === 'boolean') {
        setRulesPendingSync(meta.rulesPending);
      }
    });

    setLoadingReferrals(true);
    const unsubReferrals = subscribeAllReferrals(
      (rows) => {
        setReferrals(rows);
        setLoadingReferrals(false);
        setReferralsError(null);
      },
      (err) => {
        setLoadingReferrals(false);
        setReferralsError(err.message);
      },
    );
    const unsubRefProfiles = subscribeAllReferralProfiles(
      (rows) => setReferralProfiles(rows),
      (err) => setReferralsError((prev) => prev || err.message),
    );
    const unsubRefLedger = subscribeAllReferralLedger(
      (rows) => setReferralLedger(rows),
      (err) => setReferralsError((prev) => prev || err.message),
    );

    return () => {
      unsubMessages();
      unsubAdmins();
      unsubPublicConfig();
      unsubExclusions();
      unsubReferrals();
      unsubRefProfiles();
      unsubRefLedger();
    };
  }, [browserAlertEnabled, handleLoadError, soundAlertEnabled]);

  const pendingReferralsCount = useMemo(
    () => referrals.filter((r) => r.status === 'briefing_enviado').length,
    [referrals],
  );

  const { externalVisits, excludedVisits } = useMemo(
    () => splitVisitsByExclusion(visits, exclusions),
    [visits, exclusions],
  );

  const activeVisits = useMemo(
    () => (hideExcludedVisits ? externalVisits : visits),
    [hideExcludedVisits, externalVisits, visits],
  );

  const metrics = useMemo(
    () => aggregateMetrics(activeVisits, messages, period),
    [activeVisits, messages, period],
  );

  const hasCustomDateRange = Boolean(
    columnFilters.date.startDate.trim() || columnFilters.date.endDate.trim(),
  );

  const tableBaseVisits = useMemo(
    () => (hasCustomDateRange ? activeVisits : filterVisitsByPeriod(activeVisits, period)),
    [activeVisits, period, hasCustomDateRange],
  );

  const filteredRecentVisits = useMemo(
    () => filterVisitsByColumns(tableBaseVisits, columnFilters),
    [tableBaseVisits, columnFilters],
  );

  const handleExportVisitsCsv = () => {
    const csv = buildVisitsCsv(filteredRecentVisits);
    downloadCsvFile(
      `relatorio-acessos-${period}-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
    );
  };

  const handleToggleLocalPaused = (): string => {
    const next = !localPaused;
    setLocalTelemetryPaused(next);
    setLocalPaused(next);
    return next
      ? 'Novos acessos deste navegador não serão mais enviados ao banco.'
      : 'Contagem de novos acessos reativada neste navegador.';
  };

  const handleVisitsRemoved = useCallback((deletedIds: Set<string>) => {
    setVisits((prev) => prev.filter((v) => !deletedIds.has(v.id)));
  }, []);

  const handleToggleBrowserAlerts = async () => {
    if (browserAlertEnabled) {
      setBrowserAlertEnabled(false);
      try {
        localStorage.setItem('admin_browser_alerts', '0');
      } catch {
        // Ignore storage failure
      }
      return;
    }

    if (typeof Notification === 'undefined') {
      setNotificationPermission('unsupported');
      return;
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
    }
    setNotificationPermission(perm);
    if (perm === 'granted') {
      setBrowserAlertEnabled(true);
      try {
        localStorage.setItem('admin_browser_alerts', '1');
      } catch {
        // Ignore storage failure
      }
    }
  };

  const handleToggleSoundAlerts = () => {
    const next = !soundAlertEnabled;
    setSoundAlertEnabled(next);
    if (next) playNotificationChime();
    try {
      localStorage.setItem('admin_sound_alerts', next ? '1' : '0');
    } catch {
      // Ignore storage failure
    }
  };

  const periodLabels: { key: PeriodFilter; label: string }[] = [
    { key: 'today', label: 'Hoje' },
    { key: '7d', label: '7 dias' },
    { key: '30d', label: '30 dias' },
    { key: 'all', label: 'Tudo' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-[#F1F5F9]">
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#131C31]/95 backdrop-blur-sm">
        <div className="max-w-[1280px] mx-auto px-3 sm:px-6">
          <div className="py-2.5 sm:py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 sm:gap-3">
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-[#1A2540] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Voltar ao site</span>
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg leading-tight font-bold tracking-tight truncate">
                  Painel Administrativo
                </h1>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                  {user.email}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
              <div
                className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800"
                role="group"
                aria-label="Filtrar período"
              >
                {periodLabels.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setPeriod(item.key)}
                    aria-pressed={period === item.key}
                    className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      period === item.key
                        ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-[#10B981] border border-slate-200 dark:border-slate-800 shadow-xs'
                        : 'border border-transparent text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleExportVisitsCsv}
                disabled={loadingVisits || visits.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 disabled:opacity-45 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Exportar Acessos CSV</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void loadVisits();
                  void loadServerAlertStatus();
                }}
                aria-label="Atualizar dados"
                title="Atualizar dados"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-100 dark:bg-[#1A2540] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingVisits ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={() => void signOutAdmin()}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-[#1A2540] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sair</span>
              </button>
            </div>
          </div>

          <nav
            className="flex flex-wrap sm:flex-nowrap items-center gap-x-4 sm:gap-x-6 gap-y-0.5 border-t border-slate-200/80 dark:border-slate-800 sm:overflow-x-auto"
            aria-label="Seções do painel administrativo"
          >
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`inline-flex items-center gap-1.5 py-2 sm:py-2.5 text-xs sm:text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'overview'
                  ? 'border-emerald-700 text-emerald-700 dark:border-[#10B981] dark:text-[#10B981]'
                  : 'border-transparent text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Visão Geral</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('projects')}
              className={`inline-flex items-center gap-1.5 py-2 sm:py-2.5 text-xs sm:text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'projects'
                  ? 'border-emerald-700 text-emerald-700 dark:border-[#10B981] dark:text-[#10B981]'
                  : 'border-transparent text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Projetos &amp; Simulação</span>
              {projectsCount !== null && projectsCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]">
                  {projectsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('referrals')}
              className={`inline-flex items-center gap-1.5 py-2 sm:py-2.5 text-xs sm:text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'referrals'
                  ? 'border-emerald-700 text-emerald-700 dark:border-[#10B981] dark:text-[#10B981]'
                  : 'border-transparent text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Gift className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Indicações</span>
              {pendingReferralsCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#FFDDB8]">
                  {pendingReferralsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('messages')}
              className={`inline-flex items-center gap-1.5 py-2 sm:py-2.5 text-xs sm:text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'messages'
                  ? 'border-emerald-700 text-emerald-700 dark:border-[#10B981] dark:text-[#10B981]'
                  : 'border-transparent text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Inbox className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Atendimentos
                {metrics.unreadMessagesCount > 0
                  ? ` (${metrics.unreadMessagesCount} pendente${metrics.unreadMessagesCount > 1 ? 's' : ''})`
                  : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className={`inline-flex items-center gap-1.5 py-2 sm:py-2.5 text-xs sm:text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'alerts'
                  ? 'border-emerald-700 text-emerald-700 dark:border-[#10B981] dark:text-[#10B981]'
                  : 'border-transparent text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Alertas e Atendimento</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('admins')}
              className={`inline-flex items-center gap-1.5 py-2 sm:py-2.5 text-xs sm:text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'admins'
                  ? 'border-emerald-700 text-emerald-700 dark:border-[#10B981] dark:text-[#10B981]'
                  : 'border-transparent text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>E-mails Autorizados</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('github')}
              className={`inline-flex items-center gap-1.5 py-2 sm:py-2.5 text-xs sm:text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'github'
                  ? 'border-emerald-700 text-emerald-700 dark:border-[#10B981] dark:text-[#10B981]'
                  : 'border-transparent text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
              <span>GitHub &amp; Sync</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-[1280px] mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-5">
        {liveIncomingBanner && (
          <div className="rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/40 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BellRing
                className="w-5 h-5 text-emerald-700 dark:text-[#10B981] shrink-0"
                aria-hidden="true"
              />
              <div className="text-sm">
                <p className="font-bold">
                  Novo contato recebido ({liveIncomingBanner.protocol})
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {liveIncomingBanner.name} acabou de enviar uma mensagem direta pelo site.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('messages');
                  setSelectedMsgId(liveIncomingBanner.id);
                  setLiveIncomingBanner(null);
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] cursor-pointer"
              >
                Abrir conversa
              </button>
              <button
                type="button"
                onClick={() => setLiveIncomingBanner(null)}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Dispensar
              </button>
            </div>
          </div>
        )}

        {quotaWarning && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-200">
            {quotaWarning}
          </div>
        )}

        {activeTab === 'overview' && (
          <OverviewTab
            period={period}
            loadingVisits={loadingVisits}
            visitsError={visitsError}
            loadingMessages={loadingMessages}
            messagesTotalCount={messages.length}
            metrics={metrics}
            exclusions={exclusions}
            onUpdateExclusions={setExclusions}
            rulesPendingSync={rulesPendingSync}
            onRulesPendingSyncChange={setRulesPendingSync}
            hideExcludedVisits={hideExcludedVisits}
            onToggleHideExcludedVisits={() =>
              setHideExcludedVisits((prev) => !prev)
            }
            currentOrigin={currentOrigin}
            currentBrowserId={currentBrowserId}
            localPaused={localPaused}
            onToggleLocalPaused={handleToggleLocalPaused}
            excludedVisits={excludedVisits}
            onVisitsRemoved={handleVisitsRemoved}
            tableBaseVisits={tableBaseVisits}
            filteredRecentVisits={filteredRecentVisits}
            hasCustomDateRange={hasCustomDateRange}
            columnFilters={columnFilters}
            onChangeColumnFilters={setColumnFilters}
          />
        )}

        {activeTab === 'projects' && (
          <AdminProjectBuilder
            user={user}
            onProjectsCountChange={setProjectsCount}
          />
        )}

        {activeTab === 'referrals' && (
          <ReferralsTab
            referrals={referrals}
            profiles={referralProfiles}
            ledger={referralLedger}
            loading={loadingReferrals}
            loadError={referralsError}
            publicConfig={publicConfig}
          />
        )}

        {activeTab === 'messages' && (
          <MessagesTab
            messages={messages}
            loadingMessages={loadingMessages}
            messagesError={messagesError}
            selectedMsgId={selectedMsgId}
            onSelectMsgId={setSelectedMsgId}
          />
        )}

        {activeTab === 'alerts' && (
          <AlertsTab
            browserAlertEnabled={browserAlertEnabled}
            soundAlertEnabled={soundAlertEnabled}
            notificationPermission={notificationPermission}
            onToggleBrowserAlerts={handleToggleBrowserAlerts}
            onToggleSoundAlerts={handleToggleSoundAlerts}
            serverAlerts={serverAlerts}
            loadingServerAlerts={loadingServerAlerts}
            serverAlertError={serverAlertError}
            onRefreshServerAlerts={loadServerAlertStatus}
            publicConfig={publicConfig}
          />
        )}

        {activeTab === 'admins' && (
          <AdminsTab admins={admins} initialError={adminsLoadError} />
        )}

        {activeTab === 'github' && <GithubSyncTab />}
      </main>
    </div>
  );
}
