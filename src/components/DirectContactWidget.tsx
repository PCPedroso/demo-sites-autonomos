import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  MessageSquare,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  BEST_TIME_LABELS,
  CONTACT_CHANNEL_LABELS,
  CONTACT_STATUS_LABELS,
  DEFAULT_CONTACT_PUBLIC_CONFIG,
  PACKAGE_LABELS,
  PROFESSION_LABELS,
  type BestTimeWindow,
  type ContactChannel,
  type ContactPublicConfig,
  type DirectThreadRecord,
  type PackageInterest,
} from '../analytics/metrics';
import {
  getSavedThreadRef,
  saveActiveThreadRef,
  type DirectContactOpenOptions,
  type SavedThreadRef,
} from '../analytics/telemetry';
import {
  appendThreadReply,
  formatGoogleSignInError,
  signInWithGoogle,
  subscribeContactPublicConfig,
  subscribeDirectThread,
} from '../firebase/client';

interface DirectContactWidgetProps {
  isOpen: boolean;
  initialOptions: DirectContactOpenOptions;
  visitorUser?: User | null;
  authChecking?: boolean;
  autofillContact?: boolean;
  onClose: () => void;
}

const TOPIC_OPTIONS = [
  'Orçamento para o meu site',
  'Dúvida sobre funcionalidades',
  'Agendar conversa inicial',
] as const;

function formatReplyTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function DirectContactWidget({
  isOpen,
  initialOptions,
  visitorUser = null,
  authChecking = false,
  autofillContact = true,
  onClose,
}: DirectContactWidgetProps) {
  const [config, setConfig] = useState<ContactPublicConfig>(DEFAULT_CONTACT_PUBLIC_CONFIG);
  const [savedThread, setSavedThread] = useState<SavedThreadRef | null>(() => getSavedThreadRef());
  const [tab, setTab] = useState<'compose' | 'track'>('compose');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Compose form state
  const [topic, setTopic] = useState<string>(TOPIC_OPTIONS[0]);
  const [packageInterest, setPackageInterest] = useState<PackageInterest>('nao_definido');
  const [contactChannel, setContactChannel] = useState<ContactChannel>('chat_site');
  const [bestTime, setBestTime] = useState<BestTimeWindow>('qualquer');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Live two-way thread state
  const [thread, setThread] = useState<DirectThreadRecord | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [manualTokenInput, setManualTokenInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    const unsub = subscribeContactPublicConfig((nextCfg) => {
      setConfig(nextCfg);
      window.__sitePrefs?.setCommercialConfig?.({
        deliveryEstimate: nextCfg.deliveryEstimate,
        maintenanceSingleRef: nextCfg.maintenanceSingleRef,
        maintenanceMonthlyRef: nextCfg.maintenanceMonthlyRef,
      });
    });
    return unsub;
  }, []);

  useEffect(() => {
    const onThreadUpdated = () => {
      setSavedThread(getSavedThreadRef());
    };
    window.addEventListener('site-direct-thread-updated', onThreadUpdated);
    return () => window.removeEventListener('site-direct-thread-updated', onThreadUpdated);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setAuthError(null);
    if (initialOptions.topic) {
      setTopic(initialOptions.topic);
    }
    if (typeof initialOptions.prefillMessage === 'string' && initialOptions.prefillMessage.trim()) {
      setMessage(initialOptions.prefillMessage.trim());
    }
    if (initialOptions.packageInterest) {
      setPackageInterest(initialOptions.packageInterest);
    }
    if (initialOptions.mode === 'track' && getSavedThreadRef()) {
      setTab('track');
    } else if (initialOptions.mode === 'compose') {
      setTab('compose');
    } else if (!initialOptions.mode) {
      setTab(getSavedThreadRef() ? 'track' : 'compose');
    }
    if (visitorUser && autofillContact) {
      if (!name.trim() && visitorUser.displayName) {
        setName(visitorUser.displayName);
      }
      if (!email.trim() && visitorUser.email) {
        setEmail(visitorUser.email);
      }
    }
  }, [isOpen, initialOptions, visitorUser, autofillContact]);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      setAuthError(formatGoogleSignInError(error));
    } finally {
      setSigningIn(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !savedThread?.token) {
      setThread(null);
      return;
    }
    setThreadLoading(true);
    setThreadError(null);
    const unsub = subscribeDirectThread(
      savedThread.token,
      (nextThread) => {
        setThread(nextThread);
        setThreadLoading(false);
        if (!nextThread) {
          setThreadError('Este protocolo não foi encontrado ou foi encerrado.');
        }
      },
      () => {
        setThreadLoading(false);
        setThreadError('Não foi possível sincronizar o atendimento agora.');
      },
    );
    return unsub;
  }, [isOpen, savedThread?.token]);

  if (!isOpen) {
    return null;
  }

  const activeProfession =
    initialOptions.profession ||
    document.documentElement.getAttribute('data-theme') ||
    'advogado';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (name.trim().length < 2) {
      setFormError('Informe seu nome completo para enviar.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 8 && phone.trim().length < 6) {
      setFormError('Informe um telefone válido para contato de retorno.');
      return;
    }
    if (!window.__siteAnalytics?.submitContact) {
      setFormError('Serviço de contato ainda inicializando. Tente novamente.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await window.__siteAnalytics.submitContact({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        message: message.trim(),
        profession: activeProfession,
        contactChannel,
        packageInterest,
        bestTime,
        topic,
      });
      if (!result.ok) {
        setFormError('Verifique os dados informados e tente novamente.');
        return;
      }
      setMessage('');
      setTab('track');
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : String(err || '');
      let contextTag = '';
      let inner = rawMessage;
      try {
        const parsed = JSON.parse(rawMessage) as {
          error?: unknown;
          operationType?: unknown;
          path?: unknown;
        };
        if (typeof parsed?.error === 'string' && parsed.error.trim()) {
          inner = parsed.error;
        }
        const op = typeof parsed?.operationType === 'string' ? parsed.operationType : '';
        const docPath = typeof parsed?.path === 'string' ? parsed.path : '';
        if (op || docPath) {
          contextTag = ` [${[op, docPath].filter(Boolean).join(' · ')}]`;
        }
      } catch {
        // Not structured JSON
      }
      if (inner.toLowerCase().includes('permission')) {
        setFormError(
          `Não foi possível registrar seu contato por permissão no Firestore${contextTag}. Tente novamente em instantes.`,
        );
      } else {
        setFormError(
          `Não foi possível registrar seu contato agora${contextTag}. Tente novamente em instantes.`,
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!savedThread?.token || !replyText.trim()) return;
    setSendingReply(true);
    setThreadError(null);
    try {
      await appendThreadReply(savedThread.token, 'visitante', replyText.trim());
      setReplyText('');
    } catch (err) {
      setThreadError(
        err instanceof Error ? err.message : 'Não foi possível enviar sua mensagem agora.',
      );
    } finally {
      setSendingReply(false);
    }
  };

  const handleOpenManualToken = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualTokenInput.trim();
    if (cleaned.length < 24 || !/^[a-zA-Z0-9_-]+$/.test(cleaned)) {
      setThreadError('Informe um código de acompanhamento válido.');
      return;
    }
    setThreadError(null);
    saveActiveThreadRef({ token: cleaned, protocol: 'ATD' });
    setManualTokenInput('');
  };

  const handleCopyRecoveryToken = () => {
    if (!savedThread?.token || !navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(savedThread.token).then(() => {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2400);
    });
  };

  const requiresGoogleGate = Boolean(initialOptions.requireAuth && !visitorUser);

  return (
    <div
      id="direct-contact-overlay"
      className="fixed inset-0 z-[92] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="direct-contact-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[92svh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] text-slate-900 dark:text-slate-100 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#131C31]/95 backdrop-blur-xs">
          <div className="space-y-1 min-w-0">
            <h2 id="direct-contact-title" className="text-lg font-bold tracking-tight">
              {requiresGoogleGate ? 'Entre com sua conta Google para agendar' : config.welcomeHeadline}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{config.responseSla}</span>
              <span aria-hidden="true">·</span>
              <span>{config.serviceHours}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar atendimento direto"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {!requiresGoogleGate && (
          <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('compose')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                tab === 'compose'
                  ? 'border-slate-900 text-slate-900 dark:border-emerald-400 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Nova mensagem
            </button>
            <button
              type="button"
              onClick={() => setTab('track')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                tab === 'track'
                  ? 'border-slate-900 text-slate-900 dark:border-emerald-400 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Acompanhar atendimento
                {savedThread ? ` (${thread?.protocol || savedThread.protocol})` : ''}
              </span>
            </button>
          </div>
        )}

        <div className="p-5 sm:p-6">
          {initialOptions.requireAuth && authChecking ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              Verificando sua sessão Google...
            </p>
          ) : requiresGoogleGate ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold">
                      Login necessário para agendar atendimento
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Para usar o botão Agendar, entre com sua conta Google. Seus dados básicos serão preenchidos automaticamente e você poderá acompanhar o protocolo do atendimento.
                    </p>
                  </div>
                </div>

                {authError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg p-3">
                    {authError}
                  </p>
                )}

                <button
                  type="button"
                  id="schedule-google-signin-btn"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={signingIn}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <span>{signingIn ? 'Conectando...' : 'Entrar com conta Google e agendar'}</span>
                </button>
              </div>
            </div>
          ) : tab === 'compose' ? (
            !config.directContactEnabled ? (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm space-y-2">
                <p className="font-semibold">Atendimento temporariamente pausado</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {config.serviceHours} · Caso já tenha um protocolo aberto, acompanhe na aba ao lado.
                </p>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {config.welcomeDescription}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="dc-topic" className="block text-xs font-semibold mb-1">
                      Assunto principal
                    </label>
                    <select
                      id="dc-topic"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                    >
                      {TOPIC_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                      {!TOPIC_OPTIONS.includes(topic as (typeof TOPIC_OPTIONS)[number]) && (
                        <option value={topic}>{topic}</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="dc-pkg" className="block text-xs font-semibold mb-1">
                      Pacote de interesse
                    </label>
                    <select
                      id="dc-pkg"
                      value={packageInterest}
                      onChange={(e) => setPackageInterest(e.target.value as PackageInterest)}
                      className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                    >
                      {(Object.keys(PACKAGE_LABELS) as PackageInterest[]).map((key) => (
                        <option key={key} value={key}>
                          {PACKAGE_LABELS[key]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="dc-name" className="block text-xs font-semibold mb-1">
                      Seu nome completo *
                    </label>
                    <input
                      id="dc-name"
                      type="text"
                      required
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex.: Maria Aparecida"
                      className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                    />
                  </div>

                  <div>
                    <label htmlFor="dc-phone" className="block text-xs font-semibold mb-1">
                      Telefone para retorno *
                    </label>
                    <input
                      id="dc-phone"
                      type="tel"
                      required
                      maxLength={40}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(00) 90000-0000"
                      className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label htmlFor="dc-email" className="block text-xs font-semibold mb-1">
                      E-mail (opcional)
                    </label>
                    <input
                      id="dc-email"
                      type="email"
                      maxLength={140}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="voce@exemplo.com"
                      className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                    />
                  </div>

                  <div>
                    <label htmlFor="dc-channel" className="block text-xs font-semibold mb-1">
                      Como prefere o retorno
                    </label>
                    <select
                      id="dc-channel"
                      value={contactChannel}
                      onChange={(e) => setContactChannel(e.target.value as ContactChannel)}
                      className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                    >
                      {(Object.keys(CONTACT_CHANNEL_LABELS) as ContactChannel[]).map((key) => (
                        <option key={key} value={key}>
                          {CONTACT_CHANNEL_LABELS[key]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="dc-time" className="block text-xs font-semibold mb-1">
                      Melhor horário
                    </label>
                    <select
                      id="dc-time"
                      value={bestTime}
                      onChange={(e) => setBestTime(e.target.value as BestTimeWindow)}
                      className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                    >
                      {(Object.keys(BEST_TIME_LABELS) as BestTimeWindow[]).map((key) => (
                        <option key={key} value={key}>
                          {BEST_TIME_LABELS[key]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="dc-message" className="block text-xs font-semibold mb-1">
                    Sua mensagem
                  </label>
                  <textarea
                    id="dc-message"
                    rows={3}
                    maxLength={1500}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={`Área visualizada: ${
                      PROFESSION_LABELS[activeProfession as keyof typeof PROFESSION_LABELS] ||
                      activeProfession
                    }. Conte como podemos ajudar...`}
                    className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] resize-y"
                  />
                </div>

                {formError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg p-3">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>{submitting ? 'Enviando contato...' : 'Enviar mensagem direto pelo site'}</span>
                </button>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 leading-relaxed">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Seus dados ficam protegidos (LGPD) e nossa equipe recebe alerta automático em segundo plano.
                  </span>
                </p>
              </form>
            )
          ) : (
            <div className="space-y-4">
              {savedThread && thread ? (
                <>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                        <span className="text-sm font-bold tabular-nums">
                          Protocolo {thread.protocol}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">·</span>
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          {CONTACT_STATUS_LABELS[thread.status]}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyRecoveryToken}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>{copiedCode ? 'Código copiado!' : 'Copiar código'}</span>
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {thread.topic} · Atualizado em tempo real nesta janela
                    </p>
                  </div>

                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {thread.messages.map((item, idx) => {
                      const isVisitor = item.sender === 'visitante';
                      return (
                        <div
                          key={`${item.at}-${idx}`}
                          className={`rounded-xl p-3 text-sm leading-relaxed ${
                            isVisitor
                              ? 'ml-6 bg-slate-900 text-white dark:bg-emerald-500/20 dark:text-slate-100 border border-transparent dark:border-emerald-500/30'
                              : 'mr-6 bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] opacity-75 mb-1">
                            <span className="font-semibold">
                              {isVisitor ? thread.visitorAlias : 'Atendimento'}
                            </span>
                            <span className="tabular-nums">{formatReplyTime(item.at)}</span>
                          </div>
                          <p className="whitespace-pre-wrap">{item.text}</p>
                        </div>
                      );
                    })}
                  </div>

                  {threadError && (
                    <p className="text-xs font-medium text-red-600 dark:text-red-400">
                      {threadError}
                    </p>
                  )}

                  <form onSubmit={(e) => void handleSendFollowUp(e)} className="flex gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={1000}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Escreva uma nova mensagem nesta conversa..."
                      className="flex-1 min-w-0 px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      className="px-4 py-2.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-45 cursor-pointer shrink-0"
                    >
                      {sendingReply ? 'Enviando...' : 'Enviar'}
                    </button>
                  </form>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setTab('compose');
                      }}
                      className="font-semibold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                    >
                      Enviar outro contato
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        saveActiveThreadRef(null);
                        setThread(null);
                      }}
                      className="text-slate-500 dark:text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      Limpar protocolo deste navegador
                    </button>
                  </div>
                </>
              ) : threadLoading ? (
                <p className="text-sm text-slate-500 py-8 text-center">
                  Carregando histórico do atendimento...
                </p>
              ) : (
                <div className="space-y-4 py-2">
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {threadError ||
                      'Quando você envia uma mensagem pela aba ao lado, seu atendimento em tempo real aparece aqui.'}
                  </p>

                  <form onSubmit={handleOpenManualToken} className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <label htmlFor="dc-manual-token" className="block text-xs font-semibold">
                      Já tem um código de acompanhamento?
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="dc-manual-token"
                        type="text"
                        value={manualTokenInput}
                        onChange={(e) => setManualTokenInput(e.target.value)}
                        placeholder="Cole o código do atendimento..."
                        className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                      />
                      <button
                        type="submit"
                        className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                      >
                        Abrir
                      </button>
                    </div>
                  </form>

                  <button
                    type="button"
                    onClick={() => setTab('compose')}
                    className="w-full py-2.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 cursor-pointer"
                  >
                    Iniciar novo atendimento
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
