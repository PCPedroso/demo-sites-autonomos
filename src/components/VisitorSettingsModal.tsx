import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Eye,
  FileText,
  Gift,
  Lock,
  LogOut,
  Monitor,
  Moon,
  QrCode,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Type,
  UserCheck,
  X,
} from 'lucide-react';
import {
  PROFESSION_LABELS,
  VALID_PROFESSIONS,
} from '../analytics/metrics';
import { formatGoogleSignInError, signInWithGoogle, signOutVisitor } from '../firebase/client';
import type { SettingsTabKey } from '../analytics/telemetry';
import {
  DEFAULT_EMBLEM_OPACITY,
  FONT_SCALE_LABELS,
  HERO_FX_LABELS,
  type ColorModePreference,
  type DefaultProfessionChoice,
  type FontScaleMode,
  type HeroFxMode,
  type VisitorPreferences,
} from '../preferences/visitorPreferences';
import { PixSetupWizard } from './pix/PixSetupWizard';
import { ReferralDashboardPanel } from './referrals/ReferralDashboardPanel';

interface VisitorSettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTabKey;
  user: User | null;
  authChecking: boolean;
  preferences: VisitorPreferences;
  onUpdatePreferences: (patch: Partial<VisitorPreferences>) => void;
  onResetPreferences: () => void;
  onOpenProjectRequest?: () => void;
  onOpenSupport?: () => void;
  onClose: () => void;
}

const FX_MODES = ['hibrido', 'constelacao', 'grade3d', 'aurora'] as const;
const FONT_SCALES = ['normal', 'confortavel', 'ampliado'] as const;
const OPACITY_PRESETS = [25, 50, 75] as const;

