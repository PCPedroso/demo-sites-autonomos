import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, Square, X } from 'lucide-react';
import {
  BRIEFING_FIELD_LABELS,
  parseVoiceCommandLocally,
  type BriefingStepNumber,
  type VoiceAction,
  type VoiceBriefingFieldKey,
  type VoiceContext,
} from '../../voice/voiceCommands';
import {
  DEFAULT_VOICE_RUNTIME_CONFIG,
  recordVoiceTrainingLog,
  type VoiceRuntimeConfig,
} from '../../voice/voiceRuntimeConfig';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface VoiceWindowLike extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

interface VoiceCommandButtonProps {
  context: VoiceContext;
  variant: 'inline' | 'floating';
  triggerId: string;
  currentStep?: BriefingStepNumber;
  activeField?: VoiceBriefingFieldKey | null;
  preserveFocus?: boolean;
  active?: boolean;
  runtimeConfig?: VoiceRuntimeConfig | null;
  getAuthToken?: () => Promise<string | null>;
  onExecuteActions: (
    actions: VoiceAction[],
    transcript: string,
    feedback: string,
  ) => void;
}

const MAX_RECORDING_MS = 10_000;

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler áudio gravado.'));
    reader.readAsDataURL(blob);
  });
}

function mapSpeechErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Permissão de microfone bloqueada. Libere o microfone no navegador para usar voz.';
    case 'no-speech':
      return 'Nenhuma fala detectada. Toque e fale próximo ao microfone.';
    case 'audio-capture':
      return 'Nenhum microfone encontrado neste dispositivo.';
    case 'network':
      return 'Falha de conexão no reconhecimento de voz. Tente novamente.';
    default:
      return 'Não foi possível captar o áudio. Tente novamente.';
  }
}

