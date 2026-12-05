import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Gift,
  History,
  MessageCircle,
  Send,
  Share2,
  Sparkles,
  Tag,
  Users,
} from 'lucide-react';
import { DEFAULT_CONTACT_PUBLIC_CONFIG } from '../../analytics/metrics';
import {
  ensureUserReferralProfile,
  redeemManualReferralCodeForUser,
  subscribeContactPublicConfig,
  subscribeMyReceivedReferral,
  subscribeMyReferralLedger,
  subscribeMyReferralProfile,
  subscribeReferralsByReferrer,
  subscribeUserProjectRequests,
} from '../../firebase/client';
import { formatFirestoreActionError } from '../../firebase/errors';
import {
  DEFAULT_REFERRAL_PARAMS,
  formatBrlFromCents,
  REFERRAL_LEDGER_LABELS,
  REFERRAL_STATUS_LABELS,
  sanitizeReferralEconomicParams,
  type ReferralEconomicParams,
  type ReferralLedgerEntry,
  type ReferralProfileRecord,
  type ReferralRecord,
} from '../../referrals/referralEngine';
import {
  buildMasterReferralUrl,
  buildReferralShareMessage,
  buildTelegramReferralHref,
  buildWhatsappReferralHref,
  isLikelyMobileDevice,
  normalizeReferralCode,
} from '../../referrals/referralStorage';

interface ReferralDashboardPanelProps {
  user: User | null;
  mode?: 'modal' | 'embed';
  siteReferralCode?: string;
  onOpenProjectRequest?: () => void;
}

function formatDatePtBr(ms: number): string {
  if (!ms || ms <= 0) return 'Agora';
  try {
    return new Date(ms).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    });
  } catch {
    return '—';
  }
}

function getStatusPillClass(status: ReferralRecord['status']): string {
  if (status === 'validada') {
    return 'border-emerald-300/80 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300';
  }
  if (status === 'briefing_enviado') {
    return 'border-sky-300/80 dark:border-sky-700/70 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300';
  }
  if (status === 'cancelada') {
    return 'border-rose-300/80 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300';
  }
  return 'border-amber-300/80 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300';
}

