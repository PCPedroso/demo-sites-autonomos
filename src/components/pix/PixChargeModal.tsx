import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Copy, QrCode, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { formatBrlFromCents } from '../../pix/brCode';
import type { PixChargeRecord } from '../../pix/types';

interface PixChargeModalProps {
  isOpen: boolean;
  charge: PixChargeRecord | null;
  onClose: () => void;
  onChargePaid?: (chargeId: string) => void;
}

export function PixChargeModal({
  isOpen,
  charge,
  onClose,
  onChargePaid,
}: PixChargeModalProps) {
  const [liveStatus, setLiveStatus] = useState(charge?.status || 'pendente');
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setLiveStatus(charge?.status || 'pendente');
    setCopied(false);
  }, [charge]);

  useEffect(() => {
    if (!isOpen || !charge || liveStatus !== 'pendente' || !charge.automatico) {
      return;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/pix/charges/${encodeURIComponent(charge.identificadorInterno)}/status`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as { status?: PixChargeRecord['status'] };
        if (!cancelled && data.status) {
          setLiveStatus(data.status);
          if (data.status === 'pago') {
            onChargePaid?.(charge.identificadorInterno);
          }
        }
      } catch {
        // ignore transient polling errors
      }
    };

    const timer = window.setInterval(() => {
      void poll();
    }, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isOpen, charge, liveStatus, onChargePaid]);

  if (!isOpen || !charge) return null;

  const handleCopy = async () => {
    if (!charge.qrCode) return;
    try {
      await navigator.clipboard.writeText(charge.qrCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleManualCheck = async () => {
    setChecking(true);
    try {
      const res = await fetch(
        `/api/pix/charges/${encodeURIComponent(charge.identificadorInterno)}/status`,
      );
      if (res.ok) {
        const data = (await res.json()) as { status?: PixChargeRecord['status'] };
        if (data.status) {
          setLiveStatus(data.status);
          if (data.status === 'pago') {
            onChargePaid?.(charge.identificadorInterno);
          }
        }
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pix-charge-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 id="pix-charge-modal-title" className="text-sm font-bold truncate">
                Pagamento via Pix
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {charge.descricao}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela Pix"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] px-4 py-3">
            <div>
              <span className="block text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Valor do Pix
              </span>
              <strong className="text-xl font-extrabold tabular-nums">
                {formatBrlFromCents(charge.valorCentavos)}
              </strong>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold ${
                liveStatus === 'pago'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]'
                  : liveStatus === 'expirado' || liveStatus === 'cancelado'
                    ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#FFDDB8]'
              }`}
            >
              {liveStatus === 'pago' ? (
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {liveStatus === 'pago'
                  ? 'Pago'
                  : liveStatus === 'expirado'
                    ? 'Expirado'
                    : liveStatus === 'cancelado'
                      ? 'Cancelado'
                      : 'Aguardando pagamento'}
              </span>
            </span>
          </div>

          {liveStatus === 'pago' ? (
            <div className="rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/30 p-4 text-center space-y-1.5">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <p className="text-sm font-bold">Pix confirmado com sucesso!</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Recebedor: {charge.profissionalNome} · Ref.: {charge.identificadorInterno}
              </p>
            </div>
          ) : (
            <>
              {charge.qrCodeBase64 && (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white p-4">
                  <img
                    src={charge.qrCodeBase64}
                    alt="QR Code Pix para pagamento"
                    className="w-48 h-48 object-contain"
                  />
                  <span className="text-[11px] text-slate-500">
                    Aponte a câmera no app do seu banco
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">
                  Pix Copia e Cola
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={charge.qrCode}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="Código Pix Copia e Cola"
                    className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 cursor-pointer shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copied ? 'Copiado!' : 'Copiar'}</span>
                  </button>
                </div>
              </div>

              {!charge.automatico ? (
                <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                  <strong>Confirmação manual:</strong> este QR Code usa chave Pix estática sem API. Após o pagamento cair no banco do recebedor, o status deve ser marcado como pago no painel.
                </div>
              ) : (
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    Atualização automática ao pagar
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleManualCheck()}
                    disabled={checking}
                    className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
                    <span>Verificar agora</span>
                  </button>
                </div>
              )}
            </>
          )}

          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
            ID: <span className="font-mono">{charge.identificadorInterno}</span> · Recebedor:{' '}
            {charge.profissionalNome}
          </p>
        </div>
      </div>
    </div>
  );
}