export function VoiceCommandButton({
  context,
  variant,
  triggerId,
  currentStep,
  activeField = null,
  preserveFocus = false,
  active = true,
  runtimeConfig = DEFAULT_VOICE_RUNTIME_CONFIG,
  getAuthToken,
  onExecuteActions,
}: VoiceCommandButtonProps) {
  const [status, setStatus] = useState<'idle' | 'listening' | 'recording' | 'processing'>('idle');
  const [transcript, setTranscript] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const stopTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const getSpeechCtor = (): SpeechRecognitionCtor | null => {
    if (typeof window === 'undefined') return null;
    const w = window as VoiceWindowLike;
    return w.SpeechRecognition || w.webkitSpeechRecognition || null;
  };

  const canRecordAudio = (): boolean => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    return Boolean(
      navigator.mediaDevices &&
        typeof navigator.mediaDevices.getUserMedia === 'function' &&
        typeof MediaRecorder !== 'undefined',
    );
  };

  const cleanupCapture = useCallback(() => {
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanupCapture();
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, [cleanupCapture]);

  useEffect(() => {
    if (!active) {
      cleanupCapture();
      setStatus('idle');
      setPanelOpen(false);
    }
  }, [active, cleanupCapture]);

  const scheduleAutoHide = useCallback(() => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) {
        setPanelOpen(false);
      }
    }, 6500);
  }, []);

  const fallbackExamples =
    context === 'briefing'
      ? activeField
        ? `Campo em foco: ${BRIEFING_FIELD_LABELS[activeField]}. Diga "Substitua para: ..." ou "Troque o subtítulo de apoio da capa para: ...".`
        : 'Tente dizer: "Etapa 2", "Troque o subtítulo de apoio da capa para...", "Meu nome é..." ou "Salvar rascunho".'
      : 'Tente dizer: "Serviços", "Dúvidas", "Engenheiro", "Abrir briefing" ou "Modo claro".';

  const sendToServer = useCallback(
    async (payload: {
      transcript?: string;
      audioBase64?: string;
      audioMimeType?: string;
    }) => {
      setStatus('processing');
      setErrorMsg(null);
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (getAuthToken) {
          const token = await getAuthToken().catch(() => null);
          if (token) {
            headers.Authorization = `Bearer ${token}`;
          }
        }

        const res = await fetch('/api/voice/command', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            context,
            currentStep,
            activeField: activeField ?? undefined,
            ...payload,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          code?: string;
          transcript?: string;
          actions?: VoiceAction[];
          feedback?: string;
          error?: string;
        };

        if (!mountedRef.current) return;

        if (data.transcript) {
          setTranscript(data.transcript);
        }

        if (!res.ok || !data.ok) {
          const errText =
            data.code === 'AI_UNAVAILABLE'
              ? `Comando não reconhecido diretamente. ${fallbackExamples}`
              : data.error || 'Não foi possível processar o comando de voz.';
          if (data.transcript || payload.transcript) {
            recordVoiceTrainingLog({
              context,
              currentStep,
              activeField,
              transcript: data.transcript || payload.transcript || '',
              normalizedTranscript: '',
              source: 'unrecognized',
              feedback: errText,
              actionsSummary: '',
            });
          }
          setErrorMsg(errText);
          setPanelOpen(true);
          scheduleAutoHide();
          return;
        }

        const actions = Array.isArray(data.actions) ? data.actions : [];
        const msg = data.feedback || 'Comando processado.';
        const resolvedSpoken = data.transcript || payload.transcript || '';
        if (resolvedSpoken) {
          recordVoiceTrainingLog({
            context,
            currentStep,
            activeField,
            transcript: resolvedSpoken,
            normalizedTranscript: '',
            source: actions.length > 0 ? 'gemini' : 'unrecognized',
            feedback: msg,
            actionsSummary: actions.map((a) => a.type).join(', '),
          });
        }
        if (actions.length > 0) {
          onExecuteActions(actions, resolvedSpoken, msg);
        }
        setFeedback(msg);
        setPanelOpen(true);
        scheduleAutoHide();
      } catch {
        if (!mountedRef.current) return;
        setErrorMsg(`Falha de conexão ao interpretar voz. ${fallbackExamples}`);
        setPanelOpen(true);
        scheduleAutoHide();
      } finally {
        if (mountedRef.current) {
          setStatus('idle');
        }
      }
    },
    [
      activeField,
      context,
      currentStep,
      fallbackExamples,
      getAuthToken,
      onExecuteActions,
      scheduleAutoHide,
    ],
  );

  const handleResolvedTranscript = useCallback(
    async (spoken: string) => {
      const clean = spoken.trim();
      setTranscript(clean);
      if (!clean) {
        setErrorMsg('Nenhuma fala reconhecida. Tente novamente.');
        setStatus('idle');
        setPanelOpen(true);
        return;
      }

      const local = parseVoiceCommandLocally(clean, context, {
        activeField,
        runtimeConfig: runtimeConfig ?? DEFAULT_VOICE_RUNTIME_CONFIG,
      });
      if (local.matched) {
        recordVoiceTrainingLog({
          context,
          currentStep,
          activeField,
          transcript: clean,
          normalizedTranscript: '',
          source: local.source === 'custom_rule' ? 'custom_rule' : 'local',
          feedback: local.feedback,
          actionsSummary: local.actions.map((a) => a.type).join(', '),
        });
        onExecuteActions(local.actions, clean, local.feedback);
        setErrorMsg(null);
        setFeedback(local.feedback);
        setStatus('idle');
        setPanelOpen(true);
        scheduleAutoHide();
        return;
      }

      await sendToServer({ transcript: clean });
    },
    [
      activeField,
      context,
      currentStep,
      onExecuteActions,
      runtimeConfig,
      scheduleAutoHide,
      sendToServer,
    ],
  );

  const startMediaRecorder = useCallback(async () => {
    setErrorMsg(null);
    setFeedback(null);
    setTranscript('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      chunksRef.current = [];
      const chosenMime = pickRecorderMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      recorderRef.current = recorder;
      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        if (stopTimerRef.current !== null) {
          window.clearTimeout(stopTimerRef.current);
          stopTimerRef.current = null;
        }
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        recorderRef.current = null;
        const chunks = chunksRef.current;
        chunksRef.current = [];
        if (!mountedRef.current || chunks.length === 0) {
          if (mountedRef.current) setStatus('idle');
          return;
        }
        const finalMime = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(chunks, { type: finalMime });
        void blobToBase64(blob)
          .then((audioBase64) =>
            sendToServer({ audioBase64, audioMimeType: finalMime }),
          )
          .catch(() => {
            if (mountedRef.current) {
              setErrorMsg('Não foi possível preparar o áudio gravado.');
              setStatus('idle');
              setPanelOpen(true);
            }
          });
      };

      recorder.start();
      setStatus('recording');
      setPanelOpen(true);
      stopTimerRef.current = window.setTimeout(() => {
        if (recorderRef.current && recorderRef.current.state === 'recording') {
          recorderRef.current.stop();
        }
      }, MAX_RECORDING_MS);
    } catch {
      setErrorMsg('Não foi possível acessar o microfone. Verifique as permissões do navegador.');
      setStatus('idle');
      setPanelOpen(true);
    }
  }, [sendToServer]);

  const handleToggleVoice = () => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }

    if (status === 'listening') {
      try {
        recognitionRef.current?.stop();
      } catch {
        cleanupCapture();
        setStatus('idle');
      }
      return;
    }

    if (status === 'recording') {
      if (recorderRef.current && recorderRef.current.state === 'recording') {
        recorderRef.current.stop();
      } else {
        cleanupCapture();
        setStatus('idle');
      }
      return;
    }

    if (status === 'processing') return;

    const SpeechCtor = getSpeechCtor();
    if (SpeechCtor) {
      setErrorMsg(null);
      setFeedback(null);
      setTranscript('');
      try {
        const rec = new SpeechCtor();
        rec.lang = 'pt-BR';
        rec.interimResults = true;
        rec.continuous = false;
        rec.maxAlternatives = 1;

        let handledFinal = false;

        rec.onresult = (ev) => {
          let combined = '';
          let hasFinal = false;
          for (let i = 0; i < ev.results.length; i += 1) {
            const resItem = ev.results[i];
            if (resItem?.[0]?.transcript) {
              combined += resItem[0].transcript;
            }
            if (resItem?.isFinal) {
              hasFinal = true;
            }
          }
          if (!mountedRef.current) return;
          setTranscript(combined.trim());
          if (hasFinal && !handledFinal) {
            handledFinal = true;
            recognitionRef.current = null;
            void handleResolvedTranscript(combined);
          }
        };

        rec.onerror = (ev) => {
          if (!mountedRef.current || handledFinal) return;
          recognitionRef.current = null;
          setErrorMsg(mapSpeechErrorMessage(ev?.error));
          setStatus('idle');
          setPanelOpen(true);
        };

        rec.onend = () => {
          if (!mountedRef.current) return;
          if (!handledFinal) {
            recognitionRef.current = null;
            setStatus((prev) => (prev === 'listening' ? 'idle' : prev));
          }
        };

        recognitionRef.current = rec;
        rec.start();
        setStatus('listening');
        setPanelOpen(true);
      } catch {
        if (canRecordAudio()) {
          void startMediaRecorder();
        } else {
          setErrorMsg('Reconhecimento de voz não disponível neste navegador.');
          setPanelOpen(true);
        }
      }
      return;
    }

    if (canRecordAudio()) {
      void startMediaRecorder();
      return;
    }

    setErrorMsg('Seu navegador atual não possui suporte de microfone para comando de voz.');
    setPanelOpen(true);
  };

  const isBusy = status === 'listening' || status === 'recording';
  const unsupported = typeof window !== 'undefined' && !getSpeechCtor() && !canRecordAudio();

  const buttonLabel =
    status === 'listening'
      ? 'Ouvindo comando de voz...'
      : status === 'recording'
        ? 'Parar gravação de voz'
        : status === 'processing'
          ? 'Processando comando de voz...'
          : variant === 'floating'
            ? 'Ativar navegação por comando de voz'
            : 'Ativar comando de voz';

  if (variant === 'floating') {
    return (
      <div className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-3 sm:bottom-[4.5rem] sm:left-5 z-[46]">
        {panelOpen && (
          <div
            role="status"
            aria-live="polite"
            className="mb-2 w-[min(calc(100vw-1.5rem),21rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] text-slate-900 dark:text-slate-100 shadow-2xl p-3 text-xs space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <strong className="font-semibold text-slate-900 dark:text-white">
                {isBusy
                  ? 'Fale seu comando em português'
                  : status === 'processing'
                    ? 'Interpretando comando...'
                    : 'Navegação por voz'}
              </strong>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                aria-label="Fechar aviso de voz"
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {transcript && (
              <p className="text-slate-600 dark:text-slate-300">
                Você disse: <strong className="font-semibold">&ldquo;{transcript}&rdquo;</strong>
              </p>
            )}
            {feedback && !errorMsg && (
              <p className="text-emerald-700 dark:text-emerald-300 font-medium">{feedback}</p>
            )}
            {errorMsg && (
              <p className="text-red-600 dark:text-red-400 font-medium">{errorMsg}</p>
            )}
            {isBusy && !transcript && (
              <p className="text-slate-500 dark:text-slate-400">{fallbackExamples}</p>
            )}
          </div>
        )}

        <button
          type="button"
          id={triggerId}
          onClick={handleToggleVoice}
          disabled={status === 'processing'}
          aria-pressed={isBusy}
          aria-label={buttonLabel}
          title={isBusy || status === 'processing' ? buttonLabel : 'Navegar pelos menus por voz'}
          className={`w-11 h-11 p-0 inline-flex items-center justify-center rounded-xl border shadow-lg transition-colors cursor-pointer disabled:opacity-60 ${
            isBusy
              ? 'border-red-500 bg-red-600 text-white'
              : 'border-slate-300 dark:border-slate-700 bg-white/95 dark:bg-[#131C31]/95 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 backdrop-blur-xs'
          }`}
        >
          {status === 'processing' ? (
            <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
          ) : isBusy ? (
            <Square className="w-4 h-4 fill-current" aria-hidden="true" />
          ) : unsupported ? (
            <MicOff className="w-[18px] h-[18px]" aria-hidden="true" />
          ) : (
            <Mic className="w-[18px] h-[18px]" aria-hidden="true" />
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="relative inline-block">
      <button
        type="button"
        id={triggerId}
        onMouseDown={(e) => {
          if (preserveFocus) e.preventDefault();
        }}
        onClick={handleToggleVoice}
        disabled={status === 'processing'}
        aria-pressed={isBusy}
        aria-label={buttonLabel}
        title={
          isBusy || status === 'processing'
            ? buttonLabel
            : activeField
              ? `Comando de voz (campo ativo: ${BRIEFING_FIELD_LABELS[activeField]})`
              : 'Comando de voz'
        }
        className={`w-10 h-10 p-0 inline-flex items-center justify-center rounded-lg border transition-colors shrink-0 cursor-pointer disabled:opacity-60 ${
          isBusy
            ? 'border-red-500 bg-red-600 text-white'
            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        {status === 'processing' ? (
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
        ) : isBusy ? (
          <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
        ) : unsupported ? (
          <MicOff className="w-4 h-4" aria-hidden="true" />
        ) : (
          <Mic className="w-4 h-4" aria-hidden="true" />
        )}
      </button>

      {panelOpen && (
        <div
          role="status"
          aria-live="polite"
          className="absolute right-0 top-full mt-2 z-30 w-72 max-w-[calc(100vw-4.5rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 shadow-2xl px-3.5 py-2.5 text-xs space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-white">
              {isBusy
                ? activeField
                  ? `Editando: ${BRIEFING_FIELD_LABELS[activeField]}`
                  : 'Fale um menu ou campo...'
                : 'Comando de voz'}
            </span>
            <button
              type="button"
              onMouseDown={(e) => {
                if (preserveFocus) e.preventDefault();
              }}
              onClick={() => setPanelOpen(false)}
              aria-label="Fechar retorno de voz"
              className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          {transcript && (
            <p className="text-slate-600 dark:text-slate-300">
              Ouvido: <strong>&ldquo;{transcript}&rdquo;</strong>
            </p>
          )}
          {feedback && !errorMsg && (
            <p className="text-emerald-700 dark:text-emerald-300 font-medium">{feedback}</p>
          )}
          {errorMsg && (
            <p className="text-red-600 dark:text-red-400 font-medium">{errorMsg}</p>
          )}
          {isBusy && !transcript && (
            <p className="text-slate-500 dark:text-slate-400">{fallbackExamples}</p>
          )}
        </div>
      )}
    </div>
  );
}
