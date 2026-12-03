import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Archive,
  ArrowLeft,
  BarChart3,
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  Download,
  Inbox,
  Layers,
  LogOut,
  Mail,
  MessageSquare,
  Monitor,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  Volume2,
} from 'lucide-react';
import {
  aggregateMetrics,
  BEST_TIME_LABELS,
  buildMessagesCsv,
  buildVisitsCsv,
  CONTACT_CHANNEL_LABELS,
  CONTACT_STATUS_LABELS,
  DEFAULT_CONTACT_PUBLIC_CONFIG,
  filterVisitsByPeriod,
  formatSourceLabel,
  PACKAGE_LABELS,
  PROFESSION_LABELS,
  type AuthorizedAdminRecord,
  type ContactPublicConfig,
  type ContactRecord,
  type ContactStatus,
  type DirectThreadRecord,
  type PeriodFilter,
  type VisitRecord,
} from '../analytics/metrics';
import {
  addAuthorizedAdmin,
  deleteContactMessage,
  fetchDashboardVisits,
  getCurrentIdToken,
  removeAuthorizedAdmin,
  replyToContactThreadFromAdmin,
  saveContactPublicConfig,
  signOutAdmin,
  subscribeAuthorizedAdmins,
  subscribeContactMessages,
  subscribeContactPublicConfig,
  subscribeDirectThread,
  toggleAuthorizedAdminActive,
  updateContactMessage,
} from '../firebase/client';
import { AdminProjectBuilder } from './AdminProjectBuilder';

interface AdminDashboardProps {
  user: User;
  onClose: () => void;
}

type AdminTab = 'overview' | 'projects' | 'messages' | 'alerts' | 'admins';
type MessageFilter = 'all' | ContactStatus;

type AlertChannelKey =
  | 'webhook'
  | 'whatsappCallMeBot'
  | 'whatsappCloud'
  | 'telegram'
  | 'resendEmail';

interface ChannelDispatchDetail {
  channel: AlertChannelKey;
  label: string;
  ok: boolean;
  httpStatus: number | null;
  detail: string;
}

interface ChannelDiagnosisItem {
  key: AlertChannelKey;
  label: string;
  state: 'active' | 'disabled' | 'incomplete' | 'invalid_format';
  hint: string;
}

interface ServerAlertStatus {
  targetMasked: string;
  channels: {
    webhook: boolean;
    whatsappCallMeBot: boolean;
    whatsappCloud: boolean;
    telegram: boolean;
    resendEmail: boolean;
  };
  webhookProvider?: 'Discord' | 'Slack' | 'Webhook' | null;
  diagnostics?: ChannelDiagnosisItem[];
  anyExternalChannel: boolean;
  recentDispatches: Array<{
    protocol: string;
    event: string;
    atIso: string;
    attempted: string[];
    succeeded: string[];
    details?: ChannelDispatchDetail[];
    mode: 'external' | 'panel_only';
  }>;
}

function formatDateTime(ms: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatIsoTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function playNotificationChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.26);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore audio context restrictions
  }
}

function formatAdminFirestoreError(err: unknown, fallback: string): string {
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  let innerError = rawMessage;
  let contextTag = '';
  try {
    const parsed = JSON.parse(rawMessage) as {
      error?: unknown;
      operationType?: unknown;
      path?: unknown;
    };
    if (typeof parsed?.error === 'string' && parsed.error.trim()) {
      innerError = parsed.error;
    }
    const op = typeof parsed?.operationType === 'string' ? parsed.operationType : '';
    const docPath = typeof parsed?.path === 'string' ? parsed.path : '';
    if (op || docPath) {
      contextTag = ` [${[op, docPath].filter(Boolean).join(' · ')}]`;
    }
  } catch {
    // Keep rawMessage when error is not structured FirestoreErrorInfo JSON
  }

  const lower = innerError.toLowerCase();
  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return `${fallback} Limite diário gratuito do Firestore atingido${contextTag}.`;
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return `${fallback} Permissão negada no Firestore${contextTag}. Verifique se sua conta é Admin autorizada e se firestore.rules está atualizado.`;
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return `${fallback} Sem conexão com o Firestore no momento${contextTag}.`;
  }
  return innerError && innerError !== fallback ? `${fallback}${contextTag} (${innerError})` : `${fallback}${contextTag}`;
}

