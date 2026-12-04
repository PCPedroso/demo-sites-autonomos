import React from 'react';
import { Monitor, Smartphone, X } from 'lucide-react';
import { prepareSrcDocHtml } from '../../projects/previewGenerator';

interface StagingPreviewModalProps {
  isOpen: boolean;
  overlayId: string;
  titleId: string;
  zIndexClass?: string;
  title: string;
  subtitle: string;
  iframeTitle: string;
  loading: boolean;
  loadingText: string;
  html: string;
  viewport: 'desktop' | 'mobile';
  onViewportChange: (next: 'desktop' | 'mobile') => void;
  onClose: () => void;
  closeAriaLabel?: string;
}

export function StagingPreviewModal({
  isOpen,
  overlayId,
  titleId,
  zIndexClass = 'z-[95]',
  title,
  subtitle,
  iframeTitle,
  loading,
  loadingText,
  html,
  viewport,
  onViewportChange,
  onClose,
  closeAriaLabel = 'Fechar visualização da homologação',
}: StagingPreviewModalProps) {
  if (!isOpen) return null;

  return (
    <div
      id={overlayId}
      className={`fixed inset-0 ${zIndexClass} flex flex-col p-3 sm:p-5 bg-slate-950/85 backdrop-blur-xs`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex-1 flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] text-slate-900 dark:text-[#F1F5F9] overflow-hidden shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31]">
          <div className="min-w-0">
            <h3 id={titleId} className="text-sm font-bold truncate">
              {title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">{subtitle}</p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onViewportChange('desktop')}
                aria-label="Visualizar homologação em desktop"
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  viewport === 'desktop'
                    ? 'bg-white dark:bg-[#1A2540] text-sky-700 dark:text-[#38BDF8] shadow-xs'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => onViewportChange('mobile')}
                aria-label="Visualizar homologação em celular"
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  viewport === 'mobile'
                    ? 'bg-white dark:bg-[#1A2540] text-sky-700 dark:text-[#38BDF8] shadow-xs'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Celular</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-[#1A2540] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Fechar</span>
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 dark:bg-[#080D1A] p-2 sm:p-4 flex justify-center overflow-hidden">
          {loading ? (
            <div className="self-center text-xs font-semibold text-slate-600 dark:text-[#94A3B8]">
              {loadingText}
            </div>
          ) : (
            <iframe
              title={iframeTitle}
              srcDoc={prepareSrcDocHtml(
                html,
                typeof window !== 'undefined' ? window.location.origin : '',
              )}
              sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
              className={`h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white transition-all ${
                viewport === 'mobile' ? 'w-[375px]' : 'w-full'
              }`}
            />
          )}
        </div>
      </div>
    </div>
  );
}
