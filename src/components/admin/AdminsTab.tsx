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
                    onClick={() =>
                      void handleToggleAdminActive(admin.email, !admin.active)
                    }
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
            <label
              htmlFor="admin-email-input"
              className="block text-xs font-semibold mb-1"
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
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
            />
          </div>

          <div>
            <label
              htmlFor="admin-label-input"
              className="block text-xs font-semibold mb-1"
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
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
            />
          </div>

          {displayedError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">
              {displayedError}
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
  );
}