function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function AdminDashboard({ user, onClose }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [period, setPeriod] = useState<PeriodFilter>('7d');

  const [visits, setVisits] = useState<VisitRecord[]>([]);
  const [loadingVisits, setLoadingVisits] = useState<boolean>(true);
  const [visitsError, setVisitsError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ContactRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(true);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [msgSearch, setMsgSearch] = useState('');
  const [msgFilter, setMsgFilter] = useState<MessageFilter>('all');

  // Expanded conversation + note state in Messages tab
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [activeThread, setActiveThread] = useState<DirectThreadRecord | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [msgActionError, setMsgActionError] = useState<string | null>(null);

  // Browser & Server Alert Settings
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
  const [testingServerAlert, setTestingServerAlert] = useState<AlertChannelKey | 'all' | null>(null);
  const [testAlertFeedback, setTestAlertFeedback] = useState<string | null>(null);
  const [testAlertDetails, setTestAlertDetails] = useState<ChannelDispatchDetail[]>([]);

  // Public contact config
  const [publicConfigDraft, setPublicConfigDraft] = useState<Omit<ContactPublicConfig, 'updatedAtMs'>>({
    directContactEnabled: DEFAULT_CONTACT_PUBLIC_CONFIG.directContactEnabled,
    welcomeHeadline: DEFAULT_CONTACT_PUBLIC_CONFIG.welcomeHeadline,
    welcomeDescription: DEFAULT_CONTACT_PUBLIC_CONFIG.welcomeDescription,
    responseSla: DEFAULT_CONTACT_PUBLIC_CONFIG.responseSla,
    serviceHours: DEFAULT_CONTACT_PUBLIC_CONFIG.serviceHours,
    deliveryEstimate: DEFAULT_CONTACT_PUBLIC_CONFIG.deliveryEstimate,
    maintenanceSingleRef: DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceSingleRef,
    maintenanceMonthlyRef: DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceMonthlyRef,
  });
  const [savingPublicConfig, setSavingPublicConfig] = useState(false);
  const [publicConfigSaved, setPublicConfigSaved] = useState(false);
  const [publicConfigError, setPublicConfigError] = useState<string | null>(null);

  const [admins, setAdmins] = useState<AuthorizedAdminRecord[]>([]);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminLabel, setNewAdminLabel] = useState('');
  const [adminActionError, setAdminActionError] = useState<string | null>(null);
  const [savingAdmin, setSavingAdmin] = useState(false);

  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [quotaWarning, setQuotaWarning] = useState<string | null>(null);

  const seenMessageIdsRef = useRef<Set<string> | null>(null);

  const handleLoadError = useCallback((err: unknown, target: 'visits' | 'messages') => {
    const friendly = formatAdminFirestoreError(
      err,
      'Não foi possível carregar os dados no momento.',
    );
    if (friendly.toLowerCase().includes('limite diário')) {
      setQuotaWarning(friendly);
    }
    if (target === 'visits') setVisitsError(friendly);
    else setMessagesError(friendly);
  }, []);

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
        setServerAlertError('Não foi possível consultar o status dos alertas em segundo plano.');
        return;
      }
      const data = (await res.json()) as ServerAlertStatus;
      setServerAlerts(data);
    } catch {
      setServerAlertError('Serviço de alertas em segundo plano indisponível no momento.');
    } finally {
      setLoadingServerAlerts(false);
    }
  }, []);

  useEffect(() => {
    void loadVisits();
    void loadServerAlertStatus();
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
        setAdminActionError(err.message);
      },
    );

    const unsubPublicConfig = subscribeContactPublicConfig((cfg) => {
      setPublicConfigDraft({
        directContactEnabled: cfg.directContactEnabled,
        welcomeHeadline: cfg.welcomeHeadline,
        welcomeDescription: cfg.welcomeDescription,
        responseSla: cfg.responseSla,
        serviceHours: cfg.serviceHours,
        deliveryEstimate: cfg.deliveryEstimate,
        maintenanceSingleRef: cfg.maintenanceSingleRef,
        maintenanceMonthlyRef: cfg.maintenanceMonthlyRef,
      });
    });

    return () => {
      unsubMessages();
      unsubAdmins();
      unsubPublicConfig();
    };
  }, [browserAlertEnabled, handleLoadError, soundAlertEnabled]);

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedMsgId) || null,
    [messages, selectedMsgId],
  );

  useEffect(() => {
    if (!selectedMessage?.threadToken) {
      setActiveThread(null);
      setThreadLoading(false);
      return;
    }
    setThreadLoading(true);
    const unsub = subscribeDirectThread(
      selectedMessage.threadToken,
      (thread) => {
        setActiveThread(thread);
        setThreadLoading(false);
      },
      () => {
        setThreadLoading(false);
      },
    );
    return unsub;
  }, [selectedMessage?.threadToken]);

  const metrics = useMemo(
    () => aggregateMetrics(visits, messages, period),
    [visits, messages, period],
  );

  const filteredMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    return messages.filter((item) => {
      if (msgFilter !== 'all' && item.status !== msgFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.protocol.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        (PROFESSION_LABELS[item.profession] || '').toLowerCase().includes(q)
      );
    });
  }, [messages, msgSearch, msgFilter]);

  const handleExportVisitsCsv = () => {
    const filtered = filterVisitsByPeriod(visits, period);
    const csv = buildVisitsCsv(filtered);
    downloadCsvFile(
      `relatorio-acessos-${period}-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
    );
  };

  const handleExportMessagesCsv = () => {
    const csv = buildMessagesCsv(filteredMessages);
    downloadCsvFile(
      `contatos-recebidos-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
    );
  };

  const handleSendAdminReply = async (msg: ContactRecord, e: React.FormEvent) => {
    e.preventDefault();
    if (!replyDraft.trim()) return;
    setSendingReply(true);
    setMsgActionError(null);
    try {
      await replyToContactThreadFromAdmin(msg, replyDraft.trim());
      setReplyDraft('');
    } catch (err) {
      setMsgActionError(
        err instanceof Error ? err.message : 'Não foi possível enviar a resposta no site.',
      );
    } finally {
      setSendingReply(false);
    }
  };

  const handleSaveNote = async (msg: ContactRecord) => {
    const nextNote = noteDrafts[msg.id] ?? msg.adminNote;
    setSavingNoteId(msg.id);
    setMsgActionError(null);
    try {
      await updateContactMessage(msg.id, { status: msg.status, adminNote: nextNote });
    } catch (err) {
      setMsgActionError(
        formatAdminFirestoreError(err, 'Não foi possível salvar a anotação interna.'),
      );
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleUpdateMessageStatus = async (msgId: string, status: ContactStatus) => {
    setMsgActionError(null);
    try {
      await updateContactMessage(msgId, { status });
    } catch (err) {
      setMsgActionError(
        formatAdminFirestoreError(err, 'Não foi possível atualizar o status da mensagem.'),
      );
    }
  };

  const handleDeleteMessage = async (msgId: string, threadToken?: string) => {
    setMsgActionError(null);
    try {
      await deleteContactMessage(msgId, threadToken);
    } catch (err) {
      setMsgActionError(
        formatAdminFirestoreError(err, 'Não foi possível excluir esta mensagem.'),
      );
    }
  };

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
        setTestAlertFeedback(`Teste concluído com sucesso (${data.entry.succeeded.join(', ')}).`);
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
      await loadServerAlertStatus();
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
        formatAdminFirestoreError(err, 'Não foi possível salvar as configurações públicas.'),
      );
    } finally {
      setSavingPublicConfig(false);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminActionError(null);
    setSavingAdmin(true);
    try {
      await addAuthorizedAdmin(newAdminEmail, newAdminLabel);
      setNewAdminEmail('');
      setNewAdminLabel('');
    } catch (error) {
      setAdminActionError(
        formatAdminFirestoreError(error, 'Não foi possível adicionar este e-mail.'),
      );
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleToggleAdminActive = async (email: string, nextActive: boolean) => {
    setAdminActionError(null);
    try {
      await toggleAuthorizedAdminActive(email, nextActive);
    } catch (error) {
      setAdminActionError(
        formatAdminFirestoreError(error, 'Não foi possível atualizar o status deste administrador.'),
      );
    }
  };

  const handleRemoveAdmin = async (email: string) => {
    setAdminActionError(null);
    try {
      await removeAuthorizedAdmin(email);
    } catch (error) {
      setAdminActionError(
        formatAdminFirestoreError(error, 'Não foi possível remover este administrador.'),
      );
    }
  };

  const maxDailyCount = useMemo(
    () => Math.max(1, ...metrics.dailySeries.map((d) => d.count)),
    [metrics.dailySeries],
  );

  const maxProfessionCount = useMemo(
    () => Math.max(1, ...metrics.professionStats.map((p) => p.count)),
    [metrics.professionStats],
  );

  const periodLabels: { key: PeriodFilter; label: string }[] = [
    { key: 'today', label: 'Hoje' },
    { key: '7d', label: '7 dias' },
    { key: '30d', label: '30 dias' },
    { key: 'all', label: 'Tudo' },
  ];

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

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#131C31]/95 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Voltar ao site</span>
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
                Painel Administrativo
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {user.email}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800"
              role="group"
              aria-label="Filtrar período"
            >
              {periodLabels.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setPeriod(item.key)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    period === item.key
                      ? 'bg-white dark:bg-[#1A2540] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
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
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-45 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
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
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${loadingVisits ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => void signOutAdmin()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sair</span>
            </button>
          </div>
        </div>

        <nav
          className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center gap-6 border-t border-slate-200/80 dark:border-slate-800 overflow-x-auto"
          aria-label="Seções do painel administrativo"
        >
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`inline-flex items-center gap-2 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'overview'
                ? 'border-slate-900 text-slate-900 dark:border-emerald-400 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BarChart3 className="w-4 h-4" aria-hidden="true" />
            <span>Visão Geral</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('projects')}
            className={`inline-flex items-center gap-2 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'projects'
                ? 'border-slate-900 text-slate-900 dark:border-emerald-400 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
            <span>Projetos &amp; Simulação</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('messages')}
            className={`inline-flex items-center gap-2 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'messages'
                ? 'border-slate-900 text-slate-900 dark:border-emerald-400 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Inbox className="w-4 h-4" aria-hidden="true" />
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
            className={`inline-flex items-center gap-2 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'alerts'
                ? 'border-slate-900 text-slate-900 dark:border-emerald-400 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            <span>Alertas e Atendimento</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('admins')}
            className={`inline-flex items-center gap-2 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'admins'
                ? 'border-slate-900 text-slate-900 dark:border-emerald-400 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" aria-hidden="true" />
            <span>E-mails Autorizados</span>
          </button>
        </nav>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {liveIncomingBanner && (
          <div className="rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/40 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BellRing className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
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
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 cursor-pointer"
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
          <div className="space-y-6">
            {visitsError && (
              <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
                {visitsError}
              </div>
            )}

            {/* KPI Row */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Indicadores principais">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Total de visitas
                </p>
                <p className="mt-2 text-3xl font-bold tabular-nums">
                  {loadingVisits ? '—' : metrics.totalVisits}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {metrics.uniqueSessions} sessões únicas no período
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Visitas hoje
                </p>
                <p className="mt-2 text-3xl font-bold tabular-nums">
                  {loadingVisits ? '—' : metrics.visitsToday}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Aberturas e trocas registradas hoje
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Celular vs. Computador
                </p>
                <p className="mt-2 text-3xl font-bold tabular-nums">
                  {loadingVisits ? '—' : `${metrics.mobilePct}%`}
                  <span className="text-base font-semibold text-slate-400 dark:text-slate-500 ml-1.5">
                    celular
                  </span>
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {metrics.mobileCount} celular · {metrics.desktopCount} computador
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Contatos e conversão
                </p>
                <p className="mt-2 text-3xl font-bold tabular-nums">
                  {loadingMessages ? '—' : `${metrics.conversionRatePct}%`}
                  <span className="text-base font-semibold text-slate-400 dark:text-slate-500 ml-1.5">
                    ({metrics.periodMessagesCount})
                  </span>
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {metrics.unreadMessagesCount} aguardando retorno · {messages.length} total
                </p>
              </div>
            </section>

            {/* Daily Visits Chart */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
                <div>
                  <h2 className="text-base font-bold">Visitas por dia</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Volume diário no recorte selecionado
                  </p>
                </div>
                {hoveredDay && (
                  <p className="text-xs font-semibold tabular-nums text-slate-700 dark:text-emerald-400">
                    {hoveredDay}
                  </p>
                )}
              </div>

              {loadingVisits ? (
                <div className="h-48 rounded-lg bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
              ) : metrics.dailySeries.length === 0 ? (
                <div className="h-44 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                  Ainda não há visitas registradas neste período.
                </div>
              ) : (
                <div className="overflow-x-auto pb-2">
                  <div
                    className="min-w-[480px] h-48 flex items-end gap-1.5 sm:gap-2 pt-6 border-b border-slate-200 dark:border-slate-800"
                    role="img"
                    aria-label="Gráfico de barras de visitas por dia"
                  >
                    {metrics.dailySeries.map((day) => {
                      const heightPct =
                        day.count > 0 ? Math.max(8, Math.round((day.count / maxDailyCount) * 100)) : 2;
                      return (
                        <div
                          key={day.dayIso}
                          onMouseEnter={() =>
                            setHoveredDay(
                              `${day.label} (${day.dayIso}): ${day.count} visita${day.count === 1 ? '' : 's'}`,
                            )
                          }
                          onMouseLeave={() => setHoveredDay(null)}
                          className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1.5 group"
                        >
                          <span className="text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white">
                            {day.count > 0 ? day.count : ''}
                          </span>
                          <div
                            style={{ height: `${heightPct}%` }}
                            className={`w-full max-w-[28px] rounded-t-md transition-all ${
                              day.count > 0
                                ? 'bg-slate-900 dark:bg-emerald-500 group-hover:opacity-85'
                                : 'bg-slate-200 dark:bg-slate-800'
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="min-w-[480px] flex items-center gap-1.5 sm:gap-2 pt-2">
                    {metrics.dailySeries.map((day, idx) => {
                      const showLabel =
                        metrics.dailySeries.length <= 10 ||
                        idx === 0 ||
                        idx === metrics.dailySeries.length - 1 ||
                        idx % 5 === 0;
                      return (
                        <span
                          key={day.dayIso}
                          className="flex-1 text-center text-[11px] tabular-nums text-slate-500 dark:text-slate-400"
                        >
                          {showLabel ? day.label : ''}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Professions Ranking + Devices & Sources */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6">
                <div className="mb-4">
                  <h2 className="text-base font-bold">Profissões mais acessadas</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Comparativo entre as 8 áreas da demonstração
                  </p>
                </div>

                {metrics.professionStats.every((p) => p.count === 0) ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                    Nenhuma profissão selecionada ainda neste período.
                  </p>
                ) : (
                  <div className="space-y-3.5">
                    {metrics.professionStats.map((prof) => {
                      const widthPct =
                        prof.count > 0
                          ? Math.max(4, Math.round((prof.count / maxProfessionCount) * 100))
                          : 0;
                      return (
                        <div key={prof.key} className="space-y-1.5">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-semibold truncate pr-2">{prof.label}</span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                              {prof.count} · {prof.percentage}%
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-[#0B1120] overflow-hidden">
                            <div
                              style={{ width: `${widthPct}%` }}
                              className="h-full rounded-full bg-slate-900 dark:bg-emerald-500 transition-all"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <div className="space-y-6">
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6">
                  <h2 className="text-base font-bold mb-4">Dispositivos utilizados</h2>
                  <div className="space-y-4">
                    <div className="h-3 rounded-full bg-slate-100 dark:bg-[#0B1120] overflow-hidden flex">
                      <div
                        style={{ width: `${metrics.mobilePct}%` }}
                        className="h-full bg-slate-900 dark:bg-emerald-500"
                      />
                      <div
                        style={{ width: `${metrics.desktopPct}%` }}
                        className="h-full bg-slate-400 dark:bg-sky-400"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800">
                        <Smartphone className="w-5 h-5 text-slate-900 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                        <div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">Celular</p>
                          <p className="text-lg font-bold tabular-nums">
                            {metrics.mobileCount}{' '}
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              ({metrics.mobilePct}%)
                            </span>
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800">
                        <Monitor className="w-5 h-5 text-slate-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                        <div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">Computador</p>
                          <p className="text-lg font-bold tabular-nums">
                            {metrics.desktopCount}{' '}
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              ({metrics.desktopPct}%)
                            </span>
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6">
                  <div className="mb-4">
                    <h2 className="text-base font-bold">Origem do link</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Capturada antes da limpeza automática da URL
                    </p>
                  </div>

                  {metrics.sourceStats.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
                      Nenhuma origem registrada neste período.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
                      {metrics.sourceStats.map((src) => (
                        <div
                          key={src.key}
                          className="py-2.5 flex items-center justify-between text-sm"
                        >
                          <span className="font-medium">{src.label}</span>
                          <span className="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                            {src.count} · {src.percentage}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>

            {/* Funnel / Conversion by Profession */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold">Interesse por profissão (visitas vs. contatos)</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Quais áreas geram mais pedidos de orçamento pelo atendimento direto no período
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 pr-4 font-semibold">Profissão</th>
                      <th className="py-2 px-3 font-semibold text-right">Acessos</th>
                      <th className="py-2 px-3 font-semibold text-right">Contatos</th>
                      <th className="py-2 pl-3 font-semibold text-right">Taxa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                    {metrics.conversionByProfession.map((row) => (
                      <tr key={row.key}>
                        <td className="py-2.5 pr-4 font-medium">{row.label}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                          {row.visits}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                          {row.contacts}
                        </td>
                        <td className="py-2.5 pl-3 text-right tabular-nums text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {row.ratePct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {activeTab === 'messages' && (
          <section className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  value={msgSearch}
                  onChange={(e) => setMsgSearch(e.target.value)}
                  placeholder="Buscar por nome, protocolo, telefone, profissão ou texto..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-emerald-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
                  {(
                    [
                      ['all', 'Todas'],
                      ['novo', 'Novas'],
                      ['em_atendimento', 'Em atendimento'],
                      ['respondido', 'Respondidas'],
                      ['arquivado', 'Arquivadas'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setMsgFilter(key)}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        msgFilter === key
                          ? 'bg-white dark:bg-[#1A2540] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleExportMessagesCsv}
                  disabled={filteredMessages.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Exportar Leads CSV</span>
                </button>
              </div>
            </div>

            {(messagesError || msgActionError) && (
              <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
                {messagesError || msgActionError}
              </div>
            )}

            {loadingMessages ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-6 text-sm text-slate-500">
                Carregando atendimentos...
              </div>
            ) : filteredMessages.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-10 text-center space-y-2">
                <p className="text-sm font-semibold">Nenhum atendimento encontrado</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Os envios feitos pelo atendimento direto no site aparecerão aqui em tempo real.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredMessages.map((msg) => {
                  const isExpanded = selectedMsgId === msg.id;
                  const noteValue = noteDrafts[msg.id] ?? msg.adminNote;
                  const phoneDigits = msg.phone.replace(/\D/g, '');
                  const statusTone =
                    msg.status === 'novo'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : msg.status === 'em_atendimento'
                      ? 'text-amber-700 dark:text-amber-400'
                      : msg.status === 'respondido'
                      ? 'text-sky-700 dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400';

                  return (
                    <article
                      key={msg.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
                              {msg.protocol}
                            </span>
                            <span className="text-xs text-slate-400">·</span>
                            <h3 className="text-base font-bold">{msg.name}</h3>
                            <span className="text-xs text-slate-400">·</span>
                            <span className={`text-xs font-semibold ${statusTone}`}>
                              {CONTACT_STATUS_LABELS[msg.status]}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {msg.phone}
                            {msg.email ? ` · ${msg.email}` : ''}
                            {' · '}
                            {PROFESSION_LABELS[msg.profession] || msg.profession}
                            {' · '}
                            {formatSourceLabel(msg.source)}
                            {' · '}
                            {formatDateTime(msg.createdAtMs)}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Pacote: <strong className="font-semibold text-slate-700 dark:text-slate-200">{PACKAGE_LABELS[msg.packageInterest]}</strong>
                            {' · '}
                            Preferência: <strong className="font-semibold text-slate-700 dark:text-slate-200">{CONTACT_CHANNEL_LABELS[msg.contactChannel]}</strong>
                            {' · '}
                            Horário: <strong className="font-semibold text-slate-700 dark:text-slate-200">{BEST_TIME_LABELS[msg.bestTime]}</strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setMsgActionError(null);
                              setSelectedMsgId(isExpanded ? null : msg.id);
                              setReplyDraft('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{isExpanded ? 'Recolher conversa' : 'Responder no site'}</span>
                          </button>

                          {phoneDigits.length >= 8 && (
                            <a
                              href={`tel:${phoneDigits}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Ligar</span>
                            </a>
                          )}

                          {msg.email && (
                            <a
                              href={`mailto:${encodeURIComponent(msg.email)}?subject=${encodeURIComponent(`Retorno ao seu atendimento (${msg.protocol})`)}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>E-mail</span>
                            </a>
                          )}

                          {msg.status === 'novo' && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateMessageStatus(msg.id, 'em_atendimento')
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Em atendimento</span>
                            </button>
                          )}

                          {msg.status !== 'respondido' && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateMessageStatus(msg.id, 'respondido')
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Marcar respondida</span>
                            </button>
                          )}

                          {msg.status !== 'arquivado' && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateMessageStatus(msg.id, 'arquivado')
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Arquivar</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleDeleteMessage(msg.id, msg.threadToken)}
                            aria-label="Excluir mensagem"
                            title="Excluir mensagem"
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {msg.message ? (
                        <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap pt-2 border-t border-slate-100 dark:border-slate-800/80">
                          {msg.message}
                        </p>
                      ) : (
                        <p className="text-xs italic text-slate-400 pt-1">
                          Sem texto adicional na mensagem inicial.
                        </p>
                      )}

                      {msg.adminNote && !isExpanded && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800 rounded-lg px-3 py-2">
                          <span className="font-semibold">Nota interna:</span> {msg.adminNote}
                        </p>
                      )}

                      {isExpanded && (
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-4">
                          <div className="rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                Conversa ao vivo com {msg.name}
                              </h4>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                O visitante vê suas respostas em tempo real no site
                              </span>
                            </div>

                            {!msg.threadToken ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Mensagem anterior à ativação do chat direto em protocolo. Use Ligar ou E-mail para responder.
                              </p>
                            ) : threadLoading ? (
                              <p className="text-xs text-slate-500">Sincronizando mensagens...</p>
                            ) : activeThread && activeThread.messages.length > 0 ? (
                              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                                {activeThread.messages.map((item, idx) => {
                                  const isTeam = item.sender === 'equipe';
                                  return (
                                    <div
                                      key={`${item.at}-${idx}`}
                                      className={`rounded-lg p-2.5 text-xs leading-relaxed ${
                                        isTeam
                                          ? 'ml-6 bg-slate-900 text-white dark:bg-emerald-500/20 dark:text-slate-100 border border-transparent dark:border-emerald-500/30'
                                          : 'mr-6 bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between opacity-75 mb-0.5 text-[11px]">
                                        <span className="font-semibold">
                                          {isTeam ? 'Você (Equipe)' : activeThread.visitorAlias}
                                        </span>
                                        <span className="tabular-nums">{formatIsoTime(item.at)}</span>
                                      </div>
                                      <p className="whitespace-pre-wrap">{item.text}</p>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="text-xs text-slate-500">Nenhuma mensagem na linha do tempo.</p>
                            )}

                            {msg.threadToken && (
                              <form
                                onSubmit={(e) => void handleSendAdminReply(msg, e)}
                                className="flex gap-2"
                              >
                                <input
                                  type="text"
                                  maxLength={1000}
                                  value={replyDraft}
                                  onChange={(e) => setReplyDraft(e.target.value)}
                                  placeholder="Responder diretamente para o visitante no site..."
                                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                                />
                                <button
                                  type="submit"
                                  disabled={sendingReply || !replyDraft.trim()}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 disabled:opacity-45 cursor-pointer shrink-0"
                                >
                                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{sendingReply ? 'Enviando...' : 'Enviar'}</span>
                                </button>
                              </form>
                            )}
                          </div>

                          <div className="flex flex-wrap items-end gap-2">
                            <div className="flex-1 min-w-[220px]">
                              <label
                                htmlFor={`note-${msg.id}`}
                                className="block text-xs font-semibold mb-1"
                              >
                                Anotação interna (visível apenas no painel administrativo)
                              </label>
                              <input
                                id={`note-${msg.id}`}
                                type="text"
                                maxLength={500}
                                value={noteValue}
                                onChange={(e) =>
                                  setNoteDrafts((prev) => ({ ...prev, [msg.id]: e.target.value }))
                                }
                                placeholder="Ex.: Proposta enviada, aguardar retorno na sexta..."
                                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={savingNoteId === msg.id}
                              onClick={() => void handleSaveNote(msg)}
                              className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                            >
                              {savingNoteId === msg.id ? 'Salvando...' : 'Salvar nota'}
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeTab === 'alerts' && (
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
                      <Bell className="w-4 h-4 text-slate-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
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
                      onClick={() => void handleToggleBrowserAlerts()}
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
                      <Volume2 className="w-4 h-4 text-slate-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold">Alerta sonoro discreto</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Toca um sinal suave no painel ao chegar um novo contato
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleSoundAlerts}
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
                    <h2 className="text-base font-bold">Alertas silenciosos em segundo plano</h2>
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
                        <span className="text-slate-500 dark:text-slate-400">Destino pré-definido: </span>
                        <strong className="font-semibold tabular-nums">{serverAlerts.targetMasked}</strong>
                      </p>
                      <p>
                        <span className="text-slate-500 dark:text-slate-400">Canais externos reconhecidos: </span>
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
                          {serverAlerts.recentDispatches.slice(0, 5).map((item, idx) => (
                            <div
                              key={`${item.protocol}-${idx}`}
                              className="px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <span className="font-medium tabular-nums">
                                {item.protocol} · {item.event === 'followup' ? 'Nova resposta' : 'Novo contato'}
                              </span>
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
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </section>
            </div>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6 space-y-4 h-fit">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-slate-700 dark:text-emerald-400" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-bold">Textos e horário do atendimento no site</h2>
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
                      setPublicConfigDraft((prev) => ({ ...prev, welcomeHeadline: e.target.value }))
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
                        setPublicConfigDraft((prev) => ({ ...prev, responseSla: e.target.value }))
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
                        setPublicConfigDraft((prev) => ({ ...prev, serviceHours: e.target.value }))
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
                    <label htmlFor="cfg-maint-single" className="block text-xs font-semibold mb-1">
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
                    <label htmlFor="cfg-maint-monthly" className="block text-xs font-semibold mb-1">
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
        )}

        {activeTab === 'projects' && <AdminProjectBuilder user={user} />}

        {activeTab === 'admins' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold">Contas Google autorizadas</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Apenas os e-mails listados e ativos abaixo podem acessar este painel administrativo.
                </p>
              </div>

              <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {admins.map((admin) => (
                  <div
                    key={admin.email}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm font-semibold truncate">{admin.email}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {admin.label || 'Administrador'} ·{' '}
                        {admin.isBootstrapped
                          ? 'Principal protegido'
                          : admin.active
                          ? 'Acesso ativo'
                          : 'Acesso pausado'}
                      </p>
                    </div>

                    {!admin.isBootstrapped ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleAdminActive(admin.email, !admin.active)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {admin.active ? 'Pausar' : 'Reativar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveAdmin(admin.email)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          aria-label={`Remover ${admin.email}`}
                          title="Remover e-mail"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                        <span>Principal</span>
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6 space-y-4 h-fit">
              <div>
                <h2 className="text-base font-bold">Adicionar e-mail Google</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Libere o acesso ao painel para outro colaborador ou conta sua.
                </p>
              </div>

              <form onSubmit={(e) => void handleAddAdmin(e)} className="space-y-3">
                <div>
                  <label htmlFor="admin-email-input" className="block text-xs font-semibold mb-1">
                    E-mail Google
                  </label>
                  <input
                    id="admin-email-input"
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="exemplo@gmail.com"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>

                <div>
                  <label htmlFor="admin-label-input" className="block text-xs font-semibold mb-1">
                    Identificação (opcional)
                  </label>
                  <input
                    id="admin-label-input"
                    type="text"
                    maxLength={80}
                    value={newAdminLabel}
                    onChange={(e) => setNewAdminLabel(e.target.value)}
                    placeholder="Ex.: Marketing, Sócio"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>

                {adminActionError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {adminActionError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={savingAdmin}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>{savingAdmin ? 'Salvando...' : 'Autorizar e-mail'}</span>
                </button>
              </form>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-200/80 dark:border-slate-800">
                Dica de segurança: revise periodicamente esta lista e as regras do Firestore antes de compartilhar o acesso administrativo com mais pessoas.
              </p>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
