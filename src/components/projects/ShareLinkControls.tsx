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
          ? 'pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2'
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
              ? 'font-medium text-slate-600 dark:text-[#94A3B8]'
              : 'font-semibold text-slate-700 dark:text-[#F1F5F9]'
          }
        >
          {heading}
        </span>
        {statusLabel !== null && (
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
              hasToken && isActive
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/30'
                : hasToken
                  ? 'bg-amber-100 text-amber-900 border border-amber-200 dark:bg-[#472A00] dark:text-[#FFDDB8] dark:border-[#F59E0B]/30'
                  : 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-[#1A2540] dark:text-[#94A3B8] dark:border-slate-800'
            }`}
          >
            {statusLabel}
          </span>
        )}
      </div>

      {lockedMessage ? (
        <p className="text-xs text-slate-500 dark:text-[#94A3B8]">{lockedMessage}</p>
      ) : !hasToken ? (
        <button
          type="button"
          id={`${idPrefix}-create-share-btn`}
          onClick={onActivate}
          disabled={busy}
          className={`inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#1A2540] text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer ${
            compact ? 'px-3 py-1.5' : 'px-3.5 py-2'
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
              className={`flex-1 min-w-0 font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-[#94A3B8] bg-white dark:bg-[#131C31] focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-[#10B981]/40 ${
                compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
              }`}
            />
            <button
              type="button"
              onClick={onCopy}
              className={`inline-flex items-center text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#1A2540] text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 ${
                compact ? 'gap-1 px-2.5 py-1.5' : 'gap-1.5 px-3 py-2'
              }`}
            >
              {copied ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#10B981]" aria-hidden="true" />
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

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleActive}
              disabled={busy}
              className={`inline-flex items-center gap-1 font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#1A2540] hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer ${
                isActive
                  ? 'text-amber-700 dark:text-[#F59E0B]'
                  : 'text-emerald-700 dark:text-[#10B981]'
              } ${compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs'}`}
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
              className={`inline-flex items-center gap-1 font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#1A2540] text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer ${
                compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs'
              }`}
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
