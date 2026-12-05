import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { VALID_PROFESSIONS } from '../analytics/metrics';
import {
  createOrToggleProjectShareLink,
  deleteProjectBriefing,
  fetchAuthenticatedStagingHtml,
  loadProjectBriefingDetails,
  provisionAdminStagingFolder,
  saveAdminProjectBriefing,
  subscribeAllProjectRequests,
  subscribeStagingShareLink,
} from '../firebase/client';
import { formatFirestoreActionError } from '../firebase/errors';
import { buildClientPreviewHtml, prepareSrcDocHtml } from '../projects/previewGenerator';
import {
  buildBriefingPreset,
  buildProductionPromptText,
  createBlankBriefing,
  DOMAIN_PREFERENCE_LABELS,
  FORM_BEHAVIOR_LABELS,
  generateProjectRequestCode,
  getEffectiveProfessionLabel,
  PILOT_STAGING_SLUGS,
  PROJECT_ORIGIN_LABELS,
  PROJECT_PROFESSION_LABELS,
  PROJECT_PROFESSIONS,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUSES,
  sanitizeProjectBriefing,
  sanitizeStagingSlug,
  SERVICE_MODALITIES,
  SERVICE_MODALITY_LABELS,
  suggestStagingSlugFromName,
  type DomainPreference,
  type FormBehavior,
  type ProjectBriefing,
  type ProjectBriefingInput,
  type ProjectProfessionKey,
  type ProjectStatus,
  type ServiceModality,
  type StagingShareLinkRecord,
} from '../projects/projectBriefing';
import { BriefingScopeSection } from './projects/BriefingScopeSection';
import { BriefingVisualSection } from './projects/BriefingVisualSection';
import { BRIEFING_STEPS, type BriefingStepNumber } from './projects/projectFormConstants';
import { ShareLinkControls } from './projects/ShareLinkControls';
import { StagingPreviewModal } from './projects/StagingPreviewModal';

interface AdminProjectBuilderProps {
  user: User;
  onProjectsCountChange?: (count: number) => void;
}

type EditorSection = BriefingStepNumber;
type OutputTab = 'preview' | 'prompt' | 'json';

