import React from 'react';
import {
  HERO_FX_CHOICES,
  PHOTO_STATUS_LABELS,
  type FontStyleChoice,
  type HeroFxChoice,
  type PhotoStatus,
  type ProjectBriefingInput,
} from '../../projects/projectBriefing';
import { FX_LABELS } from './projectFormConstants';

interface BriefingVisualSectionProps {
  draft: ProjectBriefingInput;
  setDraft: React.Dispatch<React.SetStateAction<ProjectBriefingInput>>;
  variant: 'admin' | 'client';
}

export function BriefingVisualSection({
  draft,
  setDraft,
  variant,
}: BriefingVisualSectionProps) {
  const isAdmin = variant === 'admin';
  const inputTextClass = isAdmin ? 'text-xs' : 'text-sm';
  const gridGapClass = isAdmin ? 'gap-3' : 'gap-4';
  const fieldSpaceClass = isAdmin ? 'space-y-1.5' : 'space-y-1.5';
  const labelClass =
    'block text-xs font-medium text-slate-600 dark:text-[#94A3B8]';
  const controlClass = `w-full px-3 py-2 ${inputTextClass} rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#131C31] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-[#10B981]/40 focus:border-emerald-600 dark:focus:border-[#10B981] transition-colors`;

  const ids = isAdmin
    ? {
        colorMode: 'adm-color-mode',
        accentHex: 'adm-accent',
        fontStyle: 'adm-font',
        fxMode: 'adm-fx',
        emblemOpacity: 'adm-op',
        photoStatus: 'adm-photo-st',
        photoUrl: 'adm-photo-url',
      }
    : {
        colorMode: 'cli-color-mode',
        accentHex: 'cli-accent-hex',
        fontStyle: 'cli-font-style',
        fxMode: 'cli-fx',
        emblemOpacity: 'cli-emblem-op',
        photoStatus: 'cli-photo-status',
        photoUrl: 'cli-photo-url',
      };

  return (
    <div className={isAdmin ? 'space-y-3.5' : 'space-y-4'}>
      <div className={`grid grid-cols-1 sm:grid-cols-3 ${gridGapClass}`}>
        <div className={fieldSpaceClass}>
          <label htmlFor={ids.colorMode} className={labelClass}>
            {isAdmin ? 'Tema inicial' : 'Tema inicial do seu site'}
          </label>
          <select
            id={ids.colorMode}
            value={draft.initialColorMode}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                initialColorMode: e.target.value === 'light' ? 'light' : 'dark',
              }))
            }
            className={controlClass}
          >
            <option value="dark">Escuro</option>
            <option value="light">Claro</option>
          </select>
        </div>

        <div className={fieldSpaceClass}>
          <label htmlFor={ids.accentHex} className={labelClass}>
            {isAdmin ? 'Cor destaque' : 'Cor de destaque'}
          </label>
          <div className="flex items-center gap-2.5">
            <input
              id={ids.accentHex}
              type="color"
              value={draft.accentColorHex}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  accentColorHex: e.target.value.toUpperCase(),
                }))
              }
              className={`${
                isAdmin ? 'w-9 h-8' : 'w-10 h-9'
              } rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#131C31] cursor-pointer`}
            />
            <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-[#F1F5F9]">
              {draft.accentColorHex}
            </span>
          </div>
        </div>

        <div className={fieldSpaceClass}>
          <label htmlFor={ids.fontStyle} className={labelClass}>
            {isAdmin ? 'Tipografia' : 'Estilo tipográfico'}
          </label>
          <select
            id={ids.fontStyle}
            value={draft.fontStyle}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                fontStyle: e.target.value as FontStyleChoice,
              }))
            }
            className={controlClass}
          >
            <option value="tecnica_sans">
              {isAdmin ? 'Técnica (Sans)' : 'Moderna / Técnica (Sans)'}
            </option>
            <option value="editorial_serif">
              {isAdmin ? 'Editorial (Serifada)' : 'Clássica / Editorial (Serifada)'}
            </option>
          </select>
        </div>
      </div>

      <div className={`grid grid-cols-1 sm:grid-cols-2 ${gridGapClass}`}>
        <div className={fieldSpaceClass}>
          <label htmlFor={ids.fxMode} className={labelClass}>
            {isAdmin ? 'Canvas FX' : 'Efeito de fundo da capa'}
          </label>
          <select
            id={ids.fxMode}
            value={draft.heroFxMode}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                heroFxMode: e.target.value as HeroFxChoice,
              }))
            }
            className={controlClass}
          >
            {HERO_FX_CHOICES.map((fx) => (
              <option key={fx} value={fx}>
                {FX_LABELS[fx]}
              </option>
            ))}
          </select>
        </div>

        <div className={fieldSpaceClass}>
          <div className="flex items-center justify-between">
            <label htmlFor={ids.emblemOpacity} className={`${labelClass} tabular-nums`}>
              {isAdmin
                ? `Emblema (${draft.emblemOpacity}%)`
                : `Emblema central da capa (${draft.emblemOpacity}%)`}
            </label>
            <label
              className={`inline-flex items-center ${
                isAdmin ? 'gap-1.5' : 'gap-1.5'
              } text-xs font-medium text-slate-700 dark:text-[#F1F5F9] cursor-pointer`}
            >
              <input
                type="checkbox"
                checked={draft.showHeroEmblem}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, showHeroEmblem: e.target.checked }))
                }
                className="rounded border-slate-300 dark:border-slate-700 accent-emerald-600 dark:accent-[#10B981]"
              />
              <span>{isAdmin ? 'Ativo' : 'Exibir'}</span>
            </label>
          </div>
          <input
            id={ids.emblemOpacity}
            type="range"
            min={0}
            max={100}
            value={draft.emblemOpacity}
            disabled={!isAdmin && !draft.showHeroEmblem}
            onChange={(e) =>
              setDraft((p) => ({ ...p, emblemOpacity: Number(e.target.value) }))
            }
            className="w-full accent-slate-900 dark:accent-[#10B981] cursor-pointer"
          />
        </div>
      </div>

      <div className={`grid grid-cols-1 sm:grid-cols-2 ${gridGapClass}`}>
        <div className={fieldSpaceClass}>
          <label htmlFor={ids.photoStatus} className={labelClass}>
            {isAdmin ? 'Status da foto' : 'Foto profissional e mídia'}
          </label>
          <select
            id={ids.photoStatus}
            value={draft.photoStatus}
            onChange={(e) =>
              setDraft((p) => ({
                ...p,
                photoStatus: e.target.value as PhotoStatus,
              }))
            }
            className={controlClass}
          >
            {Object.entries(PHOTO_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className={fieldSpaceClass}>
          <label htmlFor={ids.photoUrl} className={labelClass}>
            {isAdmin ? 'URL da foto' : 'Link da foto (opcional)'}
          </label>
          <input
            id={ids.photoUrl}
            type="text"
            maxLength={300}
            value={draft.photoUrl}
            onChange={(e) => setDraft((p) => ({ ...p, photoUrl: e.target.value }))}
            placeholder={
              isAdmin ? 'https://...' : 'https://... (ou envie depois no atendimento)'
            }
            className={`${controlClass} font-mono`}
          />
        </div>
      </div>
    </div>
  );
}