function getInitials(name: string | null | undefined, email: string | null | undefined): string {
  const source = (name || email || 'V').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function VisitorSettingsModal({
  isOpen,
  initialTab = 'preferences',
  user,
  authChecking,
  preferences,
  onUpdatePreferences,
  onResetPreferences,
  onOpenProjectRequest,
  onOpenSupport,
  onClose,
}: VisitorSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabKey>(initialTab);
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setAuthError(null);
    setStatusFeedback(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, initialTab, onClose]);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
      setStatusFeedback('Conta Google conectada. Suas preferências e indicações estão liberadas.');
    } catch (error) {
      setAuthError(formatGoogleSignInError(error));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthError(null);
    setSigningOut(true);
    try {
      await signOutVisitor();
      setStatusFeedback('Você saiu da conta. A página voltou às configurações padrão.');
    } catch {
      setAuthError('Não foi possível encerrar a sessão agora.');
    } finally {
      setSigningOut(false);
    }
  }, []);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      id="visitor-settings-overlay"
      className="fixed inset-0 z-[93] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="visitor-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92svh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] text-slate-900 dark:text-slate-100 shadow-2xl">
        <div className="sticky top-0 z-10 px-5 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#131C31]/95 backdrop-blur-xs space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#1A2540] text-slate-900 dark:text-emerald-400 flex items-center justify-center shrink-0">
                {activeTab === 'referral' ? (
                  <Gift className="w-5 h-5" aria-hidden="true" />
                ) : activeTab === 'pix' ? (
                  <QrCode className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <h2 id="visitor-settings-title" className="text-lg font-bold tracking-tight">
                  Preferências e Conta Google
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeTab === 'referral'
                    ? 'Acompanhe indicações, meses grátis e links de compartilhamento.'
                    : activeTab === 'pix'
                      ? 'Configure sua conta para receber pagamentos Pix direto dos seus clientes.'
                      : 'Ajuste a visualização da demonstração — salvo automaticamente no cache deste navegador.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar preferências"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Seções de Preferências e Conta"
            className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0B1120]"
          >
            <button
              type="button"
              role="tab"
              id="settings-tab-referral"
              aria-selected={activeTab === 'referral'}
              onClick={() => setActiveTab('referral')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                activeTab === 'referral'
                  ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-emerald-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Gift className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Indicações</span>
            </button>

            <button
              type="button"
              role="tab"
              id="settings-tab-pix"
              aria-selected={activeTab === 'pix'}
              onClick={() => setActiveTab('pix')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                activeTab === 'pix'
                  ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-emerald-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Receba por Pix</span>
            </button>

            <button
              type="button"
              role="tab"
              id="settings-tab-preferences"
              aria-selected={activeTab === 'preferences'}
              onClick={() => setActiveTab('preferences')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                activeTab === 'preferences'
                  ? 'bg-white dark:bg-[#1A2540] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Preferências</span>
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          {authError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg p-3">
              {authError}
            </p>
          )}

          {statusFeedback && !authError && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-lg p-3">
              {statusFeedback}
            </p>
          )}

          {authChecking ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Verificando sessão Google...
            </div>
          ) : !user ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold">
                      Entre com sua conta Google para personalizar
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Ao conectar sua conta Google, você libera esta área de ajustes pessoais. Nesta primeira etapa, todas as configurações ficam guardadas no cache local deste navegador para a sua conta.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  id="visitor-google-signin-btn"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={signingIn}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                    />
                  </svg>
                  <span>{signingIn ? 'Conectando...' : 'Entrar com conta Google'}</span>
                </button>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  O que você poderá ajustar após entrar
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-start gap-2.5">
                    <Eye className="w-4 h-4 text-slate-500 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <strong className="block text-slate-900 dark:text-slate-100">Transparência do ícone</strong>
                      <span className="text-slate-500 dark:text-slate-400">
                        Ajuste fino da marca d&apos;água central da capa (padrão {DEFAULT_EMBLEM_OPACITY}%).
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-start gap-2.5">
                    <Sparkles className="w-4 h-4 text-slate-500 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <strong className="block text-slate-900 dark:text-slate-100">Fundo e animações</strong>
                      <span className="text-slate-500 dark:text-slate-400">
                        Escolha entre Híbrido, Constelação, Grade 3D, Aurora ou movimento reduzido.
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-start gap-2.5">
                    <Type className="w-4 h-4 text-slate-500 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <strong className="block text-slate-900 dark:text-slate-100">Leitura e aparência</strong>
                      <span className="text-slate-500 dark:text-slate-400">
                        Tema claro/escuro e tamanho de fonte confortável ou ampliado.
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-start gap-2.5">
                    <UserCheck className="w-4 h-4 text-slate-500 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <strong className="block text-slate-900 dark:text-slate-100">Profissão e contato ágil</strong>
                      <span className="text-slate-500 dark:text-slate-400">
                        Fixe sua área favorita e preencha seu nome e e-mail ao enviar mensagens.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Connected Google visitor bar */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt=""
                      width={40}
                      height={40}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 font-bold text-sm flex items-center justify-center shrink-0">
                      {getInitials(user.displayName, user.email)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">
                      {user.displayName || 'Visitante conectado'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {user.email} · Salvo no cache local
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  id="visitor-google-signout-btn"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{signingOut ? 'Saindo...' : 'Sair da conta'}</span>
                </button>
              </div>

              {activeTab === 'referral' ? (
                <ReferralDashboardPanel
                  user={user}
                  mode="modal"
                  onOpenProjectRequest={onOpenProjectRequest}
                />
              ) : activeTab === 'pix' ? (
                <PixSetupWizard user={user} onOpenSupport={onOpenSupport} />
              ) : (
                <>
                  {onOpenProjectRequest && (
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

                  {/* Section 1: Hero & Visual */}
                  <section className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Capa e Plano de Fundo</span>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="pref-emblem-opacity" className="text-sm font-semibold">
                      Transparência do ícone central na capa
                    </label>
                    <span
                      id="pref-emblem-opacity-value"
                      className="text-xs font-bold tabular-nums px-2 py-0.5 rounded bg-slate-100 dark:bg-[#1A2540] text-slate-900 dark:text-emerald-400"
                    >
                      {preferences.emblemOpacity}% ({(preferences.emblemOpacity / 100).toFixed(2)})
                    </span>
                  </div>

                  <input
                    id="pref-emblem-opacity"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={preferences.emblemOpacity}
                    onChange={(e) =>
                      onUpdatePreferences({ emblemOpacity: Number(e.target.value) })
                    }
                    className="w-full accent-slate-900 dark:accent-emerald-400 cursor-pointer"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      Padrão recomendado: {DEFAULT_EMBLEM_OPACITY}%
                    </span>
                    <div className="flex items-center gap-1.5">
                      {OPACITY_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => onUpdatePreferences({ emblemOpacity: preset })}
                          className={`px-2.5 py-1 rounded border text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                            preferences.emblemOpacity === preset
                              ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {preset}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <span className="block text-sm font-semibold">
                    Efeito animado da capa
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {FX_MODES.map((mode: HeroFxMode) => {
                      const active = preferences.heroFxMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onUpdatePreferences({ heroFxMode: mode })}
                          className={`px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                            active
                              ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {HERO_FX_LABELS[mode]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Section 2: Appearance & Readability */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Aparência e Conforto de Leitura</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                    <span className="block text-sm font-semibold">Modo de cor</span>
                    <div className="grid grid-cols-2 gap-2">
                      {(['dark', 'light'] as ColorModePreference[]).map((mode) => {
                        const active = preferences.colorMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onUpdatePreferences({ colorMode: mode })}
                            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                              active
                                ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {mode === 'dark' ? (
                              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{mode === 'dark' ? 'Escuro' : 'Claro'}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                    <label htmlFor="pref-font-scale" className="block text-sm font-semibold">
                      Tamanho dos textos
                    </label>
                    <select
                      id="pref-font-scale"
                      value={preferences.fontScale}
                      onChange={(e) =>
                        onUpdatePreferences({ fontScale: e.target.value as FontScaleMode })
                      }
                      className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                    >
                      {FONT_SCALES.map((scale) => (
                        <option key={scale} value={scale}>
                          {FONT_SCALE_LABELS[scale]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <span className="block text-sm font-semibold">Reduzir animações da página</span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      Pausa partículas de fundo e movimentos contínuos para uma leitura mais estática.
                    </span>
                  </div>
                  <input
                    id="pref-reduced-motion"
                    type="checkbox"
                    checked={preferences.reducedMotion}
                    onChange={(e) =>
                      onUpdatePreferences({ reducedMotion: e.target.checked })
                    }
                    className="w-4 h-4 accent-slate-900 dark:accent-emerald-400 shrink-0 cursor-pointer"
                  />
                </label>
              </section>

              {/* Section 3: Navigation & Direct Contact */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Navegação e Atendimento</span>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                  <label htmlFor="pref-default-profession" className="block text-sm font-semibold">
                    Área profissional favorita ao abrir o site
                  </label>
                  <select
                    id="pref-default-profession"
                    value={preferences.defaultProfession}
                    onChange={(e) =>
                      onUpdatePreferences({
                        defaultProfession: e.target.value as DefaultProfessionChoice,
                      })
                    }
                    className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  >
                    <option value="ask">Sempre perguntar (tela inicial com 8 áreas)</option>
                    {VALID_PROFESSIONS.map((prof) => (
                      <option key={prof} value={prof}>
                        {PROFESSION_LABELS[prof]}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <span className="block text-sm font-semibold">Exibir barra flutuante de contato</span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      Mostra o botão fixo no rodapé ao rolar a demonstração.
                    </span>
                  </div>
                  <input
                    id="pref-show-sticky"
                    type="checkbox"
                    checked={preferences.showStickyCta}
                    onChange={(e) =>
                      onUpdatePreferences({ showStickyCta: e.target.checked })
                    }
                    className="w-4 h-4 accent-slate-900 dark:accent-emerald-400 shrink-0 cursor-pointer"
                  />
                </label>

                <label className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <span className="block text-sm font-semibold">
                      Preencher nome e e-mail no contato direto
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      Aproveita os dados da sua conta Google para agilizar o formulário de atendimento.
                    </span>
                  </div>
                  <input
                    id="pref-autofill-contact"
                    type="checkbox"
                    checked={preferences.autofillContact}
                    onChange={(e) =>
                      onUpdatePreferences({ autofillContact: e.target.checked })
                    }
                    className="w-4 h-4 accent-slate-900 dark:accent-emerald-400 shrink-0 cursor-pointer"
                  />
                </label>
              </section>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  id="pref-reset-btn"
                  onClick={() => {
                    onResetPreferences();
                    setStatusFeedback('Preferências restauradas para o padrão (50%).');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Restaurar padrões</span>
                </button>

                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 cursor-pointer"
                  >
                    Concluir
                  </button>
                </div>
              </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