function getQueueStatusBadgeStyle(item: ProjectBriefing): { label: string; className: string } {
  if (item.originMode === 'simulacao_admin' && item.status === 'rascunho') {
    return {
      label: 'Simulação',
      className: 'bg-sky-100 text-sky-800 dark:bg-[#00354A] dark:text-[#38BDF8]',
    };
  }
  switch (item.status) {
    case 'aprovado':
    case 'em_producao':
    case 'entregue':
      return {
        label: PROJECT_STATUS_LABELS[item.status],
        className: 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]',
      };
    case 'enviado':
    case 'em_analise':
    case 'aguardando_aprovacao':
      return {
        label: PROJECT_STATUS_LABELS[item.status],
        className: 'bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#F59E0B]',
      };
    case 'arquivado':
      return {
        label: PROJECT_STATUS_LABELS[item.status],
        className: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-400',
      };
    default:
      return {
        label: PROJECT_STATUS_LABELS[item.status],
        className: 'bg-sky-100 text-sky-800 dark:bg-[#00354A] dark:text-[#38BDF8]',
      };
  }
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function AdminProjectBuilder({
  user,
  onProjectsCountChange,
}: AdminProjectBuilderProps) {
  const [requests, setRequests] = useState<ProjectBriefing[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [autoLoadedOnce, setAutoLoadedOnce] = useState(false);

  const [draft, setDraft] = useState<ProjectBriefingInput>(() =>
    buildBriefingPreset('engenheiro', {
      requestCode: generateProjectRequestCode('SIM'),
      ownerUid: user.uid,
      ownerEmail: user.email || '',
      ownerName: user.displayName || 'Administrador',
      originMode: 'simulacao_admin',
      status: 'rascunho',
    }),
  );

  const [section, setSection] = useState<EditorSection>(1);
  const [outputTab, setOutputTab] = useState<OutputTab>('preview');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'preview' | 'prompt' | 'json' | 'shareUrl' | null>(null);

  const [shareLink, setShareLink] = useState<StagingShareLinkRecord | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [stagingModalOpen, setStagingModalOpen] = useState(false);
  const [stagingLoading, setStagingLoading] = useState(false);
  const [stagingHtml, setStagingHtml] = useState('');
  const [stagingViewport, setStagingViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [savedSnapshotJson, setSavedSnapshotJson] = useState<string | null>(null);
  const latestLoadIdRef = useRef<string | null>(null);

  useEffect(() => {
    setLoadingList(true);
    const unsub = subscribeAllProjectRequests(
      (items) => {
        setRequests(items);
        onProjectsCountChange?.(items.length);
        setLoadingList(false);
        setListError(null);

        if (!autoLoadedOnce) {
          setAutoLoadedOnce(true);
          const pendingClient =
            items.find(
              (item) =>
                item.originMode === 'solicitacao_cliente' &&
                (item.status === 'enviado' ||
                  item.status === 'em_analise' ||
                  item.status === 'aprovado'),
            ) || items[0];
          if (pendingClient) {
            setSelectedId(pendingClient.id);
            latestLoadIdRef.current = pendingClient.id;
            setDraft({ ...pendingClient });
            setLoadingDetails(true);
            void loadProjectBriefingDetails(pendingClient)
              .then((full) => {
                if (latestLoadIdRef.current === pendingClient.id) {
                  setDraft({ ...full });
                  setSavedSnapshotJson(JSON.stringify(sanitizeProjectBriefing(full)));
                }
              })
              .catch((err) => {
                if (latestLoadIdRef.current === pendingClient.id) {
                  setActionError(
                    formatFirestoreActionError(
                      err,
                      'Não foi possível carregar os detalhes completos deste projeto.',
                    ),
                  );
                }
              })
              .finally(() => {
                if (latestLoadIdRef.current === pendingClient.id) {
                  setLoadingDetails(false);
                }
              });
          }
        }
      },
      (err) => {
        setLoadingList(false);
        setListError(
          formatFirestoreActionError(err, 'Não foi possível carregar a fila de solicitações agora.'),
        );
      },
    );
    return unsub;
  }, [autoLoadedOnce, onProjectsCountChange]);

  const selectedRecord = useMemo(
    () => (selectedId ? requests.find((r) => r.id === selectedId) || null : null),
    [requests, selectedId],
  );

  useEffect(() => {
    const token = selectedRecord?.stagingShareToken || '';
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
  }, [selectedRecord?.stagingShareToken]);

  useEffect(() => {
    if (!stagingModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStagingModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stagingModalOpen]);

  const clientQueueCount = useMemo(
    () =>
      requests.filter(
        (r) =>
          r.originMode === 'solicitacao_cliente' &&
          (r.status === 'enviado' || r.status === 'em_analise' || r.status === 'aprovado'),
      ).length,
    [requests],
  );

  const previewHtml = useMemo(() => buildClientPreviewHtml(draft), [draft]);
  const promptText = useMemo(() => buildProductionPromptText(draft), [draft]);
  const jsonText = useMemo(
    () => JSON.stringify(sanitizeProjectBriefing(draft), null, 2),
    [draft],
  );
  const previewDomainLabel = useMemo(() => {
    const customDomain = draft.desiredDomain?.trim();
    if (customDomain) return customDomain;
    const slug =
      sanitizeStagingSlug(draft.stagingSlug) ||
      suggestStagingSlugFromName(draft.displayName, draft.requestCode);
    return `${slug}.am.dev`;
  }, [draft.desiredDomain, draft.stagingSlug, draft.displayName, draft.requestCode]);

  const handleLoadRecord = (item: ProjectBriefing) => {
    setSelectedId(item.id);
    latestLoadIdRef.current = item.id;
    setDraft({ ...item });
    setFeedback(`Carregando detalhes completos de ${item.requestCode}...`);
    setActionError(null);
    setLoadingDetails(true);
    void loadProjectBriefingDetails(item)
      .then((full) => {
        if (latestLoadIdRef.current !== item.id) return;
        setDraft({ ...full });
        setSavedSnapshotJson(JSON.stringify(sanitizeProjectBriefing(full)));
        setFeedback(`Solicitação ${full.requestCode} carregada no editor.`);
      })
      .catch((err) => {
        if (latestLoadIdRef.current !== item.id) return;
        setFeedback(null);
        setActionError(
          formatFirestoreActionError(
            err,
            'Não foi possível carregar os detalhes completos deste projeto.',
          ),
        );
      })
      .finally(() => {
        if (latestLoadIdRef.current === item.id) {
          setLoadingDetails(false);
        }
      });
  };

  const handleStartManual = () => {
    latestLoadIdRef.current = null;
    setLoadingDetails(false);
    setSelectedId(null);
    setSavedSnapshotJson(null);
    setDraft(
      createBlankBriefing({
        ownerUid: user.uid,
        ownerEmail: user.email || '',
        ownerName: user.displayName || 'Administrador',
        originMode: 'manual_admin',
        professionKey: 'engenheiro',
      }),
    );
    setSection(1);
    setFeedback('Novo briefing manual iniciado. Preencha os dados do cliente.');
    setActionError(null);
  };

  const handleSimulateProfession = (prof: ProjectProfessionKey) => {
    latestLoadIdRef.current = null;
    setLoadingDetails(false);
    setSelectedId(null);
    setSavedSnapshotJson(null);
    const preset = buildBriefingPreset(prof, {
      requestCode: generateProjectRequestCode('SIM'),
      ownerUid: user.uid,
      ownerEmail: user.email || '',
      ownerName: user.displayName || 'Administrador',
      originMode: 'simulacao_admin',
      status: 'rascunho',
    });
    const suggestedSlug =
      prof === 'engenheiro'
        ? 'eng-marcelo-tavares'
        : suggestStagingSlugFromName(preset.displayName, preset.requestCode);
    setDraft({
      ...preset,
      stagingSlug: suggestedSlug,
    });
    setFeedback(
      `Simulação de ${PROJECT_PROFESSION_LABELS[prof]} carregada. Edite manualmente ou salve no banco para criar/sincronizar a pasta clientes/${suggestedSlug}/ e visualizar.`,
    );
    setActionError(null);
  };

  const handleSave = async (overrideStatus?: ProjectStatus) => {
    if (loadingDetails) {
      setActionError('Aguarde o carregamento completo dos detalhes antes de salvar.');
      return;
    }
    setSaving(true);
    setActionError(null);
    setFeedback(null);
    try {
      const nextInput: ProjectBriefingInput = sanitizeProjectBriefing(
        overrideStatus ? { ...draft, status: overrideStatus } : draft,
      );
      const savedId = await saveAdminProjectBriefing(selectedId, nextInput);
      setSelectedId(savedId);
      setDraft(nextInput);
      setSavedSnapshotJson(JSON.stringify(nextInput));

      let folderNote = '';
      if (nextInput.stagingSlug) {
        try {
          const prov = await provisionAdminStagingFolder(nextInput.stagingSlug, nextInput);
          folderNote = prov.created
            ? ` e pasta clientes/${prov.slug}/ criada`
            : ` e pasta clientes/${prov.slug}/ atualizada`;
        } catch (provErr) {
          setActionError(
            provErr instanceof Error
              ? provErr.message
              : `Briefing salvo, mas não foi possível criar a pasta clientes/${nextInput.stagingSlug}/.`,
          );
          return;
        }
      }

      setFeedback(
        overrideStatus === 'aguardando_aprovacao'
          ? `Briefing ${nextInput.requestCode} enviado para aprovação do cliente${folderNote}.`
          : `Briefing ${nextInput.requestCode} salvo no Firestore${folderNote}.`,
      );
    } catch (err) {
      setActionError(
        formatFirestoreActionError(err, 'Não foi possível salvar este projeto no Firestore.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAsNew = async () => {
    if (loadingDetails) {
      setActionError('Aguarde o carregamento completo dos detalhes antes de duplicar.');
      return;
    }
    setSaving(true);
    setActionError(null);
    setFeedback(null);
    try {
      const nextCode = generateProjectRequestCode(
        draft.originMode === 'simulacao_admin' ? 'SIM' : 'ADM',
      );
      const copyInput: ProjectBriefingInput = sanitizeProjectBriefing({
        ...draft,
        requestCode: nextCode,
        ownerUid: user.uid,
        ownerEmail: user.email || '',
        ownerName: user.displayName || 'Administrador',
      });
      const savedId = await saveAdminProjectBriefing(null, copyInput);
      setSelectedId(savedId);
      setDraft(copyInput);
      setSavedSnapshotJson(JSON.stringify(copyInput));

      let folderNote = '';
      if (copyInput.stagingSlug) {
        try {
          const prov = await provisionAdminStagingFolder(copyInput.stagingSlug, copyInput);
          folderNote = prov.created
            ? ` e pasta clientes/${prov.slug}/ criada`
            : ` e pasta clientes/${prov.slug}/ atualizada`;
        } catch (provErr) {
          setActionError(
            provErr instanceof Error
              ? provErr.message
              : `Registro duplicado, mas não foi possível criar a pasta clientes/${copyInput.stagingSlug}/.`,
          );
          return;
        }
      }

      setFeedback(`Novo registro ${copyInput.requestCode} salvo no Firestore${folderNote}.`);
    } catch (err) {
      setActionError(
        formatFirestoreActionError(err, 'Não foi possível criar uma cópia no Firestore.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteProjectBriefing(selectedId);
      setSelectedId(null);
      setSavedSnapshotJson(null);
      handleSimulateProfession('engenheiro');
      setFeedback('Registro removido.');
    } catch (err) {
      setActionError(
        formatFirestoreActionError(err, 'Não foi possível excluir este registro.'),
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleCopy = async (kind: 'preview' | 'prompt' | 'json' | 'shareUrl') => {
    const activeToken = shareLink?.token || selectedRecord?.stagingShareToken || '';
    const content =
      kind === 'preview'
        ? previewHtml
        : kind === 'prompt'
          ? promptText
          : kind === 'json'
            ? jsonText
            : `${window.location.origin}/homologacao/${activeToken}`;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      setActionError('Não foi possível copiar automaticamente.');
    }
  };

  const savedSlugFromSnapshot = useMemo(() => {
    if (!savedSnapshotJson) return '';
    try {
      return sanitizeStagingSlug(
        (JSON.parse(savedSnapshotJson) as Partial<ProjectBriefingInput>).stagingSlug,
      );
    } catch {
      return '';
    }
  }, [savedSnapshotJson]);

  const effectiveSavedSlug = selectedRecord?.stagingSlug || savedSlugFromSnapshot || '';

  const handleOpenStagingModal = async () => {
    if (!selectedId || !effectiveSavedSlug) return;
    setActionError(null);
    setStagingLoading(true);
    setStagingModalOpen(true);
    try {
      const html = await fetchAuthenticatedStagingHtml(selectedId);
      setStagingHtml(html);
    } catch (err) {
      setStagingModalOpen(false);
      setActionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível abrir a homologação real deste projeto.',
      );
    } finally {
      setStagingLoading(false);
    }
  };

  const handleShareAction = async (options: { active?: boolean; rotate?: boolean }) => {
    if (!selectedRecord || !selectedRecord.stagingSlug) return;
    setShareBusy(true);
    setActionError(null);
    setFeedback(null);
    try {
      const res = await createOrToggleProjectShareLink({
        briefing: selectedRecord,
        active: options.active,
        rotate: options.rotate,
      });
      setDraft((prev) => ({
        ...prev,
        stagingShareToken: res.token,
      }));
      setFeedback(
        options.rotate
          ? 'Novo link compartilhável gerado; o link anterior foi revogado.'
          : res.active
            ? 'Link compartilhável de homologação ativado.'
            : 'Link compartilhável pausado. Terceiros não conseguem mais acessar.',
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar o link compartilhável.',
      );
    } finally {
      setShareBusy(false);
    }
  };

  const hasSavedMatchingSlug = Boolean(
    selectedId &&
      effectiveSavedSlug &&
      effectiveSavedSlug === sanitizeStagingSlug(draft.stagingSlug),
  );
  const hasUnsavedChanges = Boolean(
    selectedId &&
      savedSnapshotJson &&
      savedSnapshotJson !== JSON.stringify(sanitizeProjectBriefing(draft)),
  );
  const activeShareToken =
    shareLink?.token || selectedRecord?.stagingShareToken || '';
  const isShareActive = Boolean(shareLink ? shareLink.active : false);
  const shareUrl = activeShareToken
    ? `${window.location.origin}/homologacao/${activeShareToken}`
    : '';

  const incubationStatusBadge = !hasSavedMatchingSlug
    ? {
        label: draft.stagingSlug ? 'Não salvo' : 'Pendente',
        className: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
      }
    : isShareActive || !activeShareToken
      ? {
          label: 'Ativo',
          className: 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]',
        }
      : {
          label: 'Pausado',
          className: 'bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#F59E0B]',
        };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Action & Simulation Bar */}
      <section className="rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#131C31] p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white">
              Solicitações Reais, Preenchimento Manual e Simulação
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Selecione um projeto salvo ou gere um protótipo rápido por especialidade
              {clientQueueCount > 0
                ? ` · ${clientQueueCount} solicitação(ões) de cliente aguardando ação`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              id="admin-simulate-engineer-btn"
              onClick={() => handleSimulateProfession('engenheiro')}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0 transition-opacity"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Simular Engenheiro</span>
            </button>

            <select
              aria-label="Simular outra profissão"
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  handleSimulateProfession(e.target.value as ProjectProfessionKey);
                }
              }}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B1120] text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <option value="">Simular outra área...</option>
              {VALID_PROFESSIONS.map((p) => (
                <option key={p} value={p}>
                  {PROJECT_PROFESSION_LABELS[p]}
                </option>
              ))}
            </select>

            <button
              type="button"
              id="admin-new-manual-project-btn"
              onClick={handleStartManual}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1A2540] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Novo Manual</span>
            </button>
          </div>
        </div>

        {/* Queue of Saved Client Requests & Admin Records */}
        {loadingList ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="h-[88px] rounded-xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
            <div className="h-[88px] rounded-xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
            <div className="h-[88px] rounded-xl bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
          </div>
        ) : listError ? (
          <p className="text-xs text-red-600 dark:text-red-400">{listError}</p>
        ) : requests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-[#94A3B8]">
            Nenhuma solicitação salva no Firestore ainda. Use &quot;Simular Engenheiro&quot; ou &quot;Novo Manual&quot; para iniciar e salvar um modelo.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {requests.map((item) => {
              const active = selectedId === item.id;
              const badge = getQueueStatusBadgeStyle(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleLoadRecord(item)}
                  className={`rounded-xl border p-3 text-left transition-colors cursor-pointer space-y-1 ${
                    active
                      ? 'border-emerald-600 dark:border-[#10B981] bg-emerald-50/70 dark:bg-[#0D2129]'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F172A]/85 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold tabular-nums truncate ${
                        active
                          ? 'text-emerald-700 dark:text-[#10B981]'
                          : 'text-slate-500 dark:text-[#94A3B8]'
                      }`}
                    >
                      {item.requestCode}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-full whitespace-nowrap shrink-0 ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <p className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                    {item.displayName || 'Sem nome'} · {getEffectiveProfessionLabel(item)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                    Origem: {PROJECT_ORIGIN_LABELS[item.originMode]}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {actionError && (
        <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl p-3">
          {actionError}
        </p>
      )}
      {feedback && !actionError && (
        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-xl p-3">
          {feedback}
        </p>
      )}

      {/* Split Workspace: 6-Section Editor (Left) + Live Preview/Prompt/JSON (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Left: Editor */}
        <section className="xl:col-span-6 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#131C31] p-3.5 sm:p-5 space-y-3.5">
          {/* Status & Origin Control Strip */}
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <strong className="font-bold text-emerald-700 dark:text-[#10B981] tabular-nums">
                    {draft.requestCode}
                  </strong>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    {PROJECT_ORIGIN_LABELS[draft.originMode]}
                  </span>
                </div>
                {(selectedRecord?.ownerEmail || draft.ownerEmail) && (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                    {selectedRecord?.ownerEmail || draft.ownerEmail}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label
                  htmlFor="adm-status-select"
                  className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]"
                >
                  Status:
                </label>
                <select
                  id="adm-status-select"
                  aria-label="Status do projeto"
                  value={draft.status}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, status: e.target.value as ProjectStatus }))
                  }
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 cursor-pointer"
                >
                  {PROJECT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {PROJECT_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {draft.clientRevisionNote && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs">
                <strong className="block">Observação do cliente na revisão:</strong>
                <span>{draft.clientRevisionNote}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="adm-review-note"
                  className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8]"
                >
                  Nota para o cliente (visível na aprovação)
                </label>
                <input
                  id="adm-review-note"
                  type="text"
                  maxLength={600}
                  value={draft.adminReviewNote}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, adminReviewNote: e.target.value }))
                  }
                  placeholder="Ex.: Textos e serviços refinados para aprovação"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="adm-delivered-url"
                  className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8]"
                >
                  URL publicada (quando entregue)
                </label>
                <input
                  id="adm-delivered-url"
                  type="text"
                  maxLength={240}
                  value={draft.deliveredUrl}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, deliveredUrl: e.target.value }))
                  }
                  placeholder="https://..."
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {/* AM Incubation Folder & Revocable Third-Party Share Link */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F172A]/80 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Incubação na AM (clientes/&lt;slug&gt;/)
                </span>
                <span
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-full whitespace-nowrap shrink-0 ${incubationStatusBadge.className}`}
                >
                  {incubationStatusBadge.label}
                </span>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                <input
                  id="adm-staging-slug"
                  aria-label="Pasta de homologação em clientes/"
                  type="text"
                  maxLength={80}
                  value={draft.stagingSlug}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      stagingSlug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
                    }))
                  }
                  onBlur={() =>
                    setDraft((p) => ({
                      ...p,
                      stagingSlug: sanitizeStagingSlug(p.stagingSlug),
                    }))
                  }
                  placeholder="ex.: eng-marcelo-tavares"
                  className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
                />

                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      stagingSlug: suggestStagingSlugFromName(p.displayName, p.requestCode),
                    }))
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1A2540] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Gerar do nome
                </button>

                {PILOT_STAGING_SLUGS.map((pilot) => (
                  <button
                    key={pilot.slug}
                    type="button"
                    title={pilot.label}
                    onClick={() =>
                      setDraft((p) => ({ ...p, stagingSlug: pilot.slug }))
                    }
                    className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1A2540] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Vincular piloto
                  </button>
                ))}

                <button
                  type="button"
                  id="admin-open-staging-btn"
                  onClick={() => void handleOpenStagingModal()}
                  disabled={!hasSavedMatchingSlug || stagingLoading}
                  aria-label="Abrir homologação real"
                  title="Abrir homologação real"
                  className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-[#10B981] hover:bg-emerald-500/25 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  {stagingLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              {!hasSavedMatchingSlug ? (
                <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {draft.stagingSlug
                    ? 'Salve ou atualize o registro no Firestore para liberar a homologação real e o link compartilhável.'
                    : 'Vincule uma pasta existente em clientes/<slug>/ para liberar a homologação privada ao cliente e o link compartilhável.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {hasUnsavedChanges && (
                    <p className="text-[11px] font-medium text-amber-700 dark:text-[#F59E0B]">
                      Há alterações não salvas no editor. Clique em &quot;Atualizar registro&quot; para sincronizá-las com a homologação real.
                    </p>
                  )}
                  <ShareLinkControls
                    idPrefix="admin"
                    compact
                    heading="Link compartilhável revogável"
                    statusLabel={null}
                    shareUrl={shareUrl}
                    hasToken={Boolean(activeShareToken)}
                    isActive={isShareActive}
                    busy={shareBusy}
                    copied={copiedType === 'shareUrl'}
                    generateLabel="Gerar link para terceiros"
                    copyLabel="Copiar"
                    rotateLabel="Gerar novo token"
                    inputAriaLabel="URL compartilhável de homologação"
                    onCopy={() => void handleCopy('shareUrl')}
                    onActivate={() => void handleShareAction({ active: true })}
                    onToggleActive={() =>
                      void handleShareAction({ active: !isShareActive })
                    }
                    onRotate={() =>
                      void handleShareAction({ active: true, rotate: true })
                    }
                  />
                </div>
              )}
            </div>
          </div>

          {/* 6 Section Selector — 2x3 on mobile, 3x2 on sm+ */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
            {BRIEFING_STEPS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`px-2 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap text-center cursor-pointer tabular-nums ${
                  section === t.id
                    ? 'bg-white dark:bg-[#1A2540] text-sky-700 dark:text-[#38BDF8] border border-slate-200 dark:border-slate-700/80 shadow-xs'
                    : 'border border-transparent text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.numberedLabel}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800/90 bg-slate-50/50 dark:bg-[#0F172A]/60 p-3 sm:p-3.5 space-y-3">

          {/* Section 1 */}
          {section === 1 && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="adm-prof" className="block text-xs font-semibold">
                    Área / Modelo Base
                  </label>
                  <select
                    id="adm-prof"
                    value={draft.professionKey}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        professionKey: e.target.value as ProjectProfessionKey,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  >
                    {PROJECT_PROFESSIONS.map((k) => (
                      <option key={k} value={k}>
                        {PROJECT_PROFESSION_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="adm-modality" className="block text-xs font-semibold">
                    Modalidade
                  </label>
                  <select
                    id="adm-modality"
                    value={draft.serviceModality}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        serviceModality: e.target.value as ServiceModality,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                <div className="space-y-1">
                  <label htmlFor="adm-custom-prof" className="block text-xs font-semibold">
                    Profissão personalizada
                  </label>
                  <input
                    id="adm-custom-prof"
                    type="text"
                    maxLength={80}
                    value={draft.customProfessionLabel}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, customProfessionLabel: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="adm-city" className="block text-xs font-semibold">
                  Cidade / UF
                </label>
                <input
                  id="adm-city"
                  type="text"
                  maxLength={80}
                  value={draft.cityState}
                  onChange={(e) => setDraft((p) => ({ ...p, cityState: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
            </div>
          )}

          {/* Section 2 */}
          {section === 2 && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="adm-display-name" className="block text-xs font-semibold">
                    Nome de exibição
                  </label>
                  <input
                    id="adm-display-name"
                    type="text"
                    maxLength={120}
                    value={draft.displayName}
                    onChange={(e) => setDraft((p) => ({ ...p, displayName: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="adm-council" className="block text-xs font-semibold">
                    Conselho / Registro
                  </label>
                  <input
                    id="adm-council"
                    type="text"
                    maxLength={80}
                    value={draft.councilCode}
                    onChange={(e) => setDraft((p) => ({ ...p, councilCode: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="adm-short-brand" className="block text-xs font-semibold">
                    Marca curta (topo)
                  </label>
                  <input
                    id="adm-short-brand"
                    type="text"
                    maxLength={60}
                    value={draft.shortBrand}
                    onChange={(e) => setDraft((p) => ({ ...p, shortBrand: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="adm-specialty" className="block text-xs font-semibold">
                    Especialidade principal
                  </label>
                  <input
                    id="adm-specialty"
                    type="text"
                    maxLength={140}
                    value={draft.specialtyHeadline}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, specialtyHeadline: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="adm-hero-title" className="block text-xs font-semibold">
                  Título principal da capa (Hero)
                </label>
                <input
                  id="adm-hero-title"
                  type="text"
                  maxLength={180}
                  value={draft.heroTitle}
                  onChange={(e) => setDraft((p) => ({ ...p, heroTitle: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="adm-hero-sub" className="block text-xs font-semibold">
                  Subtítulo da capa
                </label>
                <textarea
                  id="adm-hero-sub"
                  rows={2}
                  maxLength={360}
                  value={draft.heroSubtitle}
                  onChange={(e) => setDraft((p) => ({ ...p, heroSubtitle: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="adm-about-bio" className="block text-xs font-semibold">
                  Texto &quot;Sobre&quot;{' '}
                  {draft.needsCopyHelp.about ? '· (Cliente pediu apoio na redação)' : ''}
                </label>
                <textarea
                  id="adm-about-bio"
                  rows={3}
                  maxLength={1000}
                  value={draft.aboutBio}
                  onChange={(e) => setDraft((p) => ({ ...p, aboutBio: e.target.value }))}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
            </div>
          )}

          {/* Section 3 */}
          {section === 3 && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="adm-wa" className="block text-xs font-semibold">
                    WhatsApp
                  </label>
                  <input
                    id="adm-wa"
                    type="text"
                    maxLength={40}
                    value={draft.whatsappNumber}
                    onChange={(e) => setDraft((p) => ({ ...p, whatsappNumber: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="adm-phone" className="block text-xs font-semibold">
                    Telefone
                  </label>
                  <input
                    id="adm-phone"
                    type="text"
                    maxLength={40}
                    value={draft.phoneNumber}
                    onChange={(e) => setDraft((p) => ({ ...p, phoneNumber: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="adm-email" className="block text-xs font-semibold">
                    E-mail
                  </label>
                  <input
                    id="adm-email"
                    type="email"
                    maxLength={140}
                    value={draft.contactEmail}
                    onChange={(e) => setDraft((p) => ({ ...p, contactEmail: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="adm-addr" className="block text-xs font-semibold">
                    Endereço
                  </label>
                  <input
                    id="adm-addr"
                    type="text"
                    maxLength={200}
                    value={draft.fullAddress}
                    onChange={(e) => setDraft((p) => ({ ...p, fullAddress: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="adm-hours" className="block text-xs font-semibold">
                    Horário
                  </label>
                  <input
                    id="adm-hours"
                    type="text"
                    maxLength={120}
                    value={draft.serviceHours}
                    onChange={(e) => setDraft((p) => ({ ...p, serviceHours: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="adm-dom-pref" className="block text-xs font-semibold">
                    Tipo de domínio
                  </label>
                  <select
                    id="adm-dom-pref"
                    value={draft.domainPreference}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        domainPreference: e.target.value as DomainPreference,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  >
                    {Object.entries(DOMAIN_PREFERENCE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="adm-form-beh" className="block text-xs font-semibold">
                    Formulário
                  </label>
                  <select
                    id="adm-form-beh"
                    value={draft.formBehavior}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, formBehavior: e.target.value as FormBehavior }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  >
                    {Object.entries(FORM_BEHAVIOR_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Section 4 */}
          {section === 4 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">
                  Serviços ({draft.services.length}/6)
                  {draft.needsCopyHelp.services ? ' · Pediu apoio' : ''}
                </span>
                {draft.services.length < 6 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        services: [...p.services, { icon: 'doc', title: '', description: '' }],
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>Serviço</span>
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {draft.services.map((srv, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center gap-2">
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
                        placeholder="Título do serviço"
                        className="flex-1 px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                        className="p-1 text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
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
                      placeholder="Descrição"
                      className="w-full px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-xs font-semibold">Prova social:</span>
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, proofSectionMode: 'bloco_etico' }))}
                  className={`px-2.5 py-1 text-xs font-semibold rounded border cursor-pointer ${
                    draft.proofSectionMode === 'bloco_etico'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Bloco Ético
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, proofSectionMode: 'depoimentos' }))}
                  className={`px-2.5 py-1 text-xs font-semibold rounded border cursor-pointer ${
                    draft.proofSectionMode === 'depoimentos'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Depoimentos
                </button>
              </div>
            </div>
          )}

          {/* Section 5 */}
          {section === 5 && (
            <BriefingVisualSection draft={draft} setDraft={setDraft} variant="admin" />
          )}

          {/* Section 6 */}
          {section === 6 && (
            <BriefingScopeSection draft={draft} setDraft={setDraft} variant="admin" />
          )}

          </div>

          {/* Save / Approval / Delete Action Bar */}
          <div className="pt-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                id="admin-save-project-btn"
                onClick={() => void handleSave()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#1E293B] dark:text-white dark:border dark:border-slate-700 hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{saving ? 'Salvando...' : selectedId ? 'Atualizar registro' : 'Salvar no banco'}</span>
              </button>

              {selectedId && (
                <button
                  type="button"
                  onClick={() => void handleSaveAsNew()}
                  disabled={saving}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1A2540] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  Duplicar como novo
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {draft.originMode === 'solicitacao_cliente' && (
                <button
                  type="button"
                  onClick={() => void handleSave('aguardando_aprovacao')}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Liberar para aprovação do cliente</span>
                </button>
              )}

              {selectedId && (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={deleting}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-red-200 dark:border-red-700/70 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Excluir</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right: Synchronized Outputs (Preview + Prompt + JSON) */}
        <section className="xl:col-span-6 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#131C31] p-3.5 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setOutputTab('preview')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  outputTab === 'preview'
                    ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-[#10B981] border border-slate-200 dark:border-slate-700/70 shadow-xs'
                    : 'border border-transparent text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Prévia Simulada
              </button>
              <button
                type="button"
                onClick={() => setOutputTab('prompt')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  outputTab === 'prompt'
                    ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-[#10B981] border border-slate-200 dark:border-slate-700/70 shadow-xs'
                    : 'border border-transparent text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Prompt Pronto
              </button>
              <button
                type="button"
                onClick={() => setOutputTab('json')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  outputTab === 'json'
                    ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-[#10B981] border border-slate-200 dark:border-slate-700/70 shadow-xs'
                    : 'border border-transparent text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                JSON
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {outputTab === 'preview' && (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('desktop')}
                    aria-label="Visualizar prévia em desktop"
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      previewViewport === 'desktop'
                        ? 'bg-white dark:bg-[#1A2540] text-sky-700 dark:text-[#38BDF8] border border-slate-200 dark:border-slate-700/70 shadow-xs'
                        : 'border border-transparent text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Desktop</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('mobile')}
                    aria-label="Visualizar prévia em celular"
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      previewViewport === 'mobile'
                        ? 'bg-white dark:bg-[#1A2540] text-sky-700 dark:text-[#38BDF8] border border-slate-200 dark:border-slate-700/70 shadow-xs'
                        : 'border border-transparent text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Celular</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleCopy(outputTab)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1A2540] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                {copiedType === outputTab ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copiar</span>
                  </>
                )}
              </button>

              {outputTab !== 'preview' && (
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      outputTab === 'prompt'
                        ? `prompt-${draft.requestCode.toLowerCase()}.md`
                        : `briefing-${draft.requestCode.toLowerCase()}.json`,
                      outputTab === 'prompt' ? promptText : jsonText,
                      outputTab === 'prompt'
                        ? 'text/markdown;charset=utf-8'
                        : 'application/json;charset=utf-8',
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Baixar</span>
                </button>
              )}
            </div>
          </div>

          {outputTab === 'preview' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0B1120] overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-3 py-1.5 border-b border-slate-200 dark:border-slate-800/90 bg-slate-50 dark:bg-[#0F172A] text-[11px] font-mono">
                <span className="text-slate-500 dark:text-[#94A3B8] truncate">
                  {previewDomainLabel}
                </span>
                <span className="text-emerald-700 dark:text-[#10B981] font-semibold tabular-nums shrink-0">
                  {previewViewport === 'desktop' ? '1280px' : '375px'}
                </span>
              </div>
              <div className="p-2 flex justify-center overflow-hidden">
                <iframe
                  title="Prévia simulada do site definitivo"
                  srcDoc={prepareSrcDocHtml(
                    previewHtml,
                    typeof window !== 'undefined' ? window.location.origin : '',
                  )}
                  sandbox="allow-scripts"
                  className={`h-[560px] rounded-lg border border-slate-200/70 dark:border-slate-800/80 bg-transparent transition-all ${
                    previewViewport === 'mobile' ? 'w-full max-w-[375px]' : 'w-full'
                  }`}
                />
              </div>
            </div>
          )}

          {outputTab === 'prompt' && (
            <pre
              id="admin-generated-prompt"
              className="h-[600px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-4 text-xs font-mono whitespace-pre-wrap leading-relaxed"
            >
              {promptText}
            </pre>
          )}

          {outputTab === 'json' && (
            <pre
              id="admin-generated-json"
              className="h-[600px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-4 text-xs font-mono whitespace-pre leading-relaxed"
            >
              {jsonText}
            </pre>
          )}
        </section>
      </div>

      <StagingPreviewModal
        isOpen={Boolean(stagingModalOpen && selectedId && effectiveSavedSlug)}
        overlayId="admin-staging-preview-overlay"
        titleId="admin-staging-preview-title"
        zIndexClass="z-[95]"
        title={`Homologação Real — clientes/${effectiveSavedSlug}/`}
        subtitle="Visualização autenticada da versão incubada na AM sincronizada com o último registro salvo no Firestore (sem indexação pública)."
        iframeTitle={`Homologação real ${effectiveSavedSlug}`}
        loading={stagingLoading}
        loadingText="Carregando homologação real..."
        html={stagingHtml}
        viewport={stagingViewport}
        onViewportChange={setStagingViewport}
        onClose={() => setStagingModalOpen(false)}
        closeAriaLabel="Fechar visualização da homologação"
      />
    </div>
  );
}
