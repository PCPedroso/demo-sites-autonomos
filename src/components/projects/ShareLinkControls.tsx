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
  if (compact) {
    return (
      <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800/90 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-600 dark:text-[#94A3B8]">
            {heading}
          </span>
          {statusLabel !== null && (
            <span className="text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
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
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700/80 bg-white dark:bg-[#1A2540] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{busy ? 'Gerando...' : generateLabel}</span>
          </button>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
              <input
                type="text"
                readOnly
                aria-label={inputAriaLabel}
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full sm:w-auto sm:flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0B1120] text-slate-800 dark:text-slate-200"
              />
              <button
                type="button"
                onClick={onCopy}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1A2540] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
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
              <button
                type="button"
                onClick={onToggleActive}
                disabled={busy}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-[#F59E0B] hover:bg-amber-100 dark:hover:bg-amber-500/20'
                    : 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-[#10B981] hover:bg-emerald-100 dark:hover:bg-emerald-500/20'
                }`}
              >
                {isActive ? (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pausar acesso</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reativar acesso</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRotate}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1A2540] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                <span>{rotateLabel}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-slate-700 dark:text-slate-200">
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
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{busy ? 'Gerando...' : generateLabel}</span>
        </button>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              type="text"
              readOnly
              aria-label={inputAriaLabel}
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131C31]"
            />
            <button
              type="button"
              onClick={onCopy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {isActive ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Pausar acesso</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reativar acesso</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onRotate}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{rotateLabel}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
