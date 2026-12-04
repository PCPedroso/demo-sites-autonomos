import React, { useState } from 'react';
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import type { AuthorizedAdminRecord } from '../../analytics/metrics';
import {
  addAuthorizedAdmin,
  removeAuthorizedAdmin,
  toggleAuthorizedAdminActive,
} from '../../firebase/client';
import { formatFirestoreActionError } from '../../firebase/errors';

interface AdminsTabProps {
  admins: AuthorizedAdminRecord[];
  initialError?: string | null;
}

const SURFACE_CARD =
  'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31]';
const INPUT_BASE =
  'w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8]/70 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-[#10B981]';
const SECONDARY_BTN =
  'px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#1A2540] text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer';
const PRIMARY_BTN =
  'w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 transition-opacity disabled:opacity-45 cursor-pointer';

export function AdminsTab({ admins, initialError = null }: AdminsTabProps) {
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminLabel, setNewAdminLabel] = useState('');
  const [adminActionError, setAdminActionError] = useState<string | null>(initialError);
  const [savingAdmin, setSavingAdmin] = useState(false);

  const displayedError = adminActionError || initialError;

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
        formatFirestoreActionError(error, 'Não foi possível adicionar este e-mail.'),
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
        formatFirestoreActionError(
          error,
          'Não foi possível atualizar o status deste administrador.',
        ),
      );
    }
  };

  const handleRemoveAdmin = async (email: string) => {
    setAdminActionError(null);
    try {
      await removeAuthorizedAdmin(email);
    } catch (error) {
      setAdminActionError(
        formatFirestoreActionError(error, 'Não foi possível remover este administrador.'),
      );
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
      <section className={`${SURFACE_CARD} lg:col-span-2 p-5 sm:p-6 space-y-4`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-[#F1F5F9]">
              Contas Google Autorizadas
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
              Apenas os e-mails listados e ativos abaixo podem acessar este painel administrativo.
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-md text-xs font-mono font-semibold tabular-nums bg-slate-100 dark:bg-[#1A2540] text-slate-700 dark:text-[#F1F5F9] border border-slate-200 dark:border-slate-700">
            {admins.length} {admins.length === 1 ? 'conta' : 'contas'}
          </span>
        </div>

        <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0F172A] px-4">
          {admins.map((admin) => {
            const statusText = admin.isBootstrapped
              ? 'Principal protegido'
              : admin.active
                ? 'Acesso ativo'
                : 'Acesso pausado';
            const statusBadgeClass = admin.isBootstrapped
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/30'
              : admin.active
                ? 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-[#00354A] dark:text-[#C4E7FF] dark:border-[#38BDF8]/30'
                : 'bg-amber-100 text-amber-900 border-amber-200 dark:bg-[#472A00] dark:text-[#FFDDB8] dark:border-[#F59E0B]/30';

            return (
              <div
                key={admin.email}
                className="py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9] truncate">
                    {admin.email}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#94A3B8]">
                    <span>{admin.label || 'Administrador'}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${statusBadgeClass}`}
                    >
                      {statusText}
                    </span>
                  </div>
                </div>

                {!admin.isBootstrapped ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleAdminActive(admin.email, !admin.active)
                      }
                      className={SECONDARY_BTN}
                    >
                      {admin.active ? 'Pausar' : 'Reativar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveAdmin(admin.email)}
                      className="p-2 rounded-lg border border-red-200 dark:border-[#EF4444]/40 bg-red-50/70 dark:bg-[#68000A]/40 text-red-700 dark:text-[#FFDAD7] hover:bg-red-100 dark:hover:bg-[#68000A] transition-colors cursor-pointer"
                      aria-label={`Remover ${admin.email}`}
                      title="Remover e-mail"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/30">
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Principal protegido</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className={`${SURFACE_CARD} p-5 sm:p-6 space-y-4 h-fit`}>
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-[#F1F5F9]">
            Autorizar Novo E-mail Google
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            Libere o acesso ao painel para outro colaborador ou conta sua.
          </p>
        </div>

        <form onSubmit={(e) => void handleAddAdmin(e)} className="space-y-3.5">
          <div>
            <label
              htmlFor="admin-email-input"
              className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1.5"
            >
              E-mail Google
            </label>
            <input
              id="admin-email-input"
              type="email"
              required
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              placeholder="exemplo@gmail.com"
              className={INPUT_BASE}
            />
          </div>

          <div>
            <label
              htmlFor="admin-label-input"
              className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1.5"
            >
              Identificação (opcional)
            </label>
            <input
              id="admin-label-input"
              type="text"
              maxLength={80}
              value={newAdminLabel}
              onChange={(e) => setNewAdminLabel(e.target.value)}
              placeholder="Ex.: Marketing, Sócio"
              className={INPUT_BASE}
            />
          </div>

          {displayedError && (
            <p className="text-xs font-medium text-red-700 dark:text-[#FFDAD7] rounded-lg border border-red-200 dark:border-[#EF4444]/40 bg-red-50 dark:bg-[#68000A]/50 px-3 py-2">
              {displayedError}
            </p>
          )}

          <button type="submit" disabled={savingAdmin} className={PRIMARY_BTN}>
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>{savingAdmin ? 'Salvando...' : 'Autorizar e-mail'}</span>
          </button>
        </form>

        <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] leading-relaxed pt-3 border-t border-slate-200/80 dark:border-slate-800">
          Dica de segurança: revise periodicamente esta lista e as regras do Firestore antes de compartilhar o acesso administrativo com mais pessoas.
        </p>
      </section>
    </div>
  );
}