export function ReferralDashboardPanel({
  user,
  mode = 'modal',
  siteReferralCode,
  onOpenProjectRequest,
}: ReferralDashboardPanelProps) {
  const [economicParams, setEconomicParams] = useState<ReferralEconomicParams>(
    DEFAULT_REFERRAL_PARAMS,
  );
  const [profile, setProfile] = useState<ReferralProfileRecord | null>(null);
  const [profileLoading, setProfileLoading] = useState<boolean>(Boolean(user));
  const [receivedReferral, setReceivedReferral] = useState<ReferralRecord | null>(null);
  const [referralsSent, setReferralsSent] = useState<ReferralRecord[]>([]);
  const [ledger, setLedger] = useState<ReferralLedgerEntry[]>([]);
  const [hasSubmittedProject, setHasSubmittedProject] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [copiedLink, setCopiedLink] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualCodeInput, setManualCodeInput] = useState('');
  const [manualBusy, setManualBusy] = useState(false);
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);
  const [manualError, setManualError] = useState<string | null>(null);

  const ensureRequestedRef = useRef<string>('');
  const shareUrlInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsubConfig = subscribeContactPublicConfig((cfg) => {
      setEconomicParams(
        sanitizeReferralEconomicParams({
          referralEnabled: cfg.referralEnabled,
          siteBaseBrl: cfg.referralSiteBaseBrl ?? DEFAULT_CONTACT_PUBLIC_CONFIG.referralSiteBaseBrl,
          monthlyBaseBrl:
            cfg.referralMonthlyBaseBrl ?? DEFAULT_CONTACT_PUBLIC_CONFIG.referralMonthlyBaseBrl,
          freeMonthsCap:
            cfg.referralFreeMonthsCap ?? DEFAULT_CONTACT_PUBLIC_CONFIG.referralFreeMonthsCap,
          clientOverflowPct:
            cfg.referralClientOverflowPct ??
            DEFAULT_CONTACT_PUBLIC_CONFIG.referralClientOverflowPct,
          nonClientPct:
            cfg.referralNonClientPct ?? DEFAULT_CONTACT_PUBLIC_CONFIG.referralNonClientPct,
          referredBenefitText:
            cfg.referralReferredBenefitText ||
            DEFAULT_CONTACT_PUBLIC_CONFIG.referralReferredBenefitText,
        }),
      );
    });
    return () => unsubConfig();
  }, []);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      setProfileLoading(false);
      setReceivedReferral(null);
      setReferralsSent([]);
      setLedger([]);
      setHasSubmittedProject(false);
      setLoadError(null);
      ensureRequestedRef.current = '';
      return;
    }

    let cancelled = false;
    setProfileLoading(true);
    setLoadError(null);

    const unsubProfile = subscribeMyReferralProfile(
      user.uid,
      (nextProfile) => {
        if (cancelled) return;
        if (!nextProfile && ensureRequestedRef.current !== user.uid) {
          ensureRequestedRef.current = user.uid;
          void ensureUserReferralProfile(user)
            .then((created) => {
              if (!cancelled) {
                setProfile(created);
                setProfileLoading(false);
              }
            })
            .catch((err) => {
              if (!cancelled) {
                setProfileLoading(false);
                setLoadError(
                  formatFirestoreActionError(
                    err,
                    'Não foi possível inicializar seu perfil de indicações agora.',
                  ),
                );
              }
            });
          return;
        }
        setProfile(nextProfile);
        setProfileLoading(false);
      },
      (err) => {
        if (cancelled) return;
        setProfileLoading(false);
        setLoadError(
          formatFirestoreActionError(err, 'Não foi possível carregar seu perfil de indicações.'),
        );
      },
    );

    const unsubReceived = subscribeMyReceivedReferral(
      user.uid,
      (rec) => {
        if (!cancelled) setReceivedReferral(rec);
      },
      () => {
        if (!cancelled) setReceivedReferral(null);
      },
    );

    const unsubSent = subscribeReferralsByReferrer(
      user.uid,
      (rows) => {
        if (!cancelled) setReferralsSent(rows);
      },
      () => {
        if (!cancelled) setReferralsSent([]);
      },
    );

    const unsubLedger = subscribeMyReferralLedger(
      user.uid,
      (entries) => {
        if (!cancelled) setLedger(entries);
      },
      () => {
        if (!cancelled) setLedger([]);
      },
    );

    const unsubProjects = subscribeUserProjectRequests(
      user.uid,
      (items) => {
        if (!cancelled) {
          setHasSubmittedProject(items.some((item) => item.status !== 'rascunho'));
        }
      },
      () => {
        if (!cancelled) setHasSubmittedProject(false);
      },
    );

    return () => {
      cancelled = true;
      unsubProfile();
      unsubReceived();
      unsubSent();
      unsubLedger();
      unsubProjects();
    };
  }, [user]);

  const cleanSiteCode = normalizeReferralCode(siteReferralCode);
  const activeShareCode = profile?.myCode || cleanSiteCode;
  const senderDisplayName =
    profile?.ownerFirstName || user?.displayName || user?.email?.split('@')[0] || '';
  const isMobile = isLikelyMobileDevice();

  const shareUrl = useMemo(
    () => (activeShareCode ? buildMasterReferralUrl(activeShareCode) : ''),
    [activeShareCode],
  );
  const whatsappHref = useMemo(
    () =>
      activeShareCode
        ? buildWhatsappReferralHref(activeShareCode, senderDisplayName, undefined, isMobile)
        : '#',
    [activeShareCode, senderDisplayName, isMobile],
  );
  const telegramHref = useMemo(
    () => (activeShareCode ? buildTelegramReferralHref(activeShareCode, senderDisplayName) : '#'),
    [activeShareCode, senderDisplayName],
  );

  const canUseNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopyLink = useCallback(async () => {
    if (!shareUrl) return;
    setShareFeedback(null);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(shareUrl);
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2400);
        return;
      }
      throw new Error('Clipboard unavailable');
    } catch {
      if (shareUrlInputRef.current) {
        shareUrlInputRef.current.focus();
        shareUrlInputRef.current.select();
      }
      setShareFeedback('Link selecionado acima — copie com Ctrl+C ou toque em Copiar.');
    }
  }, [shareUrl]);

  const handleNativeShare = useCallback(async () => {
    if (!activeShareCode || !shareUrl || !canUseNativeShare) return;
    setShareFeedback(null);
    try {
      await navigator.share({
        title: 'Indicação de Site Profissional',
        text: buildReferralShareMessage(activeShareCode, senderDisplayName),
        url: shareUrl,
      });
    } catch {
      // User dismissed native share sheet
    }
  }, [activeShareCode, canUseNativeShare, senderDisplayName, shareUrl]);

  const handleRedeemManualCode = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!user) return;
      setManualError(null);
      setManualFeedback(null);
      const clean = normalizeReferralCode(manualCodeInput);
      if (!clean) {
        setManualError('Informe um código válido (4 a 20 letras/números).');
        return;
      }
      setManualBusy(true);
      try {
        const res = await redeemManualReferralCodeForUser({
          user,
          rawCode: clean,
        });
        if (res.bound) {
          setManualFeedback(
            `Código ${res.referrerCode} vinculado (${res.referrerFirstName})! Seu benefício bilateral está reservado.`,
          );
          setManualCodeInput('');
          setManualOpen(false);
          return;
        }
        if (res.reason === 'not_found') {
          setManualError('Código de indicação não encontrado. Confira com quem compartilhou.');
        } else if (res.reason === 'inactive') {
          setManualError('Este código de indicação não está mais ativo.');
        } else if (res.reason === 'self_referral') {
          setManualError('Não é permitido utilizar o seu próprio código de indicação.');
        } else if (res.reason === 'already_bound') {
          setManualError('Sua conta já possui uma indicação vinculada.');
        } else {
          setManualError('Código de indicação inválido.');
        }
      } catch (err) {
        setManualError(
          formatFirestoreActionError(err, 'Não foi possível aplicar este código agora.'),
        );
      } finally {
        setManualBusy(false);
      }
    },
    [manualCodeInput, user],
  );

  const isClient = Boolean(profile?.hasActiveSite || profile?.tierType === 'cliente');
  const freeMonthsCap = economicParams.freeMonthsCap;
  const freeMonthsBalance = Math.min(freeMonthsCap, profile?.freeMonthsBalance ?? 0);
  const tankIsFull = freeMonthsBalance >= freeMonthsCap;
  const remainingMonthsToFill = Math.max(0, freeMonthsCap - freeMonthsBalance);
  const siteBaseCents = Math.round(economicParams.siteBaseBrl * 100);
  const monthlyBaseCents = Math.round(economicParams.monthlyBaseBrl * 100);
  const clientOverflowCents = Math.round(
    economicParams.siteBaseBrl * (economicParams.clientOverflowPct / 100) * 100,
  );
  const nonClientCents = Math.round(
    economicParams.siteBaseBrl * (economicParams.nonClientPct / 100) * 100,
  );

  const attributedName =
    receivedReferral?.referrerFirstName || profile?.referredByFirstName || '';
  const attributedCode = receivedReferral?.referrerCode || profile?.referredByCode || '';
  const canRedeemManually =
    Boolean(user) &&
    !profileLoading &&
    !attributedCode &&
    !hasSubmittedProject &&
    economicParams.referralEnabled;

  const isEmbed = mode === 'embed';

  return (
    <div id="referral-dashboard-panel" className="space-y-5">
      {!economicParams.referralEnabled && (
        <div
          className={`rounded-xl border p-3.5 text-xs ${
            isEmbed
              ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
              : 'border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
          }`}
        >
          Novas atribuições estão temporariamente pausadas pela administração. Seu histórico e saldos já conquistados seguem preservados.
        </div>
      )}

      {loadError && (
        <p
          className={`text-xs font-medium rounded-lg p-3 border ${
            isEmbed
              ? 'border-red-500/35 bg-red-500/10 text-red-200'
              : 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50'
          }`}
        >
          {loadError}
        </p>
      )}

      {/* Share box (rendered for signed-in users OR pre-login in embed mode if siteReferralCode provided) */}
      {activeShareCode && (
        <section
          id="referral-share-section"
          className={`rounded-xl border p-4 sm:p-5 space-y-3.5 ${
            isEmbed
              ? 'border-emerald-500/30 bg-slate-950/75 text-slate-100'
              : 'border-emerald-300/80 dark:border-emerald-700/60 bg-emerald-50/70 dark:bg-emerald-950/25'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <Gift className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3
                  className={`text-sm font-bold ${
                    isEmbed ? 'text-white' : 'text-slate-900 dark:text-white'
                  }`}
                >
                  Seu link exclusivo de indicação
                </h3>
                <p
                  className={`text-xs ${
                    isEmbed ? 'text-slate-400' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  O código sai limpo da barra do navegador de quem clicar e fica salvo no aparelho por 90 dias.
                </p>
              </div>
            </div>
            <span
              id="ref-my-code-badge"
              className={`rounded-md border px-2.5 py-1 text-xs font-mono font-bold tracking-wider tabular-nums ${
                isEmbed
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-emerald-300 dark:border-emerald-700 bg-white dark:bg-[#0B1120] text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {activeShareCode}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              ref={shareUrlInputRef}
              id="ref-share-url-input"
              type="text"
              readOnly
              value={shareUrl}
              aria-label="Link exclusivo de indicação"
              onClick={(e) => e.currentTarget.select()}
              className={`flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-lg border ${
                isEmbed
                  ? 'border-slate-700 bg-slate-900 text-slate-200'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-800 dark:text-slate-200'
              }`}
            />
            <button
              type="button"
              id="ref-copy-link-btn"
              onClick={() => void handleCopyLink()}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer shrink-0 transition-colors ${
                copiedLink
                  ? 'border-emerald-500 bg-emerald-600 text-white'
                  : isEmbed
                    ? 'border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131C31] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedLink ? 'Link copiado!' : 'Copiar link'}</span>
            </button>
          </div>

          {shareFeedback && (
            <p className="text-[11px] font-medium text-amber-600 dark:text-amber-300">
              {shareFeedback}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-2 pt-0.5">
            <a
              id="ref-share-whatsapp-btn"
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg bg-[#128C7E] hover:bg-[#0E7468] text-white transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Indicar pelo WhatsApp</span>
            </a>

            <a
              id="ref-share-telegram-btn"
              href={telegramHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white transition-colors"
            >
              <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Indicar pelo Telegram</span>
            </a>

            {canUseNativeShare && (
              <button
                type="button"
                id="ref-share-native-btn"
                onClick={() => void handleNativeShare()}
                className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                  isEmbed
                    ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131C31] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Outros apps</span>
              </button>
            )}
          </div>
        </section>
      )}

      {user && profileLoading && (
        <div className="space-y-3">
          <div
            className={`h-24 rounded-xl animate-pulse ${
              isEmbed ? 'bg-slate-800/70' : 'bg-slate-100 dark:bg-slate-800/60'
            }`}
          />
          <div
            className={`h-28 rounded-xl animate-pulse ${
              isEmbed ? 'bg-slate-800/70' : 'bg-slate-100 dark:bg-slate-800/60'
            }`}
          />
        </div>
      )}

      {/* Attribution received banner (for referred user) */}
      {user && attributedCode && (
        <div
          id="ref-received-banner"
          className={`rounded-xl border p-4 space-y-2 ${
            isEmbed
              ? 'border-sky-500/35 bg-sky-500/10 text-slate-100'
              : 'border-sky-300/80 dark:border-sky-700/60 bg-sky-50/70 dark:bg-sky-950/25'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
              <Tag className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Indicado por {attributedName || 'Parceiro'} ({attributedCode})
              </span>
            </span>
            <span
              className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getStatusPillClass(
                receivedReferral?.status || 'vinculada',
              )}`}
            >
              {REFERRAL_STATUS_LABELS[receivedReferral?.status || 'vinculada']}
            </span>
          </div>
          <p
            className={`text-xs leading-relaxed ${
              isEmbed ? 'text-slate-300' : 'text-slate-700 dark:text-slate-200'
            }`}
          >
            <strong>Benefício reservado:</strong> {economicParams.referredBenefitText}
          </p>
        </div>
      )}

      {/* Manual referral code fallback (only before submitting first briefing and if not yet bound) */}
      {canRedeemManually && (
        <div
          className={`rounded-xl border p-3.5 space-y-2.5 ${
            isEmbed
              ? 'border-slate-800 bg-slate-950/60'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1120]'
          }`}
        >
          <button
            type="button"
            id="ref-manual-toggle-btn"
            onClick={() => {
              setManualOpen((v) => !v);
              setManualError(null);
            }}
            className="text-xs font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
          >
            {manualOpen ? 'Ocultar campo de código de indicação' : 'Tem código de indicação? Resgatar antes do briefing'}
          </button>

          {manualFeedback && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
              {manualFeedback}
            </p>
          )}

          {manualOpen && (
            <form onSubmit={(e) => void handleRedeemManualCode(e)} className="space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="manual-referral-code-input"
                  type="text"
                  maxLength={20}
                  value={manualCodeInput}
                  onChange={(e) => setManualCodeInput(e.target.value.toUpperCase())}
                  placeholder="Ex.: MARCELO9K2B"
                  className={`flex-1 px-3 py-2 text-xs font-mono uppercase rounded-lg border ${
                    isEmbed
                      ? 'border-slate-700 bg-slate-900 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]'
                  }`}
                />
                <button
                  type="submit"
                  id="manual-referral-submit-btn"
                  disabled={manualBusy}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {manualBusy ? 'Validando...' : 'Aplicar código'}
                </button>
              </div>
              {manualError && (
                <p className="text-xs text-red-600 dark:text-red-400 font-medium">{manualError}</p>
              )}
            </form>
          )}
        </div>
      )}

      {/* Economic Status Card: Cliente (0..6 Tank + 10%) vs Não-Cliente (5%) */}
      {user && profile && (
        <section
          id="ref-tier-card"
          className={`rounded-xl border p-4 sm:p-5 space-y-4 ${
            isEmbed
              ? 'border-slate-800 bg-slate-950/70 text-slate-100'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award
                className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <span
                id="ref-tier-badge"
                className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400"
              >
                {isClient
                  ? `Perfil: Cliente Ativo (Tanque ${freeMonthsCap} meses + ${economicParams.clientOverflowPct}%)`
                  : `Perfil: Parceiro Externo (${economicParams.nonClientPct}% por conversão)`}
              </span>
            </div>
            <span
              className={`text-[11px] tabular-nums font-medium ${
                isEmbed ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Base site {formatBrlFromCents(siteBaseCents)} · Plano {formatBrlFromCents(monthlyBaseCents)}/mês
            </span>
          </div>

          {isClient ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-bold">
                  Tanque de mensalidade grátis:{' '}
                  <span id="ref-tank-fraction" className="tabular-nums text-emerald-600 dark:text-emerald-400">
                    {freeMonthsBalance}/{freeMonthsCap} meses
                  </span>
                </p>
                <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                  Economia acumulada no tanque: {formatBrlFromCents(freeMonthsBalance * monthlyBaseCents)}
                </span>
              </div>

              {/* Segmented tank bar */}
              <div
                id="ref-tank-segments"
                className="grid gap-1.5"
                style={{ gridTemplateColumns: `repeat(${freeMonthsCap}, minmax(0, 1fr))` }}
                aria-label={`Progresso de meses grátis: ${freeMonthsBalance} de ${freeMonthsCap}`}
              >
                {Array.from({ length: freeMonthsCap }).map((_, idx) => {
                  const filled = idx < freeMonthsBalance;
                  return (
                    <div
                      key={idx}
                      data-filled={filled ? 'true' : 'false'}
                      className={`h-3 rounded-md border transition-colors ${
                        filled
                          ? 'border-emerald-500 bg-emerald-500'
                          : isEmbed
                            ? 'border-slate-700 bg-slate-900'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70'
                      }`}
                    />
                  );
                })}
              </div>

              {tankIsFull ? (
                <div
                  id="ref-overflow-active-banner"
                  className="rounded-lg border border-emerald-400/60 bg-emerald-500/15 px-3.5 py-2.5 text-xs space-y-1"
                >
                  <p className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Nível Máximo Ativo: {economicParams.clientOverflowPct}% por indicação validada ({formatBrlFromCents(clientOverflowCents)} na base {formatBrlFromCents(siteBaseCents)})
                    </span>
                  </p>
                  <p className={isEmbed ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'}>
                    Enquanto você mantiver os {freeMonthsCap}/{freeMonthsCap} meses cheios, cada nova conversão gera comissão em dinheiro. Se um mês grátis for consumido no ciclo mensal (caindo para {freeMonthsCap - 1}/{freeMonthsCap}), a próxima indicação recompõe os {freeMonthsCap} meses antes de reativar os {economicParams.clientOverflowPct}%.
                  </p>
                </div>
              ) : (
                <div
                  id="ref-tank-refill-note"
                  className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                    isEmbed
                      ? 'border-slate-700 bg-slate-900 text-slate-300'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131C31] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Falta{remainingMonthsToFill === 1 ? '' : 'm'}{' '}
                  <strong className="tabular-nums">{remainingMonthsToFill}</strong>{' '}
                  indicaç{remainingMonthsToFill === 1 ? 'ão' : 'ões'} validada{remainingMonthsToFill === 1 ? '' : 's'} para completar {freeMonthsCap}/{freeMonthsCap} meses grátis ({formatBrlFromCents(monthlyBaseCents)}/mês) e destravar{' '}
                  <strong>
                    {economicParams.clientOverflowPct}% ({formatBrlFromCents(clientOverflowCents)})
                  </strong>{' '}
                  por conversão.
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-sm font-bold">
                Você ganha{' '}
                <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {economicParams.nonClientPct}% ({formatBrlFromCents(nonClientCents)})
                </span>{' '}
                por cada indicação convertida
              </p>
              <p
                className={`text-xs leading-relaxed ${
                  isEmbed ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Calculado sobre a base de {formatBrlFromCents(siteBaseCents)} por site. Ao contratar e publicar o seu próprio site profissional conosco, sua conta evolui para Cliente Ativo: até {freeMonthsCap} meses grátis de acompanhamento ({formatBrlFromCents(monthlyBaseCents)}/mês) e {economicParams.clientOverflowPct}% quando mantiver o tanque cheio.
              </p>
            </div>
          )}

          {/* Totals strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
            <div
              className={`rounded-lg border px-3 py-2.5 ${
                isEmbed
                  ? 'border-slate-800 bg-slate-900/90'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#131C31]'
              }`}
            >
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Comissão a receber
              </span>
              <strong
                id="ref-pending-commission"
                className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
              >
                {formatBrlFromCents(profile.commissionPendingCents)}
              </strong>
            </div>

            <div
              className={`rounded-lg border px-3 py-2.5 ${
                isEmbed
                  ? 'border-slate-800 bg-slate-900/90'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#131C31]'
              }`}
            >
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Já liquidado / pago
              </span>
              <strong id="ref-paid-commission" className="text-sm font-bold tabular-nums">
                {formatBrlFromCents(profile.commissionPaidCents)}
              </strong>
            </div>

            <div
              className={`col-span-2 sm:col-span-1 rounded-lg border px-3 py-2.5 ${
                isEmbed
                  ? 'border-slate-800 bg-slate-900/90'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#131C31]'
              }`}
            >
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Meses ganhos / usados
              </span>
              <strong className="text-sm font-bold tabular-nums">
                {profile.freeMonthsEarnedTotal} / {profile.freeMonthsConsumedTotal}
              </strong>
            </div>
          </div>
        </section>
      )}

      {/* Referred contacts list */}
      {user && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Suas indicações ({referralsSent.length})</span>
            </h4>
          </div>

          {referralsSent.length === 0 ? (
            <div
              className={`rounded-xl border p-4 text-xs ${
                isEmbed
                  ? 'border-slate-800 bg-slate-950/60 text-slate-400'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] text-slate-500 dark:text-slate-400'
              }`}
            >
              Nenhuma indicação registrada ainda. Envie seu link acima pelo WhatsApp ou Telegram para começar a acompanhar aqui em tempo real.
            </div>
          ) : (
            <div className="space-y-2">
              {referralsSent.map((item) => (
                <div
                  key={item.referredUid}
                  className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                    isEmbed
                      ? 'border-slate-800 bg-slate-950/60'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-bold truncate">
                      {item.referredFirstName}
                      {item.referredEmailHint ? ` · ${item.referredEmailHint}` : ''}
                    </p>
                    <p
                      className={`text-[11px] tabular-nums ${
                        isEmbed ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatDatePtBr(item.createdAtMs)}
                      {item.linkedRequestCode ? ` · Briefing ${item.linkedRequestCode}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.status === 'validada' && (
                      <span className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {item.rewardKindGranted === 'free_month'
                          ? '+1 mês grátis'
                          : `+${formatBrlFromCents(item.rewardValueCents)}`}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getStatusPillClass(
                        item.status,
                      )}`}
                    >
                      {REFERRAL_STATUS_LABELS[item.status]}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Ledger history */}
      {user && ledger.length > 0 && (
        <section className="space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Extrato de movimentações ({ledger.length})</span>
          </h4>
          <div className="space-y-2">
            {ledger.slice(0, 12).map((entry) => (
              <div
                key={entry.id}
                className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                  isEmbed
                    ? 'border-slate-800 bg-slate-950/60'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2
                      className="w-3.5 h-3.5 text-emerald-500 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">{REFERRAL_LEDGER_LABELS[entry.type]}</span>
                  </p>
                  {entry.note && (
                    <p
                      className={`text-[11px] mt-0.5 line-clamp-2 ${
                        isEmbed ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {entry.note}
                    </p>
                  )}
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  {entry.monthsDelta !== 0 ? (
                    <span
                      className={`font-bold ${
                        entry.monthsDelta > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {entry.monthsDelta > 0 ? `+${entry.monthsDelta}` : entry.monthsDelta} mês
                    </span>
                  ) : (
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {formatBrlFromCents(entry.amountCents)}
                    </span>
                  )}
                  <span
                    className={`block text-[10px] ${
                      isEmbed ? 'text-slate-500' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {formatDatePtBr(entry.createdAtMs)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Optional CTA to open Briefing from Modal */}
      {user && onOpenProjectRequest && (
        <div className="rounded-xl border border-emerald-300/80 dark:border-emerald-700/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Solicitar criação do meu site
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Preencha o briefing guiado em 6 etapas com rascunho na nuvem e acompanhe entrega e revisão.
              </p>
            </div>
          </div>
          <button
            type="button"
            id="settings-open-project-request-btn"
            onClick={() => onOpenProjectRequest()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 cursor-pointer shrink-0"
          >
            <span>Solicitar meu site</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
