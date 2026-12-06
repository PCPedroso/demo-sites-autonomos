import React, { useCallback, useState } from 'react';
import type { User } from 'firebase/auth';
import { Gift, Lock, LogOut, QrCode, Sparkles } from 'lucide-react';
import { formatGoogleSignInError, signInWithGoogle, signOutVisitor } from '../firebase/client';
import { normalizeReferralCode } from '../referrals/referralStorage';
import { PixSetupWizard } from './pix/PixSetupWizard';
import { ReferralDashboardPanel } from './referrals/ReferralDashboardPanel';

interface PartnerPortalEmbedProps {
  user: User | null;
  authChecking: boolean;
  siteReferralCode?: string;
}

export function PartnerPortalEmbed({
  user,
  authChecking,
  siteReferralCode,
}: PartnerPortalEmbedProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [embedTab, setEmbedTab] = useState<'referral' | 'pix'>('referral');

  const cleanSiteCode = normalizeReferralCode(siteReferralCode);

  const handleSignIn = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatGoogleSignInError(err));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthError(null);
    setSigningOut(true);
    try {
      await signOutVisitor();
    } finally {
      setSigningOut(false);
    }
  }, []);

  return (
    <div
      id="partner-embed-portal"
      className="fixed inset-0 z-[100] overflow-y-auto bg-slate-950 text-slate-100 p-4 sm:p-6 flex items-start justify-center"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900/95 shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-slate-950/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Gift className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                Portal do Parceiro · Aplicação Mestre
              </p>
              <h1 className="text-base font-bold text-white truncate">
                Programa de Indicação e Benefícios
              </h1>
            </div>
          </div>
          {cleanSiteCode && (
            <span className="shrink-0 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-mono text-sky-300">
              {cleanSiteCode}
            </span>
          )}
        </div>

        <div className="p-5 space-y-5">
          {authChecking ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center text-sm text-slate-400">
              Verificando sua conta Google na Aplicação Mestre...
            </div>
          ) : !user ? (
            <div className="space-y-4">
              {cleanSiteCode && (
                <ReferralDashboardPanel
                  user={null}
                  mode="embed"
                  siteReferralCode={cleanSiteCode}
                />
              )}

              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-300">
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-white">
                      Conecte sua conta Google para consultar seu saldo e indicados
                    </h2>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      Os dados de indicados, medidor de meses grátis (0 a 6 meses), faixa de 10% ou 5% e extrato financeiro residem exclusivamente na Aplicação Mestre com segurança.
                    </p>
                  </div>
                </div>

                {authError && (
                  <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                    {authError}
                  </div>
                )}

                <button
                  type="button"
                  id="partner-embed-google-signin-btn"
                  onClick={() => void handleSignIn()}
                  disabled={signingIn}
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>{signingIn ? 'Conectando...' : 'Entrar com Google'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">
                    {user.displayName || user.email}
                  </p>
                  <p className="text-xs text-slate-300 truncate">{user.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{signingOut ? 'Saindo...' : 'Sair'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-950 p-1 border border-slate-800">
                <button
                  type="button"
                  id="partner-tab-referral"
                  onClick={() => setEmbedTab('referral')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    embedTab === 'referral'
                      ? 'bg-slate-800 text-emerald-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Programa de Indicação</span>
                </button>
                <button
                  type="button"
                  id="partner-tab-pix"
                  onClick={() => setEmbedTab('pix')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    embedTab === 'pix'
                      ? 'bg-slate-800 text-emerald-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Receba por Pix</span>
                </button>
              </div>

              {embedTab === 'referral' ? (
                <ReferralDashboardPanel
                  user={user}
                  mode="embed"
                  siteReferralCode={cleanSiteCode}
                />
              ) : (
                <PixSetupWizard user={user} />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
