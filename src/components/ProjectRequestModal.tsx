import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileCheck2,
  FolderPlus,
  Lock,
  Monitor,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { PACKAGE_LABELS, type PackageInterest } from '../analytics/metrics';
import {
  createOrToggleProjectShareLink,
  deleteProjectBriefing,
  fetchAuthenticatedStagingHtml,
  formatGoogleSignInError,
  loadProjectBriefingDetails,
  saveClientProjectDraft,
  signInWithGoogle,
  submitClientProjectRequest,
  submitClientProjectReview,
  subscribeStagingShareLink,
  subscribeUserProjectRequests,
} from '../firebase/client';
import { prepareSrcDocHtml } from '../projects/previewGenerator';
import {
  buildBriefingPreset,
  createBlankBriefing,
  DOMAIN_PREFERENCE_LABELS,
  EXTRA_FEATURE_KEYS,
  EXTRA_FEATURE_LABELS,
  FORM_BEHAVIOR_LABELS,
  getEffectiveProfessionLabel,
  HERO_FX_CHOICES,
  isEthicalRestrictedProfession,
  PHOTO_STATUS_LABELS,
  PROJECT_PROFESSION_LABELS,
  PROJECT_PROFESSIONS,
  PROJECT_STATUS_LABELS,
  SERVICE_MODALITIES,
  SERVICE_MODALITY_LABELS,
  type DomainPreference,
  type FontStyleChoice,
  type FormBehavior,
  type HeroFxChoice,
  type PhotoStatus,
  type ProjectBriefing,
  type ProjectBriefingInput,
  type ProjectProfessionKey,
  type ProjectStatus,
  type ServiceModality,
  type StagingShareLinkRecord,
} from '../projects/projectBriefing';

interface ProjectRequestModalProps {
  isOpen: boolean;
  user: User | null;
  authChecking: boolean;
  initialProfession?: string;
  initialPackage?: PackageInterest;
  onClose: () => void;
}

const WIZARD_STEPS = [
  { num: 1, label: 'Área' },
  { num: 2, label: 'Identidade' },
  { num: 3, label: 'Contato' },
  { num: 4, label: 'Conteúdo' },
  { num: 5, label: 'Visual' },
  { num: 6, label: 'Escopo' },
] as const;

const TIMELINE_ORDER: ProjectStatus[] = [
  'rascunho',
  'enviado',
  'em_analise',
  'aguardando_aprovacao',
  'aprovado',
  'em_producao',
  'entregue',
];

const FX_LABELS: Record<HeroFxChoice, string> = {
  hibrido: 'Híbrido',
  constelacao: 'Constelação',
  grade3d: 'Grade 3D',
  aurora: 'Aurora',
  estatico: 'Fundo estático',
};

function isProfessionKey(val: string | undefined): val is ProjectProfessionKey {
  return Boolean(val && (PROJECT_PROFESSIONS as readonly string[]).includes(val));
}

function formatProjectActionError(err: unknown, fallback: string): string {
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  let innerError = rawMessage;
  let contextTag = '';
  try {
    const parsed = JSON.parse(rawMessage) as {
      error?: unknown;
      operationType?: unknown;
      path?: unknown;
    };
    if (typeof parsed?.error === 'string' && parsed.error.trim()) {
      innerError = parsed.error;
    }
    const op = typeof parsed?.operationType === 'string' ? parsed.operationType : '';
    const docPath = typeof parsed?.path === 'string' ? parsed.path : '';
    if (op || docPath) {
      contextTag = ` [${[op, docPath].filter(Boolean).join(' · ')}]`;
    }
  } catch {
    // Keep rawMessage when error is not structured FirestoreErrorInfo JSON
  }

  const lower = innerError.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return `${fallback} Permissão negada no Firestore${contextTag} (verifique se as regras atualizadas de firestore.rules foram publicadas no banco do projeto Firebase).`;
  }
  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return `${fallback} Cota gratuita diária do Firestore excedida${contextTag}.`;
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return `${fallback} Sem conexão com o Firestore no momento${contextTag}. Recarregue a página e tente novamente.`;
  }
  return innerError && innerError !== fallback ? `${fallback}${contextTag} (${innerError})` : `${fallback}${contextTag}`;
}

