import React from 'react';
import { CheckCircle2, Copy, Pause, Play, RefreshCw, Share2 } from 'lucide-react';

interface ShareLinkControlsProps {
  idPrefix: 'admin' | 'client';
  heading: string;
  statusLabel: string | null;
  shareUrl: string;
  hasToken: boolean;
  isActive: boolean;
  busy: boolean;
  copied: boolean;
  lockedMessage?: string | null;
  generateLabel: string;
  copyLabel: string;
  rotateLabel: string;
  compact?: boolean;
  inputAriaLabel: string;
  onCopy: () => void;
  onActivate: () => void;
  onToggleActive: () => void;
  onRotate: () => void;
}

export function ShareLinkControls({
  idPrefix,
  heading,
  statusLabel,
  shareUrl,
  hasToken,
  isActive,
  busy,
  copied,
  lockedMessage,
  generateLabel,
  copyLabel,
  rotateLabel,
  compact = false,
  inputAriaLabel,
  onCopy,
  onActivate,
  onToggleActive,
  onRotate,
}: ShareLinkControlsProps) {
  return (
    <div
      className={
        compact
          ? 'pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2'
          : 'pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5'
      }
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 ${
          compact ? 'text-[11px]' : 'text-xs'
        }`}
      >
        <span
          className={
            compact
              ? 'font-semibold text-slate-600 dark:text-slate-300'
              : 'font-bold text-slate-700 dark:text-slate-200'
          }
        >
          {heading}
        </span>
        {statusLabel !== null && (
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {statusLabel}
          </span>
        )}
      </div>

      {lockedMessage ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{lockedMessage}</p>
      ) : !hasToken ? (
        <button
          type="button"
          id={`${idPrefix}-create-share-btn`}
          onClick={onActivate}
          disabled={busy}
          className={`inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border disabled:opacity-50 cursor-pointer ${
            compact
              ? 'px-3 py-1.5 border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-slate-100 dark:hover:bg-slate-800'
              : 'px-3 py-2 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{busy ? 'Gerando...' : generateLabel}</span>
        </button>
      ) : (
        <div className="space-y-2">
          <div className={`flex flex-wrap sm:flex-nowrap items-center ${compact ? 'gap-1.5' : 'gap-2'}`}>
            <input
              type="text"
              readOnly
              aria-label={inputAriaLabel}
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className={`flex-1 min-w-0 font-mono rounded-lg border border-slate-200 dark:border-slate-700 ${
                compact
                  ? 'px-2.5 py-1.5 text-[11px] bg-white dark:bg-[#131C31]'
                  : 'px-3 py-2 text-xs bg-slate-50 dark:bg-[#131C31]'
              }`}
            />
            <button
              type="button"
              onClick={onCopy}
              className={`inline-flex items-center text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 ${
                compact
                  ? 'gap-1 px-2.5 py-1.5 bg-white dark:bg-[#131C31]'
                  : 'gap-1.5 px-3 py-2'
              }`}
            >
              {copied ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{copyLabel}</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleActive}
              disabled={busy}
              className={
                compact
                  ? 'inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer'
                  : 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer'
              }
            >
              {isActive ? (
                <>
                  <Pause className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} aria-hidden="true" />
                  <span>Pausar acesso</span>
                </>
              ) : (
                <>
                  <Play className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} aria-hidden="true" />
                  <span>Reativar acesso</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onRotate}
              disabled={busy}
              className={
                compact
                  ? 'inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer'
                  : 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer'
              }
            >
              <RefreshCw className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} aria-hidden="true" />
              <span>{rotateLabel}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
