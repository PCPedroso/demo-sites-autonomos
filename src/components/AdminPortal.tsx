import React, { Suspense, useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowLeft, Lock, LogOut, ShieldAlert } from 'lucide-react';
import {
  signInWithGoogle,
  signOutAdmin,
  subscribeAuthState,
  verifyAdminAuthorization,
} from '../firebase/client';
import { ErrorBoundary } from './ErrorBoundary';

const AdminDashboard = React.lazy(() => import('./AdminDashboard'));

interface AdminPortalProps {
  isOpen: boolean;
  onClose: () => void;
}

type AuthGateStatus = 'checking' | 'signed_out' | 'verifying_admin' | 'authorized' | 'unauthorized';

export function AdminPortal({ isOpen, onClose }: AdminPortalProps) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthGateStatus>('checking');
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeAuthState((nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setStatus('signed_out');
        return;
      }
      setStatus('verifying_admin');
      void verifyAdminAuthorization(nextUser)
        .then((allowed) => {
          setStatus(allowed ? 'authorized' : 'unauthorized');
        })
        .catch(() => {
          setStatus('unauthorized');
        });
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && status !== 'authorized') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, status]);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('A janela de login do Google foi fechada antes de concluir.');
      } else if (msg.includes('popup-blocked')) {
        setAuthError('O navegador bloqueou a janela de login. Permita popups e tente novamente.');
      } else {
        setAuthError('Não foi possível entrar com a conta Google agora. Tente novamente.');
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  if (!isOpen) {
    return null;
  }

  if (status === 'authorized' && user) {
    return (
      <div
        id="admin-portal-overlay"
        className="fixed inset-0 z-[95] overflow-y-auto bg-slate-50 dark:bg-[#0B1120]"
        role="dialog"
        aria-modal="true"
        aria-label="Painel Administrativo"
      >
        <ErrorBoundary onClose={onClose}>
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center p-6 text-sm text-slate-600 dark:text-slate-300">
                Carregando painel administrativo...
              </div>
            }
          >
            <AdminDashboard user={user} onClose={onClose} />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  return (
    <div
      id="admin-portal-overlay"
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] text-slate-900 dark:text-slate-100 p-6 sm:p-7 shadow-xl space-y-5">
        {status === 'checking' || status === 'verifying_admin' ? (
          <div className="py-6 text-center space-y-2">
            <p className="text-sm font-semibold">Verificando acesso administrativo...</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aguarde um instante.
            </p>
          </div>
        ) : status === 'unauthorized' && user ? (
          <>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="admin-login-title" className="text-lg font-bold">
                  Acesso restrito
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  A conta <strong className="font-semibold">{user.email}</strong> não está na lista de e-mails autorizados para este painel.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={signingIn}
                className="px-4 py-2.5 text-sm font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 cursor-pointer"
              >
                Trocar conta Google
              </button>
              <button
                type="button"
                onClick={() => void signOutAdmin()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Sair</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Voltar para a demonstração</span>
            </button>
          </>
        ) : (
          <>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#1A2540] text-slate-900 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="admin-login-title" className="text-lg font-bold">
                  Área Administrativa
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  Entre com uma conta Google autorizada para visualizar acessos diários, profissões mais vistas, origens de link e mensagens recebidas.
                </p>
              </div>
            </div>

            {authError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg p-3">
                {authError}
              </p>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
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

              <button
                type="button"
                onClick={onClose}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Voltar ao site</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