export function ProjectRequestModal({
  isOpen,
  user,
  authChecking,
  initialProfession,
  initialPackage,
  onClose,
}: ProjectRequestModalProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [requests, setRequests] = useState<ProjectBriefing[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [step, setStep] = useState<number>(1);

  const [draft, setDraft] = useState<ProjectBriefingInput>(() =>
    createBlankBriefing({
      ownerUid: '',
      ownerEmail: '',
      ownerName: '',
      originMode: 'solicitacao_cliente',
      professionKey: isProfessionKey(initialProfession) ? initialProfession : 'engenheiro',
    }),
  );

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [revisionNoteInput, setRevisionNoteInput] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [shareLink, setShareLink] = useState<StagingShareLinkRecord | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);
  const [stagingModalOpen, setStagingModalOpen] = useState(false);
  const [stagingLoading, setStagingLoading] = useState(false);
  const [stagingHtml, setStagingHtml] = useState('');
  const [stagingViewport, setStagingViewport] = useState<'desktop' | 'mobile'>('desktop');
  const loadedDetailsKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setStagingModalOpen(false);
      return;
    }
    setAuthError(null);
    setActionError(null);
    setFeedbackMsg(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (stagingModalOpen) {
          setStagingModalOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, stagingModalOpen]);

  useEffect(() => {
    if (!isOpen || !user) {
      setRequests([]);
      setSelectedId(null);
      return;
    }

    setLoadingRequests(true);
    setLoadError(null);
    const unsub = subscribeUserProjectRequests(
      user.uid,
      (items) => {
        setRequests(items);
        setLoadingRequests(false);
        setSelectedId((prev) => {
          if (creatingNew) return null;
          if (prev && items.some((i) => i.id === prev)) return prev;
          return items[0]?.id ?? null;
        });
      },
      (err) => {
        setLoadingRequests(false);
        setLoadError(
          formatProjectActionError(err, 'Não foi possível carregar suas solicitações agora.'),
        );
      },
    );
    return unsub;
  }, [isOpen, user, creatingNew]);

  const selectedRecord = useMemo(
    () => (selectedId ? requests.find((r) => r.id === selectedId) || null : null),
    [requests, selectedId],
  );

  useEffect(() => {
    const token = isOpen ? selectedRecord?.stagingShareToken || '' : '';
    if (!token) {
      setShareLink(null);
      return;
    }
    const unsub = subscribeStagingShareLink(
      token,
      (record) => setShareLink(record),
      () => setShareLink(null),
    );
    return unsub;
  }, [isOpen, selectedRecord?.stagingShareToken]);

  useEffect(() => {
    if (!user) return;
    if (selectedRecord) {
      const cacheKey = `${selectedRecord.id}:${selectedRecord.updatedAtMs}`;
      if (loadedDetailsKeyRef.current === cacheKey) {
        return;
      }
      let cancelled = false;
      setDraft({ ...selectedRecord });
      setRevisionNoteInput(selectedRecord.clientRevisionNote || '');
      setLoadingDetails(true);
      void loadProjectBriefingDetails(selectedRecord)
        .then((full) => {
          if (cancelled) return;
          loadedDetailsKeyRef.current = cacheKey;
          setDraft({ ...full });
        })
        .catch((err) => {
          if (cancelled) return;
          setActionError(
            formatProjectActionError(
              err,
              'Não foi possível carregar os detalhes completos desta solicitação.',
            ),
          );
        })
        .finally(() => {
          if (!cancelled) {
            setLoadingDetails(false);
          }
        });
      return () => {
        cancelled = true;
      };
    }
    loadedDetailsKeyRef.current = null;
    setLoadingDetails(false);
    if (!loadingRequests) {
      const prof = isProfessionKey(initialProfession) ? initialProfession : 'engenheiro';
      const blank = createBlankBriefing({
        ownerUid: user.uid,
        ownerEmail: user.email || '',
        ownerName: user.displayName || '',
        originMode: 'solicitacao_cliente',
        professionKey: prof,
      });
      if (initialPackage) {
        blank.packageInterest = initialPackage;
      }
      setDraft(blank);
      setStep(1);
    }
  }, [user, selectedRecord, loadingRequests, initialProfession, initialPackage]);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      setAuthError(formatGoogleSignInError(error));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleStartNew = () => {
    if (!user) return;
    setCreatingNew(true);
    setSelectedId(null);
    setActionError(null);
    setFeedbackMsg(null);
    const prof = isProfessionKey(initialProfession) ? initialProfession : 'engenheiro';
    const blank = createBlankBriefing({
      ownerUid: user.uid,
      ownerEmail: user.email || '',
      ownerName: user.displayName || '',
      originMode: 'solicitacao_cliente',
      professionKey: prof,
    });
    if (initialPackage) {
      blank.packageInterest = initialPackage;
    }
    setDraft(blank);
    setStep(1);
  };

  const handleSelectExisting = (id: string) => {
    setCreatingNew(false);
    setSelectedId(id);
    setActionError(null);
    setFeedbackMsg(null);
  };

  const handleApplySuggestions = () => {
    const preset = buildBriefingPreset(draft.professionKey, {
      requestCode: draft.requestCode,
      ownerUid: draft.ownerUid,
      ownerEmail: draft.ownerEmail,
      ownerName: draft.ownerName,
      originMode: 'solicitacao_cliente',
      status: 'rascunho',
      packageInterest: draft.packageInterest,
    });
    setDraft((prev) => ({
      ...preset,
      displayName: prev.displayName || preset.displayName,
      shortBrand: prev.shortBrand || preset.shortBrand,
      cityState: prev.cityState || preset.cityState,
      councilCode: prev.councilCode || preset.councilCode,
      whatsappNumber: prev.whatsappNumber || preset.whatsappNumber,
      phoneNumber: prev.phoneNumber || preset.phoneNumber,
      contactEmail: prev.contactEmail || preset.contactEmail,
      fullAddress: prev.fullAddress || preset.fullAddress,
    }));
    setFeedbackMsg(
      `Sugestões de ${getEffectiveProfessionLabel(draft)} aplicadas. Revise e personalize como preferir.`,
    );
  };

  const handleProfessionChange = (nextProf: ProjectProfessionKey) => {
    setDraft((prev) => {
      const nextProof = isEthicalRestrictedProfession(nextProf)
        ? 'bloco_etico'
        : prev.proofSectionMode;
      return {
        ...prev,
        professionKey: nextProf,
        proofSectionMode: nextProof,
      };
    });
  };

  const handleSaveDraft = async () => {
    if (loadingDetails) {
      setActionError('Aguarde o carregamento completo dos detalhes antes de salvar.');
      return;
    }
    setActionError(null);
    setFeedbackMsg(null);
    setSaving(true);
    try {
      const savedId = await saveClientProjectDraft(selectedRecord?.id ?? null, draft);
      setCreatingNew(false);
      setSelectedId(savedId);
      setFeedbackMsg('Rascunho salvo na sua conta Google. Você pode continuar depois.');
    } catch (err) {
      setActionError(
        formatProjectActionError(err, 'Não foi possível salvar o rascunho agora. Tente novamente.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitRequest = async () => {
    if (loadingDetails) {
      setActionError('Aguarde o carregamento completo dos detalhes antes de enviar.');
      return;
    }
    setActionError(null);
    setFeedbackMsg(null);

    if (draft.displayName.trim().length < 2) {
      setActionError('Informe seu nome profissional ou da empresa na Etapa 2 (Identidade).');
      setStep(2);
      return;
    }
    if (draft.whatsappNumber.replace(/\D/g, '').length < 8 && draft.contactEmail.trim().length < 5) {
      setActionError('Informe um WhatsApp ou e-mail válido na Etapa 3 (Contato).');
      setStep(3);
      return;
    }

    setSubmitting(true);
    try {
      const savedId = await submitClientProjectRequest(selectedRecord?.id ?? null, draft);
      setCreatingNew(false);
      setSelectedId(savedId);
      setFeedbackMsg(
        `Solicitação ${draft.requestCode} enviada com sucesso. Nossa equipe recebeu os dados e você acompanha cada etapa aqui.`,
      );
    } catch (err) {
      setActionError(
        formatProjectActionError(
          err,
          'Não foi possível enviar a solicitação agora. Salve como rascunho e tente novamente.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteDraft = async () => {
    if (!selectedRecord || selectedRecord.status !== 'rascunho') return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteProjectBriefing(selectedRecord.id);
      setSelectedId(null);
      setCreatingNew(false);
      setFeedbackMsg('Rascunho excluído.');
    } catch (err) {
      setActionError(formatProjectActionError(err, 'Não foi possível excluir este rascunho.'));
    } finally {
      setDeleting(false);
    }
  };

  const handleClientReview = async (decision: 'aprovado' | 'em_analise') => {
    if (!selectedRecord || selectedRecord.status !== 'aguardando_aprovacao') return;
    if (decision === 'em_analise' && revisionNoteInput.trim().length < 4) {
      setActionError('Descreva brevemente o ajuste desejado antes de devolver para revisão.');
      return;
    }
    setReviewing(true);
    setActionError(null);
    setFeedbackMsg(null);
    try {
      await submitClientProjectReview({
        briefing: selectedRecord,
        decision,
        revisionNote: revisionNoteInput,
      });
      setFeedbackMsg(
        decision === 'aprovado'
          ? 'Conteúdo aprovado! A equipe foi avisada para seguir com a publicação final.'
          : 'Pedido de ajuste enviado para a equipe.',
      );
    } catch (err) {
      setActionError(
        formatProjectActionError(err, 'Não foi possível registrar sua revisão agora.'),
      );
    } finally {
      setReviewing(false);
    }
  };

  const handleOpenClientStaging = async () => {
    if (!selectedRecord || !selectedRecord.stagingSlug) return;
    setActionError(null);
    setStagingLoading(true);
    setStagingModalOpen(true);
    try {
      const html = await fetchAuthenticatedStagingHtml(selectedRecord.id);
      setStagingHtml(html);
    } catch (err) {
      setStagingModalOpen(false);
      setActionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível abrir a homologação do seu site agora.',
      );
    } finally {
      setStagingLoading(false);
    }
  };

  const handleClientShareAction = async (options: { active?: boolean; rotate?: boolean }) => {
    if (!selectedRecord || !selectedRecord.stagingSlug) return;
    setShareBusy(true);
    setActionError(null);
    setFeedbackMsg(null);
    try {
      const res = await createOrToggleProjectShareLink({
        briefing: selectedRecord,
        active: options.active,
        rotate: options.rotate,
      });
      setFeedbackMsg(
        options.rotate
          ? 'Novo link compartilhável criado. O link anterior foi revogado.'
          : res.active
            ? 'Link compartilhável ativado. Você já pode enviá-lo para terceiros.'
            : 'Link compartilhável pausado. Apenas você logado continua vendo a homologação.',
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar o link compartilhável agora.',
      );
    } finally {
      setShareBusy(false);
    }
  };

  const handleCopyClientShareUrl = async (url: string) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShareUrl(true);
      window.setTimeout(() => setCopiedShareUrl(false), 1800);
    } catch {
      setActionError('Não foi possível copiar o link automaticamente.');
    }
  };

  if (!isOpen) {
    return null;
  }

  const isReadOnlyExisting = Boolean(selectedRecord && selectedRecord.status !== 'rascunho');
  const activeStatus: ProjectStatus = selectedRecord?.status || 'rascunho';
  const timelineIdx = Math.max(0, TIMELINE_ORDER.indexOf(activeStatus));
  const activeShareToken = shareLink?.token || selectedRecord?.stagingShareToken || '';
  const isShareActive = Boolean(shareLink ? shareLink.active : false);
  const clientShareUrl = activeShareToken
    ? `${window.location.origin}/homologacao/${activeShareToken}`
    : '';
  const isShareLockedByStatus = Boolean(
    selectedRecord && (selectedRecord.status === 'entregue' || selectedRecord.status === 'arquivado'),
  );

  return (
    <div
      id="project-request-overlay"
      className="fixed inset-0 z-[94] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-request-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[94svh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] shrink-0">
          <div className="min-w-0">
            <h2 id="project-request-title" className="text-lg font-bold tracking-tight">
              Solicitar Meu Site — Briefing Guiado
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Preencha em etapas, salve rascunho na sua conta Google e acompanhe a aprovação e entrega.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar solicitação de projeto"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {authError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg p-3">
              {authError}
            </p>
          )}
          {loadError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg p-3">
              {loadError}
            </p>
          )}
          {actionError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg p-3">
              {actionError}
            </p>
          )}
          {feedbackMsg && !actionError && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-lg p-3">
              {feedbackMsg}
            </p>
          )}

          {authChecking ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Verificando sua sessão Google...
            </div>
          ) : !user ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold">
                      Entre com sua conta Google para montar e acompanhar seu site
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      O login garante que apenas você e a equipe autorizada acessem os seus dados comerciais, permite salvar rascunhos em nuvem e libera a etapa de aprovação dos textos antes da publicação.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  id="project-google-signin-btn"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={signingIn}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 text-sm font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                >
                  <span>{signingIn ? 'Conectando...' : 'Entrar com conta Google e iniciar'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1">
                  <strong className="block text-sm">1. Briefing em 6 etapas</strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    Use sugestões automáticas para sua profissão ou marque os blocos onde deseja apoio de redação.
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1">
                  <strong className="block text-sm">2. Rascunho salvo na nuvem</strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    Continue de onde parou a qualquer momento antes de enviar o pedido definitivo.
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1">
                  <strong className="block text-sm">3. Revisão e entrega</strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    Confira os textos ajustados pela equipe e aprove diretamente por aqui antes do lançamento.
                  </span>
                </div>
              </div>
            </div>
          ) : loadingRequests ? (
            <div className="space-y-3">
              <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
              <div className="h-44 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
            </div>
          ) : (
            <>
              {/* Account & Request Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <strong className="text-slate-900 dark:text-slate-100">
                    {user.displayName || user.email}
                  </strong>
                  <span aria-hidden="true"> · </span>
                  <span className="tabular-nums">{draft.requestCode}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{PROJECT_STATUS_LABELS[activeStatus]}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {requests.map((item) => {
                    const active = !creatingNew && selectedRecord?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectExisting(item.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {item.requestCode} · {PROJECT_STATUS_LABELS[item.status]}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={handleStartNew}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Nova solicitação</span>
                  </button>
                </div>
              </div>

              {/* Timeline when submitted */}
              {isReadOnlyExisting && selectedRecord && (
                <section className="space-y-5">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold">
                        Andamento do projeto {selectedRecord.requestCode}
                      </h3>
                      <span className="text-xs font-semibold text-slate-600 dark:text-emerald-400">
                        {PROJECT_STATUS_LABELS[selectedRecord.status]}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
                      {TIMELINE_ORDER.map((stKey, idx) => {
                        const reached = idx <= timelineIdx;
                        const current = stKey === selectedRecord.status;
                        return (
                          <div
                            key={stKey}
                            className={`rounded-lg border p-2 text-[11px] leading-tight ${
                              current
                                ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950 font-bold'
                                : reached
                                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 font-semibold'
                                  : 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {PROJECT_STATUS_LABELS[stKey]}
                          </div>
                        );
                      })}
                    </div>

                    {selectedRecord.deliveredUrl && (
                      <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800">
                        <span className="text-xs font-semibold">
                          Seu site está publicado:
                        </span>
                        <a
                          href={selectedRecord.deliveredUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950"
                        >
                          <span>Abrir site entregue</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    )}
                  </div>

                  {/* Private Authenticated Homologação & Optional Revocable Share Link */}
                  {selectedRecord.stagingSlug && (
                    <div
                      id="client-staging-card"
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-4 sm:p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <Eye className="w-4 h-4 text-slate-700 dark:text-emerald-400" aria-hidden="true" />
                            <span>Homologação Privada do Seu Site</span>
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                            Sua versão em homologação só pode ser vista por você (logado) ou por quem receber o link compartilhável abaixo (sem indexação no Google).
                          </p>
                        </div>

                        <button
                          type="button"
                          id="client-open-staging-btn"
                          onClick={() => void handleOpenClientStaging()}
                          disabled={stagingLoading}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{stagingLoading ? 'Carregando...' : 'Visualizar meu site em homologação'}</span>
                        </button>
                      </div>

                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            Compartilhar com terceiros (opcional)
                          </span>
                          {!isShareLockedByStatus && (
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {activeShareToken
                                ? isShareActive
                                  ? 'Ativo'
                                  : 'Pausado'
                                : 'Privado (apenas você)'}
                            </span>
                          )}
                        </div>

                        {isShareLockedByStatus ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Projeto finalizado — criação e alteração de links de homologação encerradas.
                          </p>
                        ) : !activeShareToken ? (
                          <button
                            type="button"
                            id="client-create-share-btn"
                            onClick={() => void handleClientShareAction({ active: true })}
                            disabled={shareBusy}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{shareBusy ? 'Gerando...' : 'Gerar link compartilhável'}</span>
                          </button>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                              <input
                                type="text"
                                readOnly
                                aria-label="Link compartilhável com terceiros"
                                value={clientShareUrl}
                                onFocus={(e) => e.currentTarget.select()}
                                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131C31]"
                              />
                              <button
                                type="button"
                                onClick={() => void handleCopyClientShareUrl(clientShareUrl)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                              >
                                {copiedShareUrl ? (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                                    <span>Copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Copiar link</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleClientShareAction({ active: !isShareActive })}
                                disabled={shareBusy}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                              >
                                {isShareActive ? (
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
                                onClick={() => void handleClientShareAction({ active: true, rotate: true })}
                                disabled={shareBusy}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Trocar link (revogar anterior)</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Hybrid Client Content Approval Gate */}
                  {selectedRecord.status === 'aguardando_aprovacao' && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50/60 dark:bg-amber-950/20 p-5 space-y-4">
                      <div className="flex items-start gap-3">
                        <FileCheck2 className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="space-y-1">
                          <h3 className="text-sm font-bold">
                            Revisão final liberada — confira os textos antes da produção
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            Nossa equipe revisou os textos e a estrutura abaixo. Aprove para seguirmos com a publicação ou envie observações para ajuste.
                          </p>
                        </div>
                      </div>

                      {selectedRecord.adminReviewNote && (
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-3 text-xs">
                          <strong className="block mb-1">Observação da equipe:</strong>
                          <span className="text-slate-600 dark:text-slate-300">
                            {selectedRecord.adminReviewNote}
                          </span>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-3 space-y-1">
                          <strong className="block text-slate-500 dark:text-slate-400">
                            Capa e Apresentação
                          </strong>
                          <p className="font-bold">{selectedRecord.displayName}</p>
                          <p>{selectedRecord.heroTitle}</p>
                          <p className="text-slate-500 dark:text-slate-400">
                            {selectedRecord.heroSubtitle}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] p-3 space-y-1">
                          <strong className="block text-slate-500 dark:text-slate-400">
                            Sobre e Serviços ({selectedRecord.services.length})
                          </strong>
                          <p className="line-clamp-3">{selectedRecord.aboutBio}</p>
                          <p className="text-slate-500 dark:text-slate-400">
                            {selectedRecord.services.map((s) => s.title).join(' · ')}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label htmlFor="client-revision-note" className="block text-xs font-semibold">
                          Observação ou pedido de ajuste (obrigatório caso peça revisão)
                        </label>
                        <textarea
                          id="client-revision-note"
                          rows={2}
                          maxLength={600}
                          value={revisionNoteInput}
                          onChange={(e) => setRevisionNoteInput(e.target.value)}
                          placeholder="Ex.: Tudo ótimo, ou: gostaria de alterar o subtítulo da capa..."
                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => void handleClientReview('aprovado')}
                          disabled={reviewing}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          <span>{reviewing ? 'Salvando...' : 'Aprovar conteúdo para produção'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleClientReview('em_analise')}
                          disabled={reviewing}
                          className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                        >
                          Solicitar ajuste
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Read-only summary of sent briefing */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Área e Cidade</span>
                      <p className="font-semibold mt-0.5">
                        {getEffectiveProfessionLabel(selectedRecord)} ·{' '}
                        {selectedRecord.cityState || 'A definir'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Profissional / Marca</span>
                      <p className="font-semibold mt-0.5">
                        {selectedRecord.displayName || '—'} · {selectedRecord.councilCode || 'Sem registro'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Pacote e Domínio</span>
                      <p className="font-semibold mt-0.5">
                        {PACKAGE_LABELS[selectedRecord.packageInterest]} ·{' '}
                        {DOMAIN_PREFERENCE_LABELS[selectedRecord.domainPreference]}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Contato informado</span>
                      <p className="font-semibold mt-0.5">
                        {selectedRecord.whatsappNumber || '—'} · {selectedRecord.contactEmail || '—'}
                      </p>
                    </div>
                  </div>
                </section>
              )}

              {/* Editable 6-Step Wizard (only while draft) */}
              {!isReadOnlyExisting && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1120]">
                      {WIZARD_STEPS.map((item) => (
                        <button
                          key={item.num}
                          type="button"
                          onClick={() => setStep(item.num)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                            step === item.num
                              ? 'bg-white dark:bg-[#1A2540] text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {item.num}. {item.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      id="wizard-apply-suggestions-btn"
                      onClick={handleApplySuggestions}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Preencher sugestões da área</span>
                    </button>
                  </div>

                  {/* Step 1: Area & Positioning */}
                  {step === 1 && (
                    <section className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="cli-prof" className="block text-xs font-semibold">
                            Área de atuação / modelo base
                          </label>
                          <select
                            id="cli-prof"
                            value={draft.professionKey}
                            onChange={(e) =>
                              handleProfessionChange(e.target.value as ProjectProfessionKey)
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          >
                            {PROJECT_PROFESSIONS.map((k) => (
                              <option key={k} value={k}>
                                {PROJECT_PROFESSION_LABELS[k]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor="cli-modality" className="block text-xs font-semibold">
                            Modalidade de atendimento
                          </label>
                          <select
                            id="cli-modality"
                            value={draft.serviceModality}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                serviceModality: e.target.value as ServiceModality,
                              }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          >
                            {SERVICE_MODALITIES.map((m) => (
                              <option key={m} value={m}>
                                {SERVICE_MODALITY_LABELS[m]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {draft.professionKey === 'outro' && (
                        <div className="space-y-1.5">
                          <label htmlFor="cli-custom-prof" className="block text-xs font-semibold">
                            Qual é a sua profissão / especialidade?
                          </label>
                          <input
                            id="cli-custom-prof"
                            type="text"
                            maxLength={80}
                            value={draft.customProfessionLabel}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, customProfessionLabel: e.target.value }))
                            }
                            placeholder="Ex.: Dentista, Corretor de Imóveis, Consultor Financeiro..."
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label htmlFor="cli-city" className="block text-xs font-semibold">
                          Cidade e Estado de atuação
                        </label>
                        <input
                          id="cli-city"
                          type="text"
                          maxLength={80}
                          value={draft.cityState}
                          onChange={(e) => setDraft((p) => ({ ...p, cityState: e.target.value }))}
                          placeholder="Ex.: Curitiba/PR ou Atendimento Online Nacional"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                        />
                      </div>
                    </section>
                  )}

                  {/* Step 2: Identity & Authority */}
                  {step === 2 && (
                    <section className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="cli-display-name" className="block text-xs font-semibold">
                            Nome completo ou nome do escritório
                          </label>
                          <input
                            id="cli-display-name"
                            type="text"
                            maxLength={120}
                            value={draft.displayName}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, displayName: e.target.value }))
                            }
                            placeholder="Ex.: Eng. Marcelo Tavares"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="cli-council" className="block text-xs font-semibold">
                            Registro no conselho profissional (se aplicável)
                          </label>
                          <input
                            id="cli-council"
                            type="text"
                            maxLength={80}
                            value={draft.councilCode}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, councilCode: e.target.value }))
                            }
                            placeholder="Ex.: CREA-PR 148.920/D, OAB/RS..."
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="cli-short-brand" className="block text-xs font-semibold">
                            Nome curto para barra superior
                          </label>
                          <input
                            id="cli-short-brand"
                            type="text"
                            maxLength={60}
                            value={draft.shortBrand}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, shortBrand: e.target.value }))
                            }
                            placeholder="Ex.: Tavares Engenharia"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="cli-specialty" className="block text-xs font-semibold">
                            Especialidade principal (subtítulo curto)
                          </label>
                          <input
                            id="cli-specialty"
                            type="text"
                            maxLength={140}
                            value={draft.specialtyHeadline}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, specialtyHeadline: e.target.value }))
                            }
                            placeholder="Ex.: Engenharia Civil, Laudos e Projetos"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="cli-hero-title" className="block text-xs font-semibold">
                          Título principal da capa
                        </label>
                        <input
                          id="cli-hero-title"
                          type="text"
                          maxLength={180}
                          value={draft.heroTitle}
                          onChange={(e) => setDraft((p) => ({ ...p, heroTitle: e.target.value }))}
                          placeholder="Frase principal de posicionamento"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="cli-hero-sub" className="block text-xs font-semibold">
                          Subtítulo de apoio da capa
                        </label>
                        <textarea
                          id="cli-hero-sub"
                          rows={2}
                          maxLength={360}
                          value={draft.heroSubtitle}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, heroSubtitle: e.target.value }))
                          }
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                        />
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label htmlFor="cli-about-bio" className="text-xs font-semibold">
                            Sobre você / trajetória profissional
                          </label>
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={draft.needsCopyHelp.about}
                              onChange={(e) =>
                                setDraft((p) => ({
                                  ...p,
                                  needsCopyHelp: { ...p.needsCopyHelp, about: e.target.checked },
                                }))
                              }
                            />
                            <span>Preciso de apoio para redigir</span>
                          </label>
                        </div>
                        <textarea
                          id="cli-about-bio"
                          rows={3}
                          maxLength={1000}
                          value={draft.aboutBio}
                          onChange={(e) => setDraft((p) => ({ ...p, aboutBio: e.target.value }))}
                          placeholder="Conte sua formação, experiência e diferenciais..."
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                        />
                      </div>
                    </section>
                  )}

                  {/* Step 3: Contact, Domain & Social */}
                  {step === 3 && (
                    <section className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="cli-wa" className="block text-xs font-semibold">
                            WhatsApp oficial (com DDD)
                          </label>
                          <input
                            id="cli-wa"
                            type="text"
                            maxLength={40}
                            value={draft.whatsappNumber}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, whatsappNumber: e.target.value }))
                            }
                            placeholder="(41) 99999-0000"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="cli-phone" className="block text-xs font-semibold">
                            Telefone fixo / ligação (opcional)
                          </label>
                          <input
                            id="cli-phone"
                            type="text"
                            maxLength={40}
                            value={draft.phoneNumber}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, phoneNumber: e.target.value }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="cli-email" className="block text-xs font-semibold">
                            E-mail de contato no site
                          </label>
                          <input
                            id="cli-email"
                            type="email"
                            maxLength={140}
                            value={draft.contactEmail}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, contactEmail: e.target.value }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="cli-address" className="block text-xs font-semibold">
                            Endereço completo (para exibição e Google Maps)
                          </label>
                          <input
                            id="cli-address"
                            type="text"
                            maxLength={200}
                            value={draft.fullAddress}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, fullAddress: e.target.value }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="cli-hours" className="block text-xs font-semibold">
                            Horários de atendimento
                          </label>
                          <input
                            id="cli-hours"
                            type="text"
                            maxLength={120}
                            value={draft.serviceHours}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, serviceHours: e.target.value }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                      </div>

                      <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.hideExactAddress}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, hideExactAddress: e.target.checked }))
                          }
                        />
                        <span>Prefiro exibir apenas cidade/região (sem endereço completo)</span>
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="cli-domain-pref" className="block text-xs font-semibold">
                            Escolha do endereço (domínio)
                          </label>
                          <select
                            id="cli-domain-pref"
                            value={draft.domainPreference}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                domainPreference: e.target.value as DomainPreference,
                              }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          >
                            {Object.entries(DOMAIN_PREFERENCE_LABELS).map(([k, label]) => (
                              <option key={k} value={k}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor="cli-desired-domain" className="block text-xs font-semibold">
                            Domínio pretendido ou nome do link
                          </label>
                          <input
                            id="cli-desired-domain"
                            type="text"
                            maxLength={140}
                            value={draft.desiredDomain}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, desiredDomain: e.target.value }))
                            }
                            placeholder="Ex.: tavaresengenharia.com.br"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="cli-form-behavior" className="block text-xs font-semibold">
                          Destino do formulário de contato do seu site
                        </label>
                        <select
                          id="cli-form-behavior"
                          value={draft.formBehavior}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              formBehavior: e.target.value as FormBehavior,
                            }))
                          }
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                        >
                          {Object.entries(FORM_BEHAVIOR_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </section>
                  )}

                  {/* Step 4: Content & Ethics */}
                  {step === 4 && (
                    <section className="space-y-5">
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Serviços exibidos ({draft.services.length}/6)
                          </span>
                          <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.needsCopyHelp.services}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    needsCopyHelp: {
                                      ...p.needsCopyHelp,
                                      services: e.target.checked,
                                    },
                                  }))
                                }
                              />
                              <span>Apoio para redigir</span>
                            </label>
                            {draft.services.length < 6 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraft((p) => ({
                                    ...p,
                                    services: [
                                      ...p.services,
                                      { icon: 'doc', title: '', description: '' },
                                    ],
                                  }))
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Adicionar serviço</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="space-y-2">
                          {draft.services.map((srv, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-start"
                            >
                              <input
                                type="text"
                                maxLength={80}
                                value={srv.title}
                                onChange={(e) =>
                                  setDraft((p) => {
                                    const next = [...p.services];
                                    next[idx] = { ...next[idx], title: e.target.value };
                                    return { ...p, services: next };
                                  })
                                }
                                placeholder={`Serviço ${idx + 1}`}
                                className="sm:col-span-4 px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                              />
                              <input
                                type="text"
                                maxLength={260}
                                value={srv.description}
                                onChange={(e) =>
                                  setDraft((p) => {
                                    const next = [...p.services];
                                    next[idx] = { ...next[idx], description: e.target.value };
                                    return { ...p, services: next };
                                  })
                                }
                                placeholder="Descrição curta do serviço"
                                className="sm:col-span-7 px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setDraft((p) => ({
                                    ...p,
                                    services: p.services.filter((_, i) => i !== idx),
                                  }))
                                }
                                aria-label="Remover serviço"
                                className="sm:col-span-1 p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded cursor-pointer justify-self-end"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Prova social ou Bloco Ético
                        </span>
                        {isEthicalRestrictedProfession(draft.professionKey) && (
                          <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-2.5">
                            Conselhos como OAB e CRP restringem depoimentos de clientes/pacientes. Recomendamos manter o Bloco Ético Informativo.
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((p) => ({ ...p, proofSectionMode: 'bloco_etico' }))
                            }
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                              draft.proofSectionMode === 'bloco_etico'
                                ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            Bloco Ético Informativo
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((p) => ({ ...p, proofSectionMode: 'depoimentos' }))
                            }
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                              draft.proofSectionMode === 'depoimentos'
                                ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            Depoimentos Reais Autorizados
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Dúvidas Frequentes ({draft.faqs.length}/5)
                          </span>
                          <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.needsCopyHelp.faq}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    needsCopyHelp: { ...p.needsCopyHelp, faq: e.target.checked },
                                  }))
                                }
                              />
                              <span>Sugerir FAQ para minha área</span>
                            </label>
                            {draft.faqs.length < 5 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraft((p) => ({
                                    ...p,
                                    faqs: [...p.faqs, { question: '', answer: '' }],
                                  }))
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Adicionar dúvida</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {draft.faqs.map((f, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                maxLength={160}
                                value={f.question}
                                onChange={(e) =>
                                  setDraft((p) => {
                                    const next = [...p.faqs];
                                    next[idx] = { ...next[idx], question: e.target.value };
                                    return { ...p, faqs: next };
                                  })
                                }
                                placeholder={`Pergunta ${idx + 1}`}
                                className="flex-1 px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setDraft((p) => ({
                                    ...p,
                                    faqs: p.faqs.filter((_, i) => i !== idx),
                                  }))
                                }
                                aria-label="Remover dúvida"
                                className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            <textarea
                              rows={2}
                              maxLength={420}
                              value={f.answer}
                              onChange={(e) =>
                                setDraft((p) => {
                                  const next = [...p.faqs];
                                  next[idx] = { ...next[idx], answer: e.target.value };
                                  return { ...p, faqs: next };
                                })
                              }
                              placeholder="Resposta objetiva"
                              className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Step 5: Visual & Media */}
                  {step === 5 && (
                    <section className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="cli-color-mode" className="block text-xs font-semibold">
                            Tema inicial do seu site
                          </label>
                          <select
                            id="cli-color-mode"
                            value={draft.initialColorMode}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                initialColorMode: e.target.value === 'light' ? 'light' : 'dark',
                              }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          >
                            <option value="dark">Escuro</option>
                            <option value="light">Claro</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor="cli-accent-hex" className="block text-xs font-semibold">
                            Cor de destaque
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              id="cli-accent-hex"
                              type="color"
                              value={draft.accentColorHex}
                              onChange={(e) =>
                                setDraft((p) => ({
                                  ...p,
                                  accentColorHex: e.target.value.toUpperCase(),
                                }))
                              }
                              className="w-10 h-9 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                            />
                            <span className="text-xs font-mono tabular-nums">
                              {draft.accentColorHex}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor="cli-font-style" className="block text-xs font-semibold">
                            Estilo tipográfico
                          </label>
                          <select
                            id="cli-font-style"
                            value={draft.fontStyle}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                fontStyle: e.target.value as FontStyleChoice,
                              }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          >
                            <option value="tecnica_sans">Moderna / Técnica (Sans)</option>
                            <option value="editorial_serif">Clássica / Editorial (Serifada)</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="cli-fx" className="block text-xs font-semibold">
                            Efeito de fundo da capa
                          </label>
                          <select
                            id="cli-fx"
                            value={draft.heroFxMode}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                heroFxMode: e.target.value as HeroFxChoice,
                              }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          >
                            {HERO_FX_CHOICES.map((fx) => (
                              <option key={fx} value={fx}>
                                {FX_LABELS[fx]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <label htmlFor="cli-emblem-op" className="text-xs font-semibold">
                              Emblema central da capa ({draft.emblemOpacity}%)
                            </label>
                            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.showHeroEmblem}
                                onChange={(e) =>
                                  setDraft((p) => ({ ...p, showHeroEmblem: e.target.checked }))
                                }
                              />
                              <span>Exibir</span>
                            </label>
                          </div>
                          <input
                            id="cli-emblem-op"
                            type="range"
                            min={0}
                            max={100}
                            value={draft.emblemOpacity}
                            disabled={!draft.showHeroEmblem}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, emblemOpacity: Number(e.target.value) }))
                            }
                            className="w-full accent-slate-900 dark:accent-emerald-400 cursor-pointer"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label htmlFor="cli-photo-status" className="block text-xs font-semibold">
                            Foto profissional e mídia
                          </label>
                          <select
                            id="cli-photo-status"
                            value={draft.photoStatus}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                photoStatus: e.target.value as PhotoStatus,
                              }))
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          >
                            {Object.entries(PHOTO_STATUS_LABELS).map(([k, label]) => (
                              <option key={k} value={k}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor="cli-photo-url" className="block text-xs font-semibold">
                            Link da foto (opcional)
                          </label>
                          <input
                            id="cli-photo-url"
                            type="text"
                            maxLength={300}
                            value={draft.photoUrl}
                            onChange={(e) => setDraft((p) => ({ ...p, photoUrl: e.target.value }))}
                            placeholder="https://... (ou envie depois no atendimento)"
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                          />
                        </div>
                      </div>
                    </section>
                  )}

                  {/* Step 6: Scope & Submit */}
                  {step === 6 && (
                    <section className="space-y-4">
                      <div className="space-y-1.5">
                        <label htmlFor="cli-pkg" className="block text-xs font-semibold">
                          Estrutura base desejada
                        </label>
                        <select
                          id="cli-pkg"
                          value={draft.packageInterest}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              packageInterest: e.target.value as PackageInterest,
                            }))
                          }
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                        >
                          {(['essencial', 'profissional', 'completo', 'nao_definido'] as const).map(
                            (k) => (
                              <option key={k} value={k}>
                                {PACKAGE_LABELS[k]}
                              </option>
                            ),
                          )}
                        </select>
                      </div>

                      <div className="space-y-2">
                        <span className="block text-xs font-semibold">
                          Recursos adicionais para orçamento (opcional)
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {EXTRA_FEATURE_KEYS.map((key) => {
                            const checked = draft.extraFeatures.includes(key);
                            return (
                              <label
                                key={key}
                                className="flex items-center gap-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 cursor-pointer"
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
                                />
                                <span>{EXTRA_FEATURE_LABELS[key]}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <label className="flex items-center gap-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 p-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.acceptFooterCredit}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, acceptFooterCredit: e.target.checked }))
                          }
                        />
                        <span>
                          Manter crédito discreto de desenvolvimento no rodapé (recomendado)
                        </span>
                      </label>

                      <div className="space-y-1.5">
                        <label htmlFor="cli-notes" className="block text-xs font-semibold">
                          Observações adicionais ou referências visuais
                        </label>
                        <textarea
                          id="cli-notes"
                          rows={3}
                          maxLength={1000}
                          value={draft.additionalNotes}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, additionalNotes: e.target.value }))
                          }
                          placeholder="Algum detalhe especial do seu atendimento, prazo ou referência?"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                        />
                      </div>
                    </section>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom action bar */}
        {user && !isReadOnlyExisting && !loadingRequests && (
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.max(1, s - 1))}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Anterior</span>
                </button>
              )}
              {step < 6 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(6, s + 1))}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] cursor-pointer"
                >
                  <span>Próxima etapa</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              {selectedRecord?.status === 'rascunho' && (
                <button
                  type="button"
                  onClick={() => void handleDeleteDraft()}
                  disabled={deleting}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Excluir rascunho</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                id="client-save-draft-btn"
                onClick={() => void handleSaveDraft()}
                disabled={saving || submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{saving ? 'Salvando...' : 'Salvar rascunho'}</span>
              </button>

              <button
                type="button"
                id="client-submit-project-btn"
                onClick={() => void handleSubmitRequest()}
                disabled={saving || submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <span>Enviando...</span>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Enviar solicitação</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {stagingModalOpen && selectedRecord && (
        <div
          id="client-staging-preview-overlay"
          className="fixed inset-0 z-[96] flex flex-col p-3 sm:p-5 bg-slate-950/85 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="client-staging-preview-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setStagingModalOpen(false);
          }}
        >
          <div className="flex-1 flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] overflow-hidden shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31]">
              <div className="min-w-0">
                <h3 id="client-staging-preview-title" className="text-sm font-bold truncate">
                  Homologação do Projeto {selectedRecord.requestCode}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Prévia real em ambiente isolado (sem indexação no Google).
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStagingViewport('desktop')}
                  aria-label="Visualizar homologação em desktop"
                  className={`p-1.5 rounded border cursor-pointer ${
                    stagingViewport === 'desktop'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setStagingViewport('mobile')}
                  aria-label="Visualizar homologação em celular"
                  className={`p-1.5 rounded border cursor-pointer ${
                    stagingViewport === 'mobile'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setStagingModalOpen(false)}
                  aria-label="Fechar homologação do site"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Fechar</span>
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 dark:bg-[#0B1120] p-2 sm:p-4 flex justify-center overflow-hidden">
              {stagingLoading ? (
                <div className="self-center text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Carregando sua versão em homologação...
                </div>
              ) : (
                <iframe
                  title={`Homologação ${selectedRecord.requestCode}`}
                  srcDoc={prepareSrcDocHtml(
                    stagingHtml,
                    typeof window !== 'undefined' ? window.location.origin : '',
                  )}
                  sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
                  className={`h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white transition-all ${
                    stagingViewport === 'mobile' ? 'w-[375px]' : 'w-full'
                  }`}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
