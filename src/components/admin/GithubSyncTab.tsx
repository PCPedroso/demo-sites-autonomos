import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileDiff,
  FileMinus2,
  FilePlus2,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { buildGithubPrSuggestion } from '../../analytics/githubSyncSuggestion';
import { getCurrentIdToken } from '../../firebase/client';
import type {
  GithubCreatePrResponse,
  GithubDiffFileItem,
  GithubDiffResponse,
  GithubSyncStatusResponse,
} from './adminUtils';

function buildDefaultSyncBranchName(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `aistudio-sync/${stamp}`;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatCommitDate(iso: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

const COMMIT_PREFIX_PRESETS = [
  'feat(admin): ',
  'feat(projects): ',
  'feat(referrals): ',
  'fix(server): ',
  'fix(vitrine): ',
  'docs(workflow): ',
];

const PULL_CHAT_COMMAND =
  'Atualize nossa aplicação por meio do repositório https://github.com/PCPedroso/demo-sites-autonomos.git';

export function GithubSyncTab() {
  const [status, setStatus] = useState<GithubSyncStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [diffData, setDiffData] = useState<GithubDiffResponse | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);

  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [pathFilter, setPathFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'added' | 'modified' | 'deleted'>('all');

  const [commitMessage, setCommitMessage] = useState('');
  const [prTitle, setPrTitle] = useState('');
  const [prTitleEditedManually, setPrTitleEditedManually] = useState(false);
  const [branchName, setBranchName] = useState<string>(() => buildDefaultSyncBranchName());
  const [prDescription, setPrDescription] = useState('');
  const [autoFillInfo, setAutoFillInfo] = useState<{
    fromChangelog: boolean;
    areasCount: number;
  } | null>(null);

  const [submittingPr, setSubmittingPr] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdPr, setCreatedPr] = useState<GithubCreatePrResponse | null>(null);

  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedChecklistCmd, setCopiedChecklistCmd] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    setStatusError(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) {
        setStatusError('Sessão administrativa não autenticada.');
        return;
      }

      const fetchStatusOnce = async () => {
        const res = await fetch('/api/github-sync/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('NON_JSON_RESPONSE');
        }
        const data = (await res.json()) as GithubSyncStatusResponse & { error?: string };
        return { res, data };
      };

      let result: { res: Response; data: GithubSyncStatusResponse & { error?: string } };
      try {
        result = await fetchStatusOnce();
      } catch {
        // Retry once after brief delay in case the dev server just restarted
        await new Promise((resolve) => window.setTimeout(resolve, 700));
        result = await fetchStatusOnce();
      }

      if (!result.res.ok || !result.data.ok) {
        setStatusError(
          result.data.error || 'Não foi possível consultar o status da integração GitHub.',
        );
        return;
      }
      setStatus(result.data);
    } catch {
      setStatusError(
        'Falha de rede ao consultar o status do GitHub. Se o servidor acabou de reiniciar, clique em "Tentar novamente".',
      );
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleLoadDiff = async () => {
    setLoadingDiff(true);
    setDiffError(null);
    setSubmitError(null);
    try {
      const token = await getCurrentIdToken();
      if (!token) {
        setDiffError('Sessão administrativa não autenticada.');
        return;
      }
      const res = await fetch('/api/github-sync/diff', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as GithubDiffResponse;
      if (!res.ok || !data.ok) {
        setDiffError(data.error || 'Não foi possível comparar o workspace com o GitHub.');
        return;
      }
      setDiffData(data);
      const allItems = [...data.added, ...data.modified, ...data.deleted];
      const allChanged = allItems.map((i) => i.path);
      setSelectedPaths(new Set(allChanged));

      const suggestion =
        data.suggestion ||
        buildGithubPrSuggestion({
          items: allItems.map((i) => ({ path: i.path, status: i.status })),
        });

      setCommitMessage(suggestion.commitMessage);
      setPrTitle(suggestion.prTitle);
      setPrTitleEditedManually(false);
      setBranchName(suggestion.branchName || buildDefaultSyncBranchName());
      setPrDescription(suggestion.prDescription);
      setAutoFillInfo(
        allItems.length > 0
          ? {
              fromChangelog: suggestion.fromChangelog,
              areasCount: suggestion.impactedAreas.length,
            }
          : null,
      );
    } catch {
      setDiffError('Erro de comunicação ao calcular o diff com o GitHub.');
    } finally {
      setLoadingDiff(false);
    }
  };

  const allDiffItems = useMemo<GithubDiffFileItem[]>(() => {
    if (!diffData) return [];
    return [...diffData.added, ...diffData.modified, ...diffData.deleted];
  }, [diffData]);

  const visibleDiffItems = useMemo(() => {
    const query = pathFilter.trim().toLowerCase();
    return allDiffItems.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (query && !item.path.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [allDiffItems, pathFilter, statusFilter]);

  const selectedCount = selectedPaths.size;
  const hasFirestoreRulesChanged = useMemo(
    () => selectedPaths.has('firestore.rules') || selectedPaths.has('firebase-blueprint.json'),
    [selectedPaths],
  );
  const hasChangelogChanged = useMemo(
    () => selectedPaths.has('CHANGELOG.md'),
    [selectedPaths],
  );

  const togglePathSelection = (filePath: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(filePath)) next.delete(filePath);
      else next.add(filePath);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      for (const item of visibleDiffItems) {
        next.add(item.path);
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedPaths(new Set());
  };

  const handleRegenerateSuggestion = () => {
    const selectedItems = allDiffItems
      .filter((item) => selectedPaths.has(item.path))
      .map((item) => ({ path: item.path, status: item.status }));
    const suggestion = buildGithubPrSuggestion({ items: selectedItems });
    setCommitMessage(suggestion.commitMessage);
    setPrTitle(suggestion.prTitle);
    setPrTitleEditedManually(false);
    setBranchName(suggestion.branchName);
    setPrDescription(suggestion.prDescription);
    setAutoFillInfo(
      selectedItems.length > 0
        ? { fromChangelog: false, areasCount: suggestion.impactedAreas.length }
        : null,
    );
  };

  const handleCommitMessageChange = (value: string) => {
    setCommitMessage(value);
    if (!prTitleEditedManually) {
      setPrTitle(value);
    }
  };

  const handleCreatePullRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingPr(true);
    setSubmitError(null);
    setCreatedPr(null);

    try {
      const token = await getCurrentIdToken();
      if (!token) {
        setSubmitError('Sessão administrativa expirada. Faça login novamente.');
        return;
      }

      const res = await fetch('/api/github-sync/create-pr', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          commitMessage: commitMessage.trim(),
          prTitle: (prTitle || commitMessage).trim(),
          prDescription: prDescription.trim(),
          branchName: branchName.trim(),
          selectedPaths: Array.from(selectedPaths),
        }),
      });

      const data = (await res.json()) as GithubCreatePrResponse;
      if (!res.ok || !data.ok) {
        setSubmitError(data.error || 'Não foi possível criar o Pull Request.');
        return;
      }

      setCreatedPr(data);
      setCommitMessage('');
      setPrTitle('');
      setPrTitleEditedManually(false);
      setPrDescription('');
      setBranchName(buildDefaultSyncBranchName());
      await loadStatus();
    } catch {
      setSubmitError('Falha de comunicação ao enviar alterações para o GitHub.');
    } finally {
      setSubmittingPr(false);
    }
  };

  const handleCopyText = async (text: string, target: 'prompt' | 'cmd') => {
    try {
      await navigator.clipboard.writeText(text);
      if (target === 'prompt') {
        setCopiedPrompt(true);
        window.setTimeout(() => setCopiedPrompt(false), 2500);
      } else {
        setCopiedChecklistCmd(true);
        window.setTimeout(() => setCopiedChecklistCmd(false), 2500);
      }
    } catch {
      // Clipboard API unavailable
    }
  };

  const canWritePr = Boolean(status?.availableInThisEnv && status?.tokenConfigured);

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Status do Ambiente */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <GitBranch className="w-5 h-5 text-emerald-700 dark:text-[#10B981]" aria-hidden="true" />
              <h2 className="text-base sm:text-lg font-bold">
                Sincronização com GitHub (Push via Pull Request)
              </h2>
              {status && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-md ${
                    status.availableInThisEnv
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]'
                      : 'bg-amber-100 text-amber-900 dark:bg-[#472A00] dark:text-[#FFDDB8]'
                  }`}
                >
                  {status.availableInThisEnv ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                      Dev Preview (PR habilitado)
                    </>
                  ) : (
                    <>
                      <Lock className="w-3 h-3" aria-hidden="true" />
                      Produção (somente leitura)
                    </>
                  )}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Compare o workspace atual do AI Studio com o repositório remoto e abra um{' '}
              <strong>Pull Request</strong> direto na API do GitHub, sem depender de exportação manual em{' '}
              <code>.zip</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loadingStatus}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#1A2540] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Atualizar status</span>
            </button>

            <button
              type="button"
              onClick={() => void handleLoadDiff()}
              disabled={loadingDiff || loadingStatus}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <FileDiff
                className={`w-3.5 h-3.5 ${loadingDiff ? 'animate-pulse' : ''}`}
                aria-hidden="true"
              />
              <span>
                {loadingDiff ? 'Comparando arquivos...' : 'Comparar workspace com a main'}
              </span>
            </button>
          </div>
        </div>

        {statusError && (
          <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2">
            <span>{statusError}</span>
            <button
              type="button"
              onClick={() => void loadStatus()}
              disabled={loadingStatus}
              className="px-2.5 py-1 rounded-md border border-rose-300 dark:border-rose-700 bg-white/80 dark:bg-rose-950/60 font-semibold hover:bg-white dark:hover:bg-rose-900/60 cursor-pointer shrink-0"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {status && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 pt-1">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-3.5 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Repositório &amp; Branch Base
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-white break-all">
                {status.repoFullName}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Branch alvo dos PRs: <code>{status.baseBranch}</code>
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-3.5 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Versão Ancorada Local (VERSION.json)
              </p>
              {status.localAnchor ? (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <code className="text-xs font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                      {status.localAnchor.shortHash}
                    </code>
                    {status.baseCommit ? (
                      status.localAnchor.commitHash === status.baseCommit.sha ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]">
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          Alinhado com {status.baseBranch}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-900 dark:bg-[#472A00] dark:text-[#FFDDB8]">
                          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                          Remoto avançou
                        </span>
                      )
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-1">
                    {status.localAnchor.commitMessage || `Branch ${status.localAnchor.branch}`}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {status.localAnchor.syncSource} ·{' '}
                    {formatCommitDate(
                      status.localAnchor.syncedAtIso || status.localAnchor.commitDateIso,
                    )}
                  </p>
                </>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhuma âncora registrada em <code>VERSION.json</code>.
                </p>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-3.5 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Último Commit Remoto
              </p>
              {status.baseCommit ? (
                <>
                  <div className="flex items-center gap-2">
                    <code className="text-xs font-bold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                      {status.baseCommit.shortSha}
                    </code>
                    <a
                      href={status.baseCommit.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-[#10B981] hover:underline"
                    >
                      <span>Ver no GitHub</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-1">
                    {status.baseCommit.message}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {status.baseCommit.authorName} · {formatCommitDate(status.baseCommit.dateIso)}
                  </p>
                </>
              ) : (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  {status.connectionError || 'Não foi possível ler o último commit.'}
                </p>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-3.5 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Autenticação do Servidor (Secret)
              </p>
              <div className="flex items-center gap-1.5">
                <KeyRound
                  className={`w-4 h-4 ${
                    status.tokenConfigured
                      ? 'text-emerald-600 dark:text-[#10B981]'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-sm font-bold">
                  {status.tokenConfigured
                    ? 'GITHUB_TOKEN configurado'
                    : 'GITHUB_TOKEN não configurado'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {status.tokenConfigured
                  ? 'Credencial isolada no backend; nunca enviada ao navegador.'
                  : 'Sem token, é possível comparar repositórios públicos, mas não abrir PRs.'}
              </p>
            </div>
          </div>
        )}

        {status && !status.availableInThisEnv && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-950 dark:text-amber-100 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              Você está acessando a URL publicada (produção)
            </p>
            <p>
              Por segurança, a criação de commits e Pull Requests fica bloqueada em produção, pois o
              servidor publicado executa apenas o build estático (<code>dist/</code>). Para comparar e
              enviar alterações para o GitHub, abra o Admin pela <strong>URL de Desenvolvimento (Dev Preview)</strong>.
            </p>
          </div>
        )}

        {status && !status.tokenConfigured && (
          <div className="rounded-lg border border-sky-300 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/30 p-4 text-xs text-slate-800 dark:text-slate-200 space-y-2">
            <p className="font-bold flex items-center gap-1.5 text-sky-900 dark:text-sky-200">
              <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
              Como configurar o <code>GITHUB_TOKEN</code> (única configuração necessária)
            </p>
            <ol className="list-decimal pl-5 space-y-1">
              <li>
                No GitHub, acesse{' '}
                <strong>Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong>{' '}
                e clique em <em>Generate new token</em>.
              </li>
              <li>
                Em <strong>Repository access</strong>, selecione{' '}
                <em>Only select repositories</em> → escolha{' '}
                <code>{status.repoFullName}</code>.
              </li>
              <li>
                Em <strong>Repository permissions</strong>, habilite apenas:{' '}
                <code>Contents: Read and write</code> e <code>Pull requests: Read and write</code>.
              </li>
              <li>
                No painel do AI Studio, abra <strong>Settings → Secrets</strong> (ou arquivo{' '}
                <code>.env</code> local) e crie a variável <code>GITHUB_TOKEN</code> com o token gerado.
                Nunca salve esse token no código nem no Firestore.
              </li>
            </ol>
          </div>
        )}
      </section>

      {/* Guia Operacional Claro para Desenvolvedores */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-2.5">
          <BookOpen className="w-5 h-5 text-emerald-700 dark:text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h3 className="text-base font-bold">
              Guia de Fluxo Git — Como proceder sem dúvidas (para toda a equipe)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Leia antes de sincronizar. Este fluxo garante que o AI Studio, o GitHub e os computadores locais nunca sobrescrevam trabalho alheio.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Card 1: Push AI Studio -> GitHub */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE] text-xs font-bold">
                1
              </span>
              <h4 className="text-sm font-bold flex items-center gap-1.5">
                <span>AI Studio</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span>GitHub (Push)</span>
              </h4>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Use <strong>esta tela</strong> quando alterações foram feitas aqui no AI Studio e precisam ir para o repositório oficial.
            </p>
            <ol className="list-decimal pl-4 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              <li>
                Clique em <strong>&quot;Comparar workspace com a main&quot;</strong> acima para listar apenas o que mudou.
              </li>
              <li>
                Revise os arquivos marcados. Se alterou regras do banco ou entregas, confira{' '}
                <code>firestore.rules</code> e <code>CHANGELOG.md</code>.
              </li>
              <li>
                Escreva uma mensagem no padrão <code>tipo(escopo): resumo</code> e clique em{' '}
                <strong>&quot;Criar Branch e Abrir Pull Request&quot;</strong>.
              </li>
              <li>
                Abra o link do PR no GitHub, confira o diff visual e clique em <strong>Merge pull request</strong> na{' '}
                <code>main</code>.
              </li>
            </ol>
            <p className="text-[11px] text-emerald-700 dark:text-[#6FFBBE] font-semibold">
              Regra de ouro: nunca damos push direto na <code>main</code> sem PR revisado.
            </p>
          </div>

          {/* Card 2: Pull GitHub -> AI Studio */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 text-xs font-bold">
                2
              </span>
              <h4 className="text-sm font-bold flex items-center gap-1.5">
                <span>GitHub</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span>AI Studio (Pull)</span>
              </h4>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              <strong>Este painel NÃO faz <code>git pull</code> automático</strong> em runtime — porque sobrescrever arquivos com o servidor rodando pode quebrar o app, apagar configs locais ou pular testes e build.
            </p>
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] p-2.5 space-y-2">
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Quando houver código novo na <code>main</code> do GitHub, peça no chat do AI Studio:
              </p>
              <code className="block text-[11px] p-2 rounded bg-slate-100 dark:bg-[#0B1120] text-slate-800 dark:text-slate-200 break-words">
                {PULL_CHAT_COMMAND}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyText(PULL_CHAT_COMMAND, 'prompt')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                    <span>Comando copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Copiar comando para o chat</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              O agente faz o diff seguro, preserva <code>firebase-applet-config.json</code>, remove arquivos obsoletos e roda testes + build.
            </p>
          </div>

          {/* Card 3: Devs Locais & Fallback .zip */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200 text-xs font-bold">
                3
              </span>
              <h4 className="text-sm font-bold flex items-center gap-1.5">
                <Terminal className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span>Trabalho no PC &amp; Segurança</span>
              </h4>
            </div>
            <ul className="list-disc pl-4 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              <li>
                <strong>No VS Code / Cursor:</strong> crie branches curtas a partir da <code>main</code> (ex.:{' '}
                <code>feat/nova-aba</code>) e respeite o mapa de pastas em <code>docs/GUIA_DESENVOLVEDORES.md</code>.
              </li>
              <li>
                <strong>Validação obrigatória antes de todo merge:</strong>
                <div className="mt-1 flex items-center gap-1.5">
                  <code className="text-[10px] px-2 py-1 rounded bg-slate-200/80 dark:bg-[#0B1120] break-all">
                    npm test &amp;&amp; npm run lint &amp;&amp; npm run build &amp;&amp; npx eslint firestore.rules
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        'npm test && npm run lint && npm run build && npx eslint firestore.rules',
                        'cmd',
                      )
                    }
                    title="Copiar comando"
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                  >
                    {copiedChecklistCmd ? (
                      <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </li>
              <li>
                <strong>Se precisar usar <code>.zip</code> manual:</strong> nunca só extraia por cima; use espelhamento (<code>robocopy /MIR</code> ou <code>rsync --delete</code> preservando <code>.git</code>) para não deixar arquivos órfãos.
              </li>
              <li>
                <strong>Bloqueio automático de segredos:</strong> <code>.env*</code> (exceto <code>.env.example</code>), <code>node_modules/</code>, <code>dist/</code> e <code>.aistudio/</code> nunca são enviados.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* PRs Abertos no Repositório */}
      {status && status.openPullRequests.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <GitPullRequest className="w-4 h-4 text-emerald-700 dark:text-[#10B981]" aria-hidden="true" />
            <span>Pull Requests abertos aguardando revisão/merge ({status.openPullRequests.length})</span>
          </h3>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {status.openPullRequests.map((pr) => (
              <div
                key={pr.number}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    #{pr.number} · {pr.title}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    Branch <code>{pr.branchName}</code> · aberto por {pr.authorLogin} em{' '}
                    {formatCommitDate(pr.createdAtIso)}
                  </p>
                </div>
                <a
                  href={pr.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-emerald-700 dark:text-[#10B981] hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>Revisar PR</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Resultado do PR criado agora */}
      {createdPr && createdPr.ok && (
        <div className="rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/40 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-emerald-900 dark:text-[#6FFBBE] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              Pull Request #{createdPr.prNumber} criado com sucesso!
            </p>
            <p className="text-xs text-emerald-900/90 dark:text-emerald-100">
              Branch <code>{createdPr.branchName}</code> · Commit{' '}
              <code>{createdPr.shortCommitSha}</code> · {createdPr.filesCommitted} arquivo(s) (
              {createdPr.addedCount} novo(s), {createdPr.modifiedCount} modificado(s),{' '}
              {createdPr.deletedCount} removido(s)).
            </p>
            <p className="text-xs text-emerald-800 dark:text-emerald-200">
              Próximo passo: abra o Pull Request no GitHub, confira o diff e faça o merge na{' '}
              <code>{status?.baseBranch || 'main'}</code>.
            </p>
          </div>
          {createdPr.prUrl && (
            <a
              href={createdPr.prUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-lg bg-emerald-700 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 shrink-0"
            >
              <span>Abrir PR #{createdPr.prNumber} no GitHub</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      )}

      {/* Erro ao calcular diff */}
      {diffError && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-200">
          {diffError}
        </div>
      )}

      {/* Comparador + Formulário de PR */}
      {diffData && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Lista de arquivos alterados */}
          <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold">
                  Diferenças encontradas ({allDiffItems.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Comparado contra <code>{diffData.baseBranch}</code> (
                  <code>{diffData.baseCommit.shortSha}</code>) · {diffData.unchangedCount}{' '}
                  arquivo(s) idêntico(s).
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={handleSelectAllVisible}
                  className="px-2.5 py-1 font-semibold rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Marcar visíveis
                </button>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="px-2.5 py-1 font-semibold rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Limpar ({selectedCount})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`p-2.5 rounded-lg border text-left cursor-pointer ${
                  statusFilter === 'all'
                    ? 'border-emerald-600 bg-emerald-50/70 dark:bg-[#003824]/50'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A]'
                }`}
              >
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">Todos</span>
                <span className="font-bold text-sm tabular-nums">{allDiffItems.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('added')}
                className={`p-2.5 rounded-lg border text-left cursor-pointer ${
                  statusFilter === 'added'
                    ? 'border-emerald-600 bg-emerald-50/70 dark:bg-[#003824]/50'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A]'
                }`}
              >
                <span className="block text-[11px] text-emerald-700 dark:text-[#6FFBBE]">
                  Adicionados
                </span>
                <span className="font-bold text-sm tabular-nums">{diffData.added.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('modified')}
                className={`p-2.5 rounded-lg border text-left cursor-pointer ${
                  statusFilter === 'modified'
                    ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/50'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A]'
                }`}
              >
                <span className="block text-[11px] text-sky-700 dark:text-sky-300">Modificados</span>
                <span className="font-bold text-sm tabular-nums">{diffData.modified.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('deleted')}
                className={`p-2.5 rounded-lg border text-left cursor-pointer ${
                  statusFilter === 'deleted'
                    ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/50'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F172A]'
                }`}
              >
                <span className="block text-[11px] text-rose-700 dark:text-rose-300">
                  Removidos
                </span>
                <span className="font-bold text-sm tabular-nums">{diffData.deleted.length}</span>
              </button>
            </div>

            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={pathFilter}
                onChange={(e) => setPathFilter(e.target.value)}
                placeholder="Filtrar por caminho do arquivo (ex.: src/components/)"
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-slate-100"
              />
            </div>

            {allDiffItems.length === 0 ? (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-5 text-center space-y-1">
                <CheckCircle2
                  className="w-6 h-6 text-emerald-600 dark:text-[#10B981] mx-auto"
                  aria-hidden="true"
                />
                <p className="text-sm font-bold">Tudo sincronizado!</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Todos os {diffData.unchangedCount} arquivos elegíveis deste workspace já estão
                  idênticos à branch <code>{diffData.baseBranch}</code> no GitHub.
                </p>
              </div>
            ) : (
              <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {visibleDiffItems.map((item) => {
                  const checked = selectedPaths.has(item.path);
                  return (
                    <label
                      key={item.path}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs hover:bg-slate-50 dark:hover:bg-[#1A2540]/60 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePathSelection(item.path)}
                          className="rounded border-slate-300 dark:border-slate-600 accent-emerald-600 shrink-0"
                        />
                        {item.status === 'added' && (
                          <FilePlus2
                            className="w-3.5 h-3.5 text-emerald-600 dark:text-[#10B981] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {item.status === 'modified' && (
                          <FileDiff
                            className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {item.status === 'deleted' && (
                          <FileMinus2
                            className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <code className="truncate text-slate-800 dark:text-slate-200">
                          {item.path}
                        </code>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {item.status === 'deleted'
                            ? `-${formatBytes(item.remoteSize)}`
                            : formatBytes(item.localSize)}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                            item.status === 'added'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]'
                              : item.status === 'modified'
                                ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          }`}
                        >
                          {item.status === 'added'
                            ? 'Novo'
                            : item.status === 'modified'
                              ? 'Editado'
                              : 'Removido'}
                        </span>
                      </div>
                    </label>
                  );
                })}
                {visibleDiffItems.length === 0 && (
                  <p className="p-4 text-xs text-center text-slate-500">
                    Nenhum arquivo corresponde ao filtro aplicado.
                  </p>
                )}
              </div>
            )}

            {diffData.skippedOversized.length > 0 && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-[11px] text-amber-900 dark:text-amber-200">
                Arquivos acima de 4 MiB ignorados automaticamente:{' '}
                {diffData.skippedOversized.map((s) => s.path).join(', ')}
              </div>
            )}
          </section>

          {/* Formulário de Commit e Abertura do Pull Request */}
          <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold flex items-center gap-2">
                  <GitCommitHorizontal
                    className="w-4 h-4 text-emerald-700 dark:text-[#10B981]"
                    aria-hidden="true"
                  />
                  <span>Criar Commit &amp; Pull Request</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Envia os {selectedCount} arquivo(s) selecionado(s) para uma nova branch e abre PR na{' '}
                  <code>{diffData.baseBranch}</code>.
                </p>
              </div>
              {allDiffItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleRegenerateSuggestion}
                  disabled={selectedCount === 0}
                  title="Recalcular campos sugeridos considerando apenas os arquivos marcados"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer shrink-0"
                >
                  <Sparkles className="w-3 h-3 text-emerald-600 dark:text-[#10B981]" aria-hidden="true" />
                  <span>Regerar pelos marcados</span>
                </button>
              )}
            </div>

            {autoFillInfo && allDiffItems.length > 0 && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 text-[11px] text-emerald-900 dark:text-emerald-100 flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-emerald-700 dark:text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Campos preenchidos automaticamente{' '}
                  {autoFillInfo.fromChangelog
                    ? 'a partir do CHANGELOG.md e das alterações detectadas'
                    : `analisando ${autoFillInfo.areasCount} área(s) modificada(s)`}
                  . Revise cada campo abaixo e clique no botão verde para confirmar.
                </span>
              </div>
            )}

            {hasFirestoreRulesChanged && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-[11px] text-amber-950 dark:text-amber-100 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-bold">Atenção: alterações em regras/schema do Firebase</p>
                  <p>
                    Você incluiu <code>firestore.rules</code> ou <code>firebase-blueprint.json</code>.
                    Lembre-se de validar com <code>npx eslint firestore.rules</code> e publicar as
                    regras no Console do Firebase após o merge.
                  </p>
                </div>
              </div>
            )}

            {!hasChangelogChanged && allDiffItems.length > 0 && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] p-3 text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Dica: para mudanças funcionais relevantes, mantenha o <code>CHANGELOG.md</code>{' '}
                  atualizado antes de enviar o PR.
                </span>
              </div>
            )}

            <form onSubmit={(e) => void handleCreatePullRequest(e)} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">
                  Atalhos de padrão de commit
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {COMMIT_PREFIX_PRESETS.map((prefix) => (
                    <button
                      key={prefix}
                      type="button"
                      onClick={() => handleCommitMessageChange(prefix)}
                      className="px-2 py-1 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {prefix.trim()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="gh-commit-msg" className="block text-xs font-semibold">
                  Mensagem do commit *
                </label>
                <input
                  id="gh-commit-msg"
                  type="text"
                  required
                  minLength={5}
                  maxLength={160}
                  value={commitMessage}
                  onChange={(e) => handleCommitMessageChange(e.target.value)}
                  placeholder="ex.: feat(admin): adiciona sincronização de PR no painel"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gh-pr-title" className="block text-xs font-semibold">
                  Título do Pull Request *
                </label>
                <input
                  id="gh-pr-title"
                  type="text"
                  required
                  minLength={5}
                  maxLength={160}
                  value={prTitle}
                  onChange={(e) => {
                    setPrTitle(e.target.value);
                    setPrTitleEditedManually(true);
                  }}
                  placeholder="Título que aparecerá na aba Pull Requests do GitHub"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gh-branch-name" className="block text-xs font-semibold">
                  Nova branch (nunca envia direto para <code>{diffData.baseBranch}</code>) *
                </label>
                <input
                  id="gh-branch-name"
                  type="text"
                  required
                  minLength={3}
                  maxLength={80}
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gh-pr-desc" className="block text-xs font-semibold">
                  Observações adicionais no PR (opcional)
                </label>
                <textarea
                  id="gh-pr-desc"
                  rows={6}
                  maxLength={4000}
                  value={prDescription}
                  onChange={(e) => setPrDescription(e.target.value)}
                  placeholder="Contexto para quem for revisar este PR no GitHub (a lista de arquivos é anexada automaticamente)."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-slate-900 dark:text-slate-100"
                />
              </div>

              {submitError && (
                <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={!canWritePr || submittingPr || selectedCount === 0}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
              >
                <GitPullRequest className="w-4 h-4" aria-hidden="true" />
                <span>
                  {submittingPr
                    ? 'Enviando arquivos e abrindo PR...'
                    : !status?.availableInThisEnv
                      ? 'Disponível apenas no Dev Preview'
                      : !status?.tokenConfigured
                        ? 'Configure GITHUB_TOKEN para abrir PR'
                        : `Criar Branch e Abrir Pull Request (${selectedCount} arquivo${selectedCount === 1 ? '' : 's'})`}
                </span>
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
