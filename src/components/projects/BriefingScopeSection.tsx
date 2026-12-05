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

  return (
    <div className={isAdmin ? 'space-y-3' : 'space-y-4'}>
      <div className={isAdmin ? 'space-y-1' : 'space-y-1.5'}>
        <label htmlFor={ids.pkg} className="block text-xs font-semibold">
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
          className={`w-full ${
            isAdmin ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
          } rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]`}
        >
          {PACKAGE_INTEREST_CHOICES.map((k) => (
            <option key={k} value={k}>
              {PACKAGE_LABELS[k]}
            </option>
          ))}
        </select>
      </div>

      {isAdmin ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {EXTRA_FEATURE_KEYS.map((key) => (
            <label
              key={key}
              className="flex items-center gap-2 text-xs rounded border border-slate-200 dark:border-slate-800 p-2 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={draft.extraFeatures.includes(key)}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    extraFeatures: e.target.checked
                      ? [...p.extraFeatures, key]
                      : p.extraFeatures.filter((item) => item !== key),
                  }))
                }
              />
              <span>{EXTRA_FEATURE_LABELS[key]}</span>
            </label>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          <span className="block text-xs font-semibold">
            Recursos adicionais para orçamento (opcional)
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EXTRA_FEATURE_KEYS.map((key) => (
              <label
                key={key}
                className="flex items-center gap-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={draft.extraFeatures.includes(key)}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      extraFeatures: e.target.checked
                        ? [...p.extraFeatures, key]
                        : p.extraFeatures.filter((item) => item !== key),
                    }))
                  }
                />
                <span>{EXTRA_FEATURE_LABELS[key]}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      <label
        className={
          isAdmin
            ? 'flex items-center gap-2 text-xs cursor-pointer'
            : 'flex items-center gap-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 p-3 cursor-pointer'
        }
      >
        <input
          type="checkbox"
          checked={draft.acceptFooterCredit}
          onChange={(e) =>
            setDraft((p) => ({ ...p, acceptFooterCredit: e.target.checked }))
          }
        />
        <span>
          {isAdmin
            ? 'Crédito discreto no rodapé para Aplicação Mestre'
            : 'Manter crédito discreto de desenvolvimento no rodapé (recomendado)'}
        </span>
      </label>

      <div className={isAdmin ? 'space-y-1' : 'space-y-1.5'}>
        <label htmlFor={ids.notes} className="block text-xs font-semibold">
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
              ? undefined
              : 'Algum detalhe especial do seu atendimento, prazo ou referência?'
          }
          className={`w-full ${
            isAdmin ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
          } rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]`}
        />
      </div>
    </div>
  );
}
