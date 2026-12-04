import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderPlus,
  Globe,
  HardHat,
  Monitor,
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
}

type EditorSection = BriefingStepNumber;
type OutputTab = 'preview' | 'prompt' | 'json';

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

export function AdminProjectBuilder({ user }: AdminProjectBuilderProps) {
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
  const [copiedType, setCopiedType] = useState<'prompt' | 'json' | 'shareUrl' | null>(null);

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
  }, [autoLoadedOnce]);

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

  const handleCopy = async (kind: 'prompt' | 'json' | 'shareUrl') => {
    const activeToken = shareLink?.token || selectedRecord?.stagingShareToken || '';
    const content =
      kind === 'prompt'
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

  const getStatusBadgeClasses = (status: ProjectStatus): string => {
    if (status === 'entregue' || status === 'aprovado') {
      return 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/30';
    }
    if (status === 'aguardando_aprovacao' || status === 'em_analise') {
      return 'bg-amber-100 text-amber-900 border border-amber-200 dark:bg-[#472A00] dark:text-[#FFDDB8] dark:border-[#F59E0B]/30';
    }
    if (status === 'enviado' || status === 'em_producao') {
      return 'bg-sky-50 text-sky-800 border border-sky-200 dark:bg-[#00354A] dark:text-[#C4E7FF] dark:border-[#38BDF8]/30';
    }
    return 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-[#1A2540] dark:text-[#94A3B8] dark:border-slate-800';
  };

  const labelClass =
    'block text-xs font-medium text-slate-600 dark:text-[#94A3B8]';
  const inputClass =
    'w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-[#10B981]/40 focus:border-emerald-600 dark:focus:border-[#10B981] transition-colors';
  const subInputClass =
    'w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#131C31] text-slate-900 dark:text-[#F1F5F9] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-[#10B981]/40 focus:border-emerald-600 dark:focus:border-[#10B981] transition-colors';

  const previewHostLabel = draft.stagingSlug
    ? `${draft.stagingSlug}.am.dev`
    : 'previa-simulada.am.dev';

  return (
    <div className="space-y-6">
      {/* Top Action & Simulation Bar */}
      <section
        aria-label="Fila de projetos e simulação"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 dark:text-[#F1F5F9]">
              Solicitações Reais, Preenchimento Manual e Simulação
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Pedidos enviados por clientes via conta Google aparecem automaticamente aqui. Selecione um projeto salvo ou gere um protótipo rápido por especialidade.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              id="admin-simulate-engineer-btn"
              onClick={() => handleSimulateProfession('engenheiro')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
            >
              <HardHat className="w-4 h-4" aria-hidden="true" />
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
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0F172A] text-slate-800 dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-[#10B981]/40 cursor-pointer"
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
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-[#1A2540] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-4 h-4" aria-hidden="true" />
              <span>Novo Manual</span>
            </button>
          </div>
        </div>

        {/* Queue of Saved Client Requests & Admin Records */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#94A3B8]">
            <span className="font-medium tabular-nums">
              Fila salva no Firestore ({requests.length}) · {clientQueueCount} cliente(s) aguardando ação
            </span>
          </div>

          {loadingList ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
              <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
              <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
            </div>
          ) : listError ? (
            <p className="text-xs text-red-600 dark:text-red-400">{listError}</p>
          ) : requests.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Nenhuma solicitação recebida de clientes ainda. Use &quot;Simular Engenheiro&quot; ou &quot;Novo Manual&quot; para testar ou salvar um modelo.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {requests.map((item) => {
                const active = selectedId === item.id;
                const professionLabel = getEffectiveProfessionLabel(item);
                const titleLine = item.displayName
                  ? `${item.displayName} · ${professionLabel}`
                  : professionLabel;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleLoadRecord(item)}
                    className={`text-left p-3.5 rounded-lg border flex flex-col gap-1 transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-100 dark:bg-[#1A2540] border-emerald-600 dark:border-[#10B981]'
                        : 'bg-slate-50 dark:bg-[#0F172A] border-slate-200 dark:border-slate-800 hover:bg-slate-100/80 dark:hover:bg-[#1A2540]/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span
                        className={`font-mono text-xs font-medium tabular-nums ${
                          active
                            ? 'text-emerald-700 dark:text-[#10B981]'
                            : 'text-slate-500 dark:text-[#94A3B8]'
                        }`}
                      >
                        {item.requestCode}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${getStatusBadgeClasses(item.status)}`}
                      >
                        {PROJECT_STATUS_LABELS[item.status]}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9] truncate w-full">
                      {titleLine}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate w-full">
                      Origem: {PROJECT_ORIGIN_LABELS[item.originMode]}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {actionError && (
        <p className="text-xs font-medium text-red-700 dark:text-[#FFDAD7] bg-red-50 dark:bg-[#68000A] border border-red-200 dark:border-[#EF4444]/40 rounded-xl p-3.5">
          {actionError}
        </p>
      )}
      {feedback && !actionError && (
        <p className="text-xs font-medium text-emerald-800 dark:text-[#6FFBBE] bg-emerald-50 dark:bg-[#003824] border border-emerald-200 dark:border-[#10B981]/30 rounded-xl p-3.5">
          {feedback}
        </p>
      )}

      {/* Split Workspace: 6-Section Editor (Left) + Live Preview/Prompt/JSON (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Editor */}
        <section
          aria-label="Editor de briefing"
          className="xl:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6 space-y-5"
        >
          {/* Status & Origin Control Strip */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-emerald-700 dark:text-[#10B981] tabular-nums">
                    {draft.requestCode}
                  </span>
                  <span className="text-slate-400 dark:text-[#94A3B8]">·</span>
                  <span className="text-slate-600 dark:text-[#94A3B8]">
                    {PROJECT_ORIGIN_LABELS[draft.originMode]}
                  </span>
                </div>
                {selectedRecord?.ownerEmail && (
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                    {selectedRecord.ownerEmail}
                  </p>
                )}
              </div>

              <label className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                  Status:
                </span>
                <select
                  aria-label="Status do projeto"
                  value={draft.status}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, status: e.target.value as ProjectStatus }))
                  }
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-[#10B981]/40 cursor-pointer"
                >
                  {PROJECT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {PROJECT_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {draft.clientRevisionNote && (
              <div className="rounded-lg border border-amber-200 dark:border-[#F59E0B]/30 bg-amber-50 dark:bg-[#472A00]/60 p-3 text-xs text-amber-900 dark:text-[#FFDDB8]">
                <strong className="block font-semibold mb-0.5">
                  Observação do cliente na revisão:
                </strong>
                <span>{draft.clientRevisionNote}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="adm-review-note" className={labelClass}>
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
                  className={inputClass}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="adm-delivered-url" className={labelClass}>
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
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>

            {/* AM Incubation Folder & Revocable Third-Party Share Link */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  <Globe className="w-4 h-4 text-emerald-700 dark:text-[#10B981]" aria-hidden="true" />
                  <span>Incubação na AM (clientes/&lt;slug&gt;/)</span>
                </div>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                    hasSavedMatchingSlug
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/30'
                      : 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-[#1A2540] dark:text-[#94A3B8] dark:border-slate-800'
                  }`}
                >
                  {hasSavedMatchingSlug ? 'Vinculada' : 'Rascunho local'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  id="adm-staging-slug"
                  type="text"
                  aria-label="Pasta de homologação em clientes/"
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
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#131C31] text-slate-900 dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-[#10B981]/40"
                />

                <button
                  type="button"
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      stagingSlug: suggestStagingSlugFromName(p.displayName, p.requestCode),
                    }))
                  }
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#1A2540] text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Gerar do nome
                </button>

                {PILOT_STAGING_SLUGS.map((pilot) => (
                  <button
                    key={pilot.slug}
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, stagingSlug: pilot.slug }))
                    }
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#1A2540] text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Vincular piloto ({pilot.slug})
                  </button>
                ))}

                <button
                  type="button"
                  id="admin-open-staging-btn"
                  onClick={() => void handleOpenStagingModal()}
                  disabled={!hasSavedMatchingSlug || stagingLoading}
                  aria-label="Abrir homologação real"
                  title="Abrir homologação real"
                  className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#1A2540] text-emerald-700 dark:text-[#10B981] hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-45 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {stagingLoading ? (
                    <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {!hasSavedMatchingSlug ? (
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  {draft.stagingSlug
                    ? 'Salve ou atualize o registro no Firestore para liberar a homologação real e o link compartilhável.'
                    : 'Vincule uma pasta existente em clientes/<slug>/ para liberar a homologação privada ao cliente e o link compartilhável.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {hasUnsavedChanges && (
                    <p className="text-xs font-medium text-amber-800 dark:text-[#FFDDB8]">
                      Há alterações não salvas no editor. Clique em &quot;Atualizar registro&quot; para sincronizá-las com a homologação real.
                    </p>
                  )}
                  <ShareLinkControls
                    idPrefix="admin"
                    compact
                    heading="Link compartilhável com terceiros (noindex)"
                    statusLabel={
                      activeShareToken
                        ? isShareActive
                          ? 'Ativo'
                          : 'Pausado'
                        : 'Não gerado'
                    }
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

          {/* 6 Section Selector */}
          <div className="space-y-3">
            <div
              role="tablist"
              aria-label="Etapas do briefing"
              className="grid grid-cols-2 sm:grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800"
            >
              {BRIEFING_STEPS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={section === t.id}
                  onClick={() => setSection(t.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center cursor-pointer tabular-nums ${
                    section === t.id
                      ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-[#10B981] font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  {t.numberedLabel}
                </button>
              ))}
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
              {/* Section 1 */}
              {section === 1 && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label htmlFor="adm-prof" className={labelClass}>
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
                        className={subInputClass}
                      >
                        {PROJECT_PROFESSIONS.map((k) => (
                          <option key={k} value={k}>
                            {PROJECT_PROFESSION_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="adm-modality" className={labelClass}>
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
                        className={subInputClass}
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
                      <label htmlFor="adm-custom-prof" className={labelClass}>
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
                        className={subInputClass}
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label htmlFor="adm-city" className={labelClass}>
                      Cidade / UF
                    </label>
                    <input
                      id="adm-city"
                      type="text"
                      maxLength={80}
                      value={draft.cityState}
                      onChange={(e) => setDraft((p) => ({ ...p, cityState: e.target.value }))}
                      className={subInputClass}
                    />
                  </div>
                </div>
              )}

              {/* Section 2 */}
              {section === 2 && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label htmlFor="adm-display-name" className={labelClass}>
                        Nome de exibição
                      </label>
                      <input
                        id="adm-display-name"
                        type="text"
                        maxLength={120}
                        value={draft.displayName}
                        onChange={(e) => setDraft((p) => ({ ...p, displayName: e.target.value }))}
                        className={subInputClass}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="adm-council" className={labelClass}>
                        Conselho / Registro
                      </label>
                      <input
                        id="adm-council"
                        type="text"
                        maxLength={80}
                        value={draft.councilCode}
                        onChange={(e) => setDraft((p) => ({ ...p, councilCode: e.target.value }))}
                        className={`${subInputClass} font-mono`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label htmlFor="adm-short-brand" className={labelClass}>
                        Marca curta (topo)
                      </label>
                      <input
                        id="adm-short-brand"
                        type="text"
                        maxLength={60}
                        value={draft.shortBrand}
                        onChange={(e) => setDraft((p) => ({ ...p, shortBrand: e.target.value }))}
                        className={subInputClass}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="adm-specialty" className={labelClass}>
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
                        className={subInputClass}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="adm-hero-title" className={labelClass}>
                      Título principal da capa (Hero)
                    </label>
                    <input
                      id="adm-hero-title"
                      type="text"
                      maxLength={180}
                      value={draft.heroTitle}
                      onChange={(e) => setDraft((p) => ({ ...p, heroTitle: e.target.value }))}
                      className={subInputClass}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="adm-hero-sub" className={labelClass}>
                      Subtítulo da capa
                    </label>
                    <textarea
                      id="adm-hero-sub"
                      rows={2}
                      maxLength={360}
                      value={draft.heroSubtitle}
                      onChange={(e) => setDraft((p) => ({ ...p, heroSubtitle: e.target.value }))}
                      className={subInputClass}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="adm-about-bio" className={labelClass}>
                      Texto &quot;Sobre&quot;{' '}
                      {draft.needsCopyHelp.about ? '· (Cliente pediu apoio na redação)' : ''}
                    </label>
                    <textarea
                      id="adm-about-bio"
                      rows={3}
                      maxLength={1000}
                      value={draft.aboutBio}
                      onChange={(e) => setDraft((p) => ({ ...p, aboutBio: e.target.value }))}
                      className={subInputClass}
                    />
                  </div>
                </div>
              )}

              {/* Section 3 */}
              {section === 3 && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <label htmlFor="adm-wa" className={labelClass}>
                        WhatsApp
                      </label>
                      <input
                        id="adm-wa"
                        type="text"
                        maxLength={40}
                        value={draft.whatsappNumber}
                        onChange={(e) => setDraft((p) => ({ ...p, whatsappNumber: e.target.value }))}
                        className={`${subInputClass} font-mono`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="adm-phone" className={labelClass}>
                        Telefone
                      </label>
                      <input
                        id="adm-phone"
                        type="text"
                        maxLength={40}
                        value={draft.phoneNumber}
                        onChange={(e) => setDraft((p) => ({ ...p, phoneNumber: e.target.value }))}
                        className={`${subInputClass} font-mono`}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="adm-email" className={labelClass}>
                        E-mail
                      </label>
                      <input
                        id="adm-email"
                        type="email"
                        maxLength={140}
                        value={draft.contactEmail}
                        onChange={(e) => setDraft((p) => ({ ...p, contactEmail: e.target.value }))}
                        className={subInputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label htmlFor="adm-addr" className={labelClass}>
                        Endereço
                      </label>
                      <input
                        id="adm-addr"
                        type="text"
                        maxLength={200}
                        value={draft.fullAddress}
                        onChange={(e) => setDraft((p) => ({ ...p, fullAddress: e.target.value }))}
                        className={subInputClass}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="adm-hours" className={labelClass}>
                        Horário
                      </label>
                      <input
                        id="adm-hours"
                        type="text"
                        maxLength={120}
                        value={draft.serviceHours}
                        onChange={(e) => setDraft((p) => ({ ...p, serviceHours: e.target.value }))}
                        className={subInputClass}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label htmlFor="adm-dom-pref" className={labelClass}>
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
                        className={subInputClass}
                      >
                        {Object.entries(DOMAIN_PREFERENCE_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="adm-form-beh" className={labelClass}>
                        Formulário
                      </label>
                      <select
                        id="adm-form-beh"
                        value={draft.formBehavior}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, formBehavior: e.target.value as FormBehavior }))
                        }
                        className={subInputClass}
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
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600 dark:text-[#94A3B8] tabular-nums">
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-100 dark:hover:bg-[#1A2540] transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Serviço</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {draft.services.map((srv, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-3 space-y-2"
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
                            className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-[#10B981]/40"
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
                            className="p-1.5 rounded-lg text-red-600 dark:text-[#EF4444] hover:bg-red-50 dark:hover:bg-[#68000A]/50 transition-colors cursor-pointer"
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
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-emerald-600/30 dark:focus:ring-[#10B981]/40"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-200 dark:border-slate-800">
                    <span className="text-xs font-medium text-slate-600 dark:text-[#94A3B8]">
                      Prova social:
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, proofSectionMode: 'bloco_etico' }))}
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                        draft.proofSectionMode === 'bloco_etico'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/40 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] text-slate-600 dark:text-[#94A3B8]'
                      }`}
                    >
                      Bloco Ético
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, proofSectionMode: 'depoimentos' }))}
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                        draft.proofSectionMode === 'depoimentos'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/40 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] text-slate-600 dark:text-[#94A3B8]'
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
          </div>

          {/* Save / Approval / Delete Action Bar */}
          <footer className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                id="admin-save-project-btn"
                onClick={() => void handleSave()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{saving ? 'Salvando...' : selectedId ? 'Atualizar registro' : 'Salvar no banco'}</span>
              </button>

              {selectedId && (
                <button
                  type="button"
                  onClick={() => void handleSaveAsNew()}
                  disabled={saving}
                  className="px-3 py-2 text-xs font-medium rounded-lg bg-slate-100 dark:bg-[#1A2540] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Duplicar como novo
                </button>
              )}

              {draft.originMode === 'solicitacao_cliente' && (
                <button
                  type="button"
                  onClick={() => void handleSave('aguardando_aprovacao')}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-[#003824] dark:text-[#6FFBBE] dark:border-[#10B981]/30 hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Liberar para aprovação do cliente</span>
                </button>
              )}
            </div>

            {selectedId && (
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-red-200 dark:border-[#EF4444]/40 bg-red-50 dark:bg-[#68000A] text-red-700 dark:text-[#FFDAD7] hover:bg-red-600 hover:text-white dark:hover:bg-[#EF4444] dark:hover:text-[#410004] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Excluir</span>
              </button>
            )}
          </footer>
        </section>

        {/* Right: Synchronized Outputs (Preview + Prompt + JSON) */}
        <section
          aria-label="Saídas sincronizadas"
          className="xl:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div
              role="tablist"
              aria-label="Formato de saída"
              className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={outputTab === 'preview'}
                onClick={() => setOutputTab('preview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  outputTab === 'preview'
                    ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-[#10B981] shadow-xs'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Prévia Simulada</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={outputTab === 'prompt'}
                onClick={() => setOutputTab('prompt')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  outputTab === 'prompt'
                    ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-[#10B981] shadow-xs'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Prompt Pronto</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={outputTab === 'json'}
                onClick={() => setOutputTab('json')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  outputTab === 'json'
                    ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-[#10B981] shadow-xs'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>JSON</span>
              </button>
            </div>

            {outputTab === 'preview' && (
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  aria-label="Visualizar prévia em desktop"
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    previewViewport === 'desktop'
                      ? 'bg-white dark:bg-[#1A2540] text-sky-700 dark:text-[#38BDF8] shadow-xs'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  aria-label="Visualizar prévia em celular"
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    previewViewport === 'mobile'
                      ? 'bg-white dark:bg-[#1A2540] text-sky-700 dark:text-[#38BDF8] shadow-xs'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Celular</span>
                </button>
              </div>
            )}

            {outputTab !== 'preview' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy(outputTab)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-[#1A2540] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {copiedType === outputTab ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#10B981]" aria-hidden="true" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      outputTab === 'prompt'
                        ? `prompt-${draft.requestCode.toLowerCase()}.md`
                        : `briefing-${draft.requestCode.toLowerCase()}.json`,
                      outputTab === 'prompt' ? promptText : jsonText,
                      outputTab === 'prompt' ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8',
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Baixar</span>
                </button>
              </div>
            )}
          </div>

          {outputTab === 'preview' && (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Prévia do site definitivo sem Welcome Gate, sem seletor de profissões e sem botões comerciais da Aplicação Mestre.
              </p>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#080D1A] overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                    {previewHostLabel}
                  </span>
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-[#10B981] tabular-nums shrink-0">
                    {previewViewport === 'mobile' ? '375px' : '1280px'}
                  </span>
                </div>
                <div className="p-2.5 flex justify-center overflow-hidden">
                  <iframe
                    title="Prévia simulada do site definitivo"
                    srcDoc={prepareSrcDocHtml(
                      previewHtml,
                      typeof window !== 'undefined' ? window.location.origin : '',
                    )}
                    sandbox="allow-scripts"
                    className={`h-[560px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white transition-all ${
                      previewViewport === 'mobile' ? 'w-[375px]' : 'w-full'
                    }`}
                  />
                </div>
              </div>
            </div>
          )}

          {outputTab === 'prompt' && (
            <pre
              id="admin-generated-prompt"
              className="h-[580px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080D1A] text-slate-800 dark:text-[#F1F5F9] p-4 text-xs font-mono whitespace-pre-wrap leading-relaxed"
            >
              {promptText}
            </pre>
          )}

          {outputTab === 'json' && (
            <pre
              id="admin-generated-json"
              className="h-[580px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080D1A] text-emerald-900 dark:text-[#6FFBBE] p-4 text-xs font-mono whitespace-pre leading-relaxed"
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
