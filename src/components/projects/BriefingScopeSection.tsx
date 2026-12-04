import React from 'react';
import { PACKAGE_LABELS, type PackageInterest } from '../../analytics/metrics';
import {
  EXTRA_FEATURE_KEYS,
  EXTRA_FEATURE_LABELS,
  type ProjectBriefingInput,
} from '../../projects/projectBriefing';
import { PACKAGE_INTEREST_CHOICES } from './projectFormConstants';

interface BriefingScopeSectionProps {
  draft: ProjectBriefingInput;
  setDraft: React.Dispatch<React.SetStateAction<ProjectBriefingInput>>;
  variant: 'admin' | 'client';
}

export function BriefingScopeSection({
  draft,
  setDraft,
  variant,
}: BriefingScopeSectionProps) {
  const isAdmin = variant === 'admin';
  const ids = isAdmin
    ? { pkg: 'adm-pkg', notes: 'adm-notes' }
    : { pkg: 'cli-pkg', notes: 'cli-notes' };
  const labelClass =
    'block text-xs font-medium text-slate-600 dark:text-[#94A3B8]';
  const controlClass = `w-full px-3 py-2 ${
    isAdmin ? 'text-xs' : 'text-sm'
  } rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#131C31] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-[#10B981]/40 focus:border-emerald-600 dark:focus:border-[#10B981] transition-colors`;

  return (
    <div className={isAdmin ? 'space-y-3.5' : 'space-y-4'}>
      <div className="space-y-1.5">
        <label htmlFor={ids.pkg} className={labelClass}>
          {isAdmin ? 'Pacote' : 'Estrutura base desejada'}
        </label>
        <select
          id={ids.pkg}
          value={draft.packageInterest}
          onChange={(e) =>
            setDraft((p) => ({
              ...p,
              packageInterest: e.target.value as PackageInterest,
            }))
          }
          className={controlClass}
        >
          {PACKAGE_INTEREST_CHOICES.map((k) => (
            <option key={k} value={k}>
              {PACKAGE_LABELS[k]}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        {!isAdmin && (
          <span className={labelClass}>
            Recursos adicionais para orçamento (opcional)
          </span>
        )}
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${isAdmin ? 'gap-2' : 'gap-2.5'}`}>
          {EXTRA_FEATURE_KEYS.map((key) => {
            const checked = draft.extraFeatures.includes(key);
            return (
              <label
                key={key}
                className={`flex items-center gap-2 text-xs rounded-lg border p-2.5 cursor-pointer transition-colors ${
                  checked
                    ? 'border-emerald-600/50 dark:border-[#10B981]/50 bg-emerald-50/70 dark:bg-[#003824]/40 text-slate-900 dark:text-[#F1F5F9]'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] text-slate-700 dark:text-[#94A3B8] hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      extraFeatures: e.target.checked
                        ? [...p.extraFeatures, key]
                        : p.extraFeatures.filter((item) => item !== key),
                    }))
                  }
                  className="rounded border-slate-300 dark:border-slate-700 accent-emerald-600 dark:accent-[#10B981]"
                />
                <span>{EXTRA_FEATURE_LABELS[key]}</span>
              </label>
            );
          })}
        </div>
      </div>

      <label
        className={
          isAdmin
            ? 'flex items-center gap-2 text-xs text-slate-700 dark:text-[#F1F5F9] cursor-pointer'
            : 'flex items-center gap-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] text-slate-700 dark:text-[#F1F5F9] p-3 cursor-pointer'
        }
      >
        <input
          type="checkbox"
          checked={draft.acceptFooterCredit}
          onChange={(e) =>
            setDraft((p) => ({ ...p, acceptFooterCredit: e.target.checked }))
          }
          className="rounded border-slate-300 dark:border-slate-700 accent-emerald-600 dark:accent-[#10B981]"
        />
        <span>
          {isAdmin
            ? 'Crédito discreto no rodapé para Aplicação Mestre'
            : 'Manter crédito discreto de desenvolvimento no rodapé (recomendado)'}
        </span>
      </label>

      <div className="space-y-1.5">
        <label htmlFor={ids.notes} className={labelClass}>
          {isAdmin
            ? 'Observações adicionais'
            : 'Observações adicionais ou referências visuais'}
        </label>
        <textarea
          id={ids.notes}
          rows={3}
          maxLength={1000}
          value={draft.additionalNotes}
          onChange={(e) => setDraft((p) => ({ ...p, additionalNotes: e.target.value }))}
          placeholder={
            isAdmin
              ? 'Notas internas ou referências visuais...'
              : 'Algum detalhe especial do seu atendimento, prazo ou referência?'
          }
          className={controlClass}
        />
      </div>
    </div>
  );
}
