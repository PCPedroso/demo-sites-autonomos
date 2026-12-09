import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Gift,
  GitBranch,
  Inbox,
  Layers,
  LogOut,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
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
  subscribeVoiceRuntimeConfig,
} from '../firebase/client';
import {
  DEFAULT_VOICE_RUNTIME_CONFIG,
  type VoiceRuntimeConfig,
} from '../voice/voiceRuntimeConfig';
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
import {
  AdminManualsTab,
  type AdminManualId,
} from './admin/AdminManualsTab';
import { GithubSyncTab } from './admin/GithubSyncTab';
import { MessagesTab } from './admin/MessagesTab';
import { OverviewTab } from './admin/OverviewTab';
import { PixPaymentsTab } from './admin/PixPaymentsTab';
import { ReferralsTab } from './admin/ReferralsTab';
import { VoiceTrainingTab } from './admin/VoiceTrainingTab';

interface AdminDashboardProps {
  user: User;
  onClose: () => void;
}

export default function AdminDashboard({ user, onClose }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [initialManualDoc, setInitialManualDoc] = useState<AdminManualId>('pix-bancos');
  const [copiedDevLink, setCopiedDevLink] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState<boolean>(() => {
    try {
      return localStorage.getItem('admin_sidebar_pinned') === '1';
    } catch {
      return false;
    }
  });
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [period, setPeriod] = useState<PeriodFilter>('7d');

  const isSidebarExpanded = sidebarPinned || sidebarHovered;

  const handleToggleSidebarPin = () => {
    const next = !sidebarPinned;
    setSidebarPinned(next);
    try {
      localStorage.setItem('admin_sidebar_pinned', next ? '1' : '0');
    } catch {
      // Ignore storage failure
    }
  };

  const currentAppUrl =
    typeof window !== 'undefined' ? window.location.origin : '';
  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname : '';
  const isDevHost =
    currentHost.startsWith('ais-dev-') ||
    currentHost === 'localhost' ||
    currentHost === '127.0.0.1';
  const isPreviewHost = currentHost.startsWith('ais-pre-');
  const devLinkLabel = isDevHost
    ? 'Abrir App (Link Dev)'
    : isPreviewHost
      ? 'Abrir App (Preview)'
      : 'Abrir App';

  const handleCopyDevLink = async () => {
    if (!currentAppUrl) return;
    try {
      await navigator.clipboard.writeText(currentAppUrl);
      setCopiedDevLink(true);
      window.setTimeout(() => setCopiedDevLink(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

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
  const [voiceRuntimeConfig, setVoiceRuntimeConfig] = useState<VoiceRuntimeConfig>(
    DEFAULT_VOICE_RUNTIME_CONFIG,
  );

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
    const unsubVoiceConfig = subscribeVoiceRuntimeConfig((cfg) => {
      setVoiceRuntimeConfig(cfg);
    });

    return () => {
      unsubMessages();
      unsubAdmins();
      unsubPublicConfig();
      unsubExclusions();
      unsubReferrals();
      unsubRefProfiles();
      unsubRefLedger();
      unsubVoiceConfig();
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

  const navItems: Array<{
    key: AdminTab;
    id?: string;
    label: string;
    icon: React.ReactNode;
    badge?: number | null;
    badgeTone?: 'emerald' | 'amber';
  }> = [
    {
      key: 'overview',
      label: 'Visão Geral',
      icon: <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      key: 'projects',
      label: 'Projetos & Simulação',
      icon: <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />,
      badge: projectsCount,
      badgeTone: 'emerald',
    },
    {
      key: 'referrals',
      label: 'Indicações',
      icon: <Gift className="w-4 h-4 shrink-0" aria-hidden="true" />,
      badge: pendingReferralsCount,
      badgeTone: 'amber',
    },
    {
      key: 'pix',
      id: 'admin-tab-pix',
      label: 'Pagamentos Pix',
      icon: <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      key: 'messages',
      label:
        metrics.unreadMessagesCount > 0
          ? `Atendimentos (${metrics.unreadMessagesCount})`
          : 'Atendimentos',
      icon: <Inbox className="w-4 h-4 shrink-0" aria-hidden="true" />,
      badge: metrics.unreadMessagesCount,
      badgeTone: 'amber',
    },
    {
      key: 'alerts',
      label: 'Alertas e Atendimento',
      icon: <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      key: 'voice',
      id: 'admin-tab-voice',
      label: 'Voz & Treinamento',
      icon: <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      key: 'admins',
      label: 'E-mails Autorizados',
      icon: <Users className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      key: 'github',
      label: 'GitHub & Sync',
      icon: <GitBranch className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      key: 'manuals',
      id: 'admin-tab-manuals',
      label: 'Manuais',
      icon: <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
  ];

  const getBadgeToneClass = (tone: 'emerald' | 'amber' = 'emerald') =>
    tone === 'amber'
      ? 'bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#FFDDB8]'
      : 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-[#F1F5F9]">
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#131C31]/95 backdrop-blur-sm">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6">
          <div className="py-2.5 sm:py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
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
              {currentAppUrl && (
                <div className="inline-flex items-center rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/80 dark:bg-sky-950/30 overflow-hidden">
                  <a
                    id="admin-dev-link-open"
                    href={`${currentAppUrl}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Abrir fora do editor: ${currentAppUrl}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300 hover:bg-sky-100/80 dark:hover:bg-sky-900/40 transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{devLinkLabel}</span>
                  </a>
                  <button
                    type="button"
                    id="admin-dev-link-copy"
                    onClick={() => void handleCopyDevLink()}
                    title={`Copiar URL deste ambiente (${currentAppUrl})`}
                    aria-label="Copiar link do ambiente"
                    className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold border-l border-sky-200 dark:border-sky-800/70 text-sky-700 dark:text-sky-300 hover:bg-sky-100/80 dark:hover:bg-sky-900/40 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {copiedDevLink ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span className="hidden sm:inline">Copiar URL</span>
                      </>
                    )}
                  </button>
                </div>
              )}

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
        </div>
      </header>

      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col md:flex-row items-start gap-4 sm:gap-5">
        {/* Menu compacto em dispositivos móveis */}
        <nav
          id="admin-mobile-nav"
          className="md:hidden w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-2 flex flex-wrap gap-1.5"
          aria-label="Seções do painel administrativo"
        >
          {navItems.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#003824]/80 dark:text-[#6FFBBE] dark:border-emerald-800/70'
                    : 'border-transparent text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1A2540]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge !== null && item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums ${getBadgeToneClass(
                      item.badgeTone,
                    )}`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Menu lateral esquerdo (somente ícones recolhido, revela textos reais ao posicionar o mouse) */}
        <aside
          id="admin-sidebar"
          onMouseEnter={() => setSidebarHovered(true)}
          onMouseLeave={() => setSidebarHovered(false)}
          onFocus={() => setSidebarHovered(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setSidebarHovered(false);
            }
          }}
          className={`hidden md:block shrink-0 sticky top-20 z-20 transition-[width] duration-200 ${
            sidebarPinned ? 'w-60' : 'relative w-[60px] min-h-[436px]'
          }`}
        >
          <nav
            id="admin-main-nav"
            aria-label="Seções do painel administrativo"
            className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-2 space-y-1 transition-all duration-200 ${
              sidebarPinned
                ? 'w-full shadow-xs'
                : sidebarHovered
                  ? 'absolute top-0 left-0 w-60 shadow-2xl ring-1 ring-slate-200 dark:ring-slate-700'
                  : 'w-[60px] shadow-xs'
            }`}
          >
            {navItems.map((item) => {
              const active = activeTab === item.key;
              const hasBadge =
                item.badge !== null && item.badge !== undefined && item.badge > 0;
              return (
                <button
                  key={item.key}
                  type="button"
                  id={item.id}
                  onClick={() => setActiveTab(item.key)}
                  aria-label={item.label}
                  className={`relative w-full flex items-center rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    isSidebarExpanded
                      ? 'justify-between gap-2.5 px-3 py-2.5'
                      : 'justify-center px-0 py-2.5'
                  } ${
                    active
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#003824]/80 dark:text-[#6FFBBE] dark:border-emerald-800/70'
                      : 'border-transparent text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1A2540]'
                  }`}
                >
                  <span
                    className={`flex items-center min-w-0 ${
                      isSidebarExpanded ? 'gap-2.5' : 'justify-center'
                    }`}
                  >
                    {item.icon}
                    {isSidebarExpanded && (
                      <span className="truncate whitespace-nowrap">{item.label}</span>
                    )}
                  </span>

                  {hasBadge && isSidebarExpanded && (
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums shrink-0 ${getBadgeToneClass(
                        item.badgeTone,
                      )}`}
                    >
                      {item.badge}
                    </span>
                  )}

                  {hasBadge && !isSidebarExpanded && (
                    <span
                      className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                        item.badgeTone === 'amber'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}

            <div className="pt-2 mt-2 border-t border-slate-200/80 dark:border-slate-800">
              <button
                type="button"
                id="admin-sidebar-pin-btn"
                onClick={handleToggleSidebarPin}
                aria-label={sidebarPinned ? 'Recolher menu lateral' : 'Fixar menu aberto'}
                className={`w-full flex items-center rounded-xl text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1A2540] transition-colors cursor-pointer ${
                  isSidebarExpanded ? 'gap-2.5 px-3 py-2' : 'justify-center py-2'
                }`}
              >
                {sidebarPinned ? (
                  <PanelLeftClose className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <PanelLeftOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                {isSidebarExpanded && (
                  <span className="whitespace-nowrap">
                    {sidebarPinned ? 'Recolher menu' : 'Fixar menu aberto'}
                  </span>
                )}
              </button>
            </div>
          </nav>
        </aside>

        <main className="flex-1 min-w-0 w-full space-y-4 sm:space-y-5">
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
            onChangePeriod={setPeriod}
            totalVisitsCount={visits.length}
            onExportVisitsCsv={handleExportVisitsCsv}
            onRefreshVisits={() => {
              void loadVisits();
            }}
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

        {activeTab === 'pix' && (
          <PixPaymentsTab
            onOpenManuals={(docId) => {
              if (docId) setInitialManualDoc(docId);
              setActiveTab('manuals');
            }}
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

        {activeTab === 'voice' && (
          <VoiceTrainingTab
            runtimeConfig={voiceRuntimeConfig}
            onConfigSaved={setVoiceRuntimeConfig}
          />
        )}

        {activeTab === 'admins' && (
          <AdminsTab admins={admins} initialError={adminsLoadError} />
        )}

        {activeTab === 'github' && <GithubSyncTab />}

        {activeTab === 'manuals' && (
          <AdminManualsTab key={initialManualDoc} initialDocId={initialManualDoc} />
        )}
        </main>
      </div>
    </div>
  );
}
