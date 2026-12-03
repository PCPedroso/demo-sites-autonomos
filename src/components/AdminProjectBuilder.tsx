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
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  Share2,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { PACKAGE_LABELS, VALID_PROFESSIONS, type PackageInterest } from '../analytics/metrics';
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
import { buildClientPreviewHtml, prepareSrcDocHtml } from '../projects/previewGenerator';
import {
  buildBriefingPreset,
  buildProductionPromptText,
  createBlankBriefing,
  DOMAIN_PREFERENCE_LABELS,
  EXTRA_FEATURE_KEYS,
  EXTRA_FEATURE_LABELS,
  FORM_BEHAVIOR_LABELS,
  generateProjectRequestCode,
  getEffectiveProfessionLabel,
  HERO_FX_CHOICES,
  PHOTO_STATUS_LABELS,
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

interface AdminProjectBuilderProps {
  user: User;
}

type EditorSection = 1 | 2 | 3 | 4 | 5 | 6;
type OutputTab = 'preview' | 'prompt' | 'json';

const SECTION_TABS: Array<{ id: EditorSection; label: string }> = [
  { id: 1, label: '1. Área' },
  { id: 2, label: '2. Identidade' },
  { id: 3, label: '3. Contato' },
  { id: 4, label: '4. Conteúdo' },
  { id: 5, label: '5. Visual' },
  { id: 6, label: '6. Escopo' },
];

const FX_LABELS: Record<HeroFxChoice, string> = {
  hibrido: 'Híbrido',
  constelacao: 'Constelação',
  grade3d: 'Grade 3D',
  aurora: 'Aurora',
  estatico: 'Fundo estático',
};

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

function formatFirestoreActionError(err: unknown, fallback: string): string {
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
  if (lower.includes('sessão administrativa expirada')) {
    return innerError;
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return `${fallback} Permissão negada no Firestore${contextTag} (verifique se sua conta Google é Admin autorizada e se as regras atualizadas de firestore.rules foram publicadas).`;
  }
  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return `${fallback} Cota gratuita diária do Firestore excedida${contextTag}.`;
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return `${fallback} Sem conexão com o Firestore no momento${contextTag}. Recarregue a página e tente novamente.`;
  }
  return innerError ? `${fallback}${contextTag} (${innerError})` : `${fallback}${contextTag}`;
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

  return (
    <div className="space-y-6">
      {/* Top Action & Simulation Bar */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold">
              Solicitações Reais, Preenchimento Manual e Simulação
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pedidos enviados por clientes via conta Google aparecem automaticamente aqui. Você também pode preencher manualmente ou simular o modelo de Engenheiro para testar a geração.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              id="admin-simulate-engineer-btn"
              onClick={() => handleSimulateProfession('engenheiro')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
            >
              <HardHat className="w-3.5 h-3.5" aria-hidden="true" />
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
              className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] cursor-pointer"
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
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Novo Manual</span>
            </button>
          </div>
        </div>

        {/* Queue of Saved Client Requests & Admin Records */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold">
              Fila salva no Firestore ({requests.length}) · {clientQueueCount} cliente(s) aguardando ação
            </span>
          </div>

          {loadingList ? (
            <div className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
          ) : listError ? (
            <p className="text-xs text-red-600 dark:text-red-400">{listError}</p>
          ) : requests.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nenhuma solicitação recebida de clientes ainda. Use &quot;Simular Engenheiro&quot; ou &quot;Novo Manual&quot; para testar ou salvar um modelo.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {requests.map((item) => {
                const active = selectedId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleLoadRecord(item)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="tabular-nums">{item.requestCode}</span>
                    <span> · {item.displayName || getEffectiveProfessionLabel(item)}</span>
                    <span> · {PROJECT_STATUS_LABELS[item.status]}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {actionError && (
        <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg p-3">
          {actionError}
        </p>
      )}
      {feedback && !actionError && (
        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 rounded-lg p-3">
          {feedback}
        </p>
      )}

      {/* Split Workspace: 6-Section Editor (Left) + Live Preview/Prompt/JSON (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Editor */}
        <section className="xl:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-5">
          {/* Status & Origin Control Strip */}
          <div className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                <strong className="text-slate-900 dark:text-white tabular-nums">
                  {draft.requestCode}
                </strong>{' '}
                · {PROJECT_ORIGIN_LABELS[draft.originMode]}
                {selectedRecord?.ownerEmail ? ` · ${selectedRecord.ownerEmail}` : ''}
              </span>

              <select
                aria-label="Status do projeto"
                value={draft.status}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, status: e.target.value as ProjectStatus }))
                }
                className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
              >
                {PROJECT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {PROJECT_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            {draft.clientRevisionNote && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-2.5 text-xs">
                <strong className="block">Observação do cliente na revisão:</strong>
                <span>{draft.clientRevisionNote}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="adm-review-note" className="block text-xs font-semibold">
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
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="adm-delivered-url" className="block text-xs font-semibold">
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
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
            </div>

            {/* AM Incubation Folder & Revocable Third-Party Share Link */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Globe className="w-3.5 h-3.5 text-slate-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Incubação na AM (clientes/&lt;slug&gt;/)</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        stagingSlug: suggestStagingSlugFromName(p.displayName, p.requestCode),
                      }))
                    }
                    className="px-2 py-1 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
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
                      className="px-2 py-1 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Vincular piloto ({pilot.slug})
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0 space-y-1">
                  <label htmlFor="adm-staging-slug" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Pasta de homologação em clientes/
                  </label>
                  <input
                    id="adm-staging-slug"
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
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  />
                </div>

                <button
                  type="button"
                  id="admin-open-staging-btn"
                  onClick={() => void handleOpenStagingModal()}
                  disabled={!hasSavedMatchingSlug || stagingLoading}
                  aria-label="Abrir homologação real"
                  title="Abrir homologação real"
                  className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                >
                  {stagingLoading ? (
                    <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {!hasSavedMatchingSlug ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {draft.stagingSlug
                    ? 'Salve ou atualize o registro no Firestore para liberar a homologação real e o link compartilhável.'
                    : 'Vincule uma pasta existente em clientes/<slug>/ para liberar a homologação privada ao cliente e o link compartilhável.'}
                </p>
              ) : (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  {hasUnsavedChanges && (
                    <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Há alterações não salvas no editor. Clique em &quot;Atualizar registro&quot; para sincronizá-las com a homologação real.
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Link compartilhável com terceiros (noindex)
                    </span>
                    <span className="font-semibold text-slate-500 dark:text-slate-400">
                      {activeShareToken
                        ? isShareActive
                          ? 'Ativo'
                          : 'Pausado'
                        : 'Não gerado'}
                    </span>
                  </div>

                  {!activeShareToken ? (
                    <button
                      type="button"
                      id="admin-create-share-btn"
                      onClick={() => void handleShareAction({ active: true })}
                      disabled={shareBusy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{shareBusy ? 'Gerando...' : 'Gerar link para terceiros'}</span>
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                        <input
                          type="text"
                          readOnly
                          aria-label="URL compartilhável de homologação"
                          value={shareUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCopy('shareUrl')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                        >
                          {copiedType === 'shareUrl' ? (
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
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleShareAction({ active: !isShareActive })}
                          disabled={shareBusy}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                        >
                          {isShareActive ? (
                            <>
                              <Pause className="w-3 h-3" aria-hidden="true" />
                              <span>Pausar acesso</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3" aria-hidden="true" />
                              <span>Reativar acesso</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleShareAction({ active: true, rotate: true })}
                          disabled={shareBusy}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" aria-hidden="true" />
                          <span>Gerar novo token</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 6 Section Selector */}
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1120]">
            {SECTION_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  section === t.id
                    ? 'bg-white dark:bg-[#1A2540] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Section 1 */}
          {section === 1 && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
            </div>
          )}

          {/* Section 2 */}
          {section === 2 && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
            </div>
          )}

          {/* Section 3 */}
          {section === 3 && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label htmlFor="adm-color-mode" className="block text-xs font-semibold">
                    Tema inicial
                  </label>
                  <select
                    id="adm-color-mode"
                    value={draft.initialColorMode}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        initialColorMode: e.target.value === 'light' ? 'light' : 'dark',
                      }))
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  >
                    <option value="dark">Escuro</option>
                    <option value="light">Claro</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="adm-accent" className="block text-xs font-semibold">
                    Cor destaque
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="adm-accent"
                      type="color"
                      value={draft.accentColorHex}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          accentColorHex: e.target.value.toUpperCase(),
                        }))
                      }
                      className="w-9 h-8 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                    />
                    <span className="text-xs font-mono tabular-nums">{draft.accentColorHex}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="adm-font" className="block text-xs font-semibold">
                    Tipografia
                  </label>
                  <select
                    id="adm-font"
                    value={draft.fontStyle}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, fontStyle: e.target.value as FontStyleChoice }))
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  >
                    <option value="tecnica_sans">Técnica (Sans)</option>
                    <option value="editorial_serif">Editorial (Serifada)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="adm-fx" className="block text-xs font-semibold">
                    Canvas FX
                  </label>
                  <select
                    id="adm-fx"
                    value={draft.heroFxMode}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, heroFxMode: e.target.value as HeroFxChoice }))
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  >
                    {HERO_FX_CHOICES.map((fx) => (
                      <option key={fx} value={fx}>
                        {FX_LABELS[fx]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label htmlFor="adm-op" className="text-xs font-semibold">
                      Emblema ({draft.emblemOpacity}%)
                    </label>
                    <label className="inline-flex items-center gap-1 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.showHeroEmblem}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, showHeroEmblem: e.target.checked }))
                        }
                      />
                      <span>Ativo</span>
                    </label>
                  </div>
                  <input
                    id="adm-op"
                    type="range"
                    min={0}
                    max={100}
                    value={draft.emblemOpacity}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, emblemOpacity: Number(e.target.value) }))
                    }
                    className="w-full accent-slate-900 dark:accent-emerald-400 cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="adm-photo-st" className="block text-xs font-semibold">
                    Status da foto
                  </label>
                  <select
                    id="adm-photo-st"
                    value={draft.photoStatus}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, photoStatus: e.target.value as PhotoStatus }))
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  >
                    {Object.entries(PHOTO_STATUS_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="adm-photo-url" className="block text-xs font-semibold">
                    URL da foto
                  </label>
                  <input
                    id="adm-photo-url"
                    type="text"
                    maxLength={300}
                    value={draft.photoUrl}
                    onChange={(e) => setDraft((p) => ({ ...p, photoUrl: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Section 6 */}
          {section === 6 && (
            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="adm-pkg" className="block text-xs font-semibold">
                  Pacote
                </label>
                <select
                  id="adm-pkg"
                  value={draft.packageInterest}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, packageInterest: e.target.value as PackageInterest }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {EXTRA_FEATURE_KEYS.map((key) => (
                  <label
                    key={key}
                    className="flex items-center gap-2 text-xs rounded border border-slate-200 dark:border-slate-800 p-2 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={draft.extraFeatures.includes(key)}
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
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.acceptFooterCredit}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, acceptFooterCredit: e.target.checked }))
                  }
                />
                <span>Crédito discreto no rodapé para Aplicação Mestre</span>
              </label>

              <div className="space-y-1">
                <label htmlFor="adm-notes" className="block text-xs font-semibold">
                  Observações adicionais
                </label>
                <textarea
                  id="adm-notes"
                  rows={3}
                  maxLength={1000}
                  value={draft.additionalNotes}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, additionalNotes: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                />
              </div>
            </div>
          )}

          {/* Save / Approval / Delete Action Bar */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                id="admin-save-project-btn"
                onClick={() => void handleSave()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{saving ? 'Salvando...' : selectedId ? 'Atualizar registro' : 'Salvar no banco'}</span>
              </button>

              {selectedId && (
                <button
                  type="button"
                  onClick={() => void handleSaveAsNew()}
                  disabled={saving}
                  className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Duplicar como novo
                </button>
              )}

              {draft.originMode === 'solicitacao_cliente' && (
                <button
                  type="button"
                  onClick={() => void handleSave('aguardando_aprovacao')}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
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
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Excluir</span>
              </button>
            )}
          </div>
        </section>

        {/* Right: Synchronized Outputs (Preview + Prompt + JSON) */}
        <section className="xl:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1120]">
              <button
                type="button"
                onClick={() => setOutputTab('preview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  outputTab === 'preview'
                    ? 'bg-white dark:bg-[#1A2540] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Prévia Simulada</span>
              </button>
              <button
                type="button"
                onClick={() => setOutputTab('prompt')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  outputTab === 'prompt'
                    ? 'bg-white dark:bg-[#1A2540] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Prompt Pronto</span>
              </button>
              <button
                type="button"
                onClick={() => setOutputTab('json')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  outputTab === 'json'
                    ? 'bg-white dark:bg-[#1A2540] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>JSON</span>
              </button>
            </div>

            {outputTab === 'preview' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  aria-label="Visualizar prévia em desktop"
                  className={`p-1.5 rounded border cursor-pointer ${
                    previewViewport === 'desktop'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  aria-label="Visualizar prévia em celular"
                  className={`p-1.5 rounded border cursor-pointer ${
                    previewViewport === 'mobile'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {outputTab !== 'preview' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy(outputTab)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Baixar</span>
                </button>
              </div>
            )}
          </div>

          {outputTab === 'preview' && (
            <div className="space-y-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prévia do site definitivo sem Welcome Gate, sem seletor de profissões e sem botões comerciais da Aplicação Mestre.
              </p>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0B1120] p-2 flex justify-center overflow-hidden">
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
          )}

          {outputTab === 'prompt' && (
            <pre
              id="admin-generated-prompt"
              className="h-[580px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-4 text-xs font-mono whitespace-pre-wrap leading-relaxed"
            >
              {promptText}
            </pre>
          )}

          {outputTab === 'json' && (
            <pre
              id="admin-generated-json"
              className="h-[580px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-4 text-xs font-mono whitespace-pre leading-relaxed"
            >
              {jsonText}
            </pre>
          )}
        </section>
      </div>

      {stagingModalOpen && selectedId && effectiveSavedSlug && (
        <div
          id="admin-staging-preview-overlay"
          className="fixed inset-0 z-[95] flex flex-col p-3 sm:p-5 bg-slate-950/80 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-staging-preview-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setStagingModalOpen(false);
          }}
        >
          <div className="flex-1 flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] overflow-hidden shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31]">
              <div className="min-w-0">
                <h3 id="admin-staging-preview-title" className="text-sm font-bold truncate">
                  Homologação Real — clientes/{effectiveSavedSlug}/
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Visualização autenticada da versão incubada na AM sincronizada com o último registro salvo no Firestore (sem indexação pública).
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
                  aria-label="Fechar visualização da homologação"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Fechar</span>
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 dark:bg-[#0B1120] p-2 sm:p-4 flex justify-center overflow-hidden">
              {stagingLoading ? (
                <div className="self-center text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Carregando homologação real...
                </div>
              ) : (
                <iframe
                  title={`Homologação real ${effectiveSavedSlug}`}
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
