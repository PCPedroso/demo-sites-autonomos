import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildGithubPrSuggestion,
  type GithubPrSuggestion,
} from '../../src/analytics/githubSyncSuggestion.ts';
import { PROJECT_ROOT, sanitizeLine, sanitizeMultiline } from '../firebaseConfig.ts';

export const DEFAULT_GITHUB_REPO = 'PCPedroso/demo-sites-autonomos';
export const DEFAULT_GITHUB_BASE_BRANCH = 'main';
export const MAX_SYNC_FILE_BYTES = 4 * 1024 * 1024; // 4 MiB per file
export const MAX_FILES_PER_PR = 250;

const REPO_SLUG_RE = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
const BRANCH_NAME_RE = /^[a-zA-Z0-9._/-]{3,80}$/;

const EXCLUDED_DIRS = new Set([
  '.git',
  '.aistudio',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.next',
  '.turbo',
  '.cache',
  '.pix-data',
]);

const EXCLUDED_EXACT_FILES = new Set([
  '.DS_Store',
  'DRAFT_firestore.rules',
  'firebase-debug.log',
  'firestore-debug.log',
]);

export interface GithubSyncRuntimeConfig {
  owner: string;
  repo: string;
  fullName: string;
  baseBranch: string;
  environment: 'development' | 'production';
  availableInThisEnv: boolean;
  tokenConfigured: boolean;
  token: string;
  configError: string | null;
}

export interface WorkspaceFileEntry {
  path: string;
  sha: string;
  size: number;
}

export interface DiffFileItem {
  path: string;
  status: 'added' | 'modified' | 'deleted';
  localSize: number;
  remoteSize: number;
  localSha?: string;
  remoteSha?: string;
}

export interface RemoteCommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  authorName: string;
  dateIso: string;
  htmlUrl: string;
}

export interface OpenPullRequestSummary {
  number: number;
  title: string;
  branchName: string;
  htmlUrl: string;
  createdAtIso: string;
  authorLogin: string;
}

export interface LocalVersionAnchor {
  repository: string;
  branch: string;
  commitHash: string;
  shortHash: string;
  commitDateIso: string;
  commitMessage: string;
  syncedAtIso: string;
  syncSource: string;
}

export interface GithubDiffResult {
  repoFullName: string;
  baseBranch: string;
  baseCommit: RemoteCommitSummary;
  added: DiffFileItem[];
  modified: DiffFileItem[];
  deleted: DiffFileItem[];
  unchangedCount: number;
  skippedOversized: Array<{ path: string; size: number }>;
  ignoredRules: string[];
  openSyncPrs: OpenPullRequestSummary[];
  suggestion: GithubPrSuggestion;
}

export interface CreateSyncPrInput {
  adminEmail: string;
  commitMessage: string;
  prTitle: string;
  prDescription: string;
  branchName: string;
  selectedPaths: string[];
}

export interface CreateSyncPrResult {
  prNumber: number;
  prUrl: string;
  branchName: string;
  commitSha: string;
  shortCommitSha: string;
  filesCommitted: number;
  addedCount: number;
  modifiedCount: number;
  deletedCount: number;
}

interface RemoteTreeBlob {
  path: string;
  mode: string;
  type: string;
  sha: string;
  size?: number;
}

export function isValidBranchName(branch: string): boolean {
  if (!BRANCH_NAME_RE.test(branch)) return false;
  if (branch.includes('..') || branch.includes('//')) return false;
  if (branch.startsWith('/') || branch.endsWith('/')) return false;
  if (branch.startsWith('.') || branch.endsWith('.')) return false;
  return true;
}

export function isSafeSyncRelativePath(relPath: string): boolean {
  if (!relPath || typeof relPath !== 'string') return false;
  if (relPath.includes('\0') || relPath.includes('\\')) return false;
  if (relPath.startsWith('/')) return false;
  const segments = relPath.split('/');
  return segments.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

export function isIgnoredSyncPath(relPath: string): boolean {
  if (!isSafeSyncRelativePath(relPath)) return true;
  const segments = relPath.split('/');
  for (const seg of segments) {
    if (EXCLUDED_DIRS.has(seg)) return true;
  }
  const baseName = segments[segments.length - 1];
  if (EXCLUDED_EXACT_FILES.has(baseName)) return true;
  if (baseName.endsWith('.log')) return true;
  if (baseName === '.env' || (baseName.startsWith('.env.') && baseName !== '.env.example')) {
    return true;
  }
  return false;
}

export function computeGitBlobSha(content: Buffer): string {
  const header = Buffer.from(`blob ${content.length}\0`, 'utf8');
  return crypto.createHash('sha1').update(header).update(content).digest('hex');
}

export function getGithubSyncConfig(): GithubSyncRuntimeConfig {
  const rawRepo = (process.env.GITHUB_REPO || DEFAULT_GITHUB_REPO).trim();
  const rawBranch = (process.env.GITHUB_BASE_BRANCH || DEFAULT_GITHUB_BASE_BRANCH).trim();
  const token = (process.env.GITHUB_TOKEN || '').trim();
  const isProd = process.env.NODE_ENV === 'production';
  const allowInProd = process.env.GITHUB_SYNC_ALLOW_IN_PROD === 'true';

  let owner = 'PCPedroso';
  let repo = 'demo-sites-autonomos';
  let configError: string | null = null;

  if (REPO_SLUG_RE.test(rawRepo)) {
    const [parsedOwner, parsedRepo] = rawRepo.split('/');
    owner = parsedOwner;
    repo = parsedRepo;
  } else {
    configError = 'Variável GITHUB_REPO inválida. Use o formato dono/repositorio.';
  }

  const baseBranch = isValidBranchName(rawBranch) ? rawBranch : DEFAULT_GITHUB_BASE_BRANCH;
  if (!isValidBranchName(rawBranch)) {
    configError = configError || 'Variável GITHUB_BASE_BRANCH inválida.';
  }

  return {
    owner,
    repo,
    fullName: `${owner}/${repo}`,
    baseBranch,
    environment: isProd ? 'production' : 'development',
    availableInThisEnv: !isProd || allowInProd,
    tokenConfigured: token.length > 0,
    token,
    configError,
  };
}

export async function scanWorkspaceFiles(
  rootDir: string = PROJECT_ROOT,
): Promise<{
  files: Map<string, WorkspaceFileEntry>;
  skippedOversized: Array<{ path: string; size: number }>;
}> {
  const resolvedRoot = path.resolve(rootDir);
  const files = new Map<string, WorkspaceFileEntry>();
  const skippedOversized: Array<{ path: string; size: number }> = [];

  async function walk(currentDir: string, relPrefix: string): Promise<void> {
    const entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (isIgnoredSyncPath(relPath)) continue;

      const absPath = path.resolve(currentDir, entry.name);
      if (!absPath.startsWith(resolvedRoot + path.sep)) continue;

      if (entry.isDirectory()) {
        await walk(absPath, relPath);
      } else if (entry.isFile()) {
        const stat = await fs.promises.stat(absPath);
        if (stat.size > MAX_SYNC_FILE_BYTES) {
          skippedOversized.push({ path: relPath, size: stat.size });
          continue;
        }
        const content = await fs.promises.readFile(absPath);
        files.set(relPath, {
          path: relPath,
          sha: computeGitBlobSha(content),
          size: content.length,
        });
      }
    }
  }

  await walk(resolvedRoot, '');
  return { files, skippedOversized };
}

export function diffWorkspaceAgainstRemoteTree(
  localFiles: Map<string, WorkspaceFileEntry>,
  remoteTree: RemoteTreeBlob[],
): {
  added: DiffFileItem[];
  modified: DiffFileItem[];
  deleted: DiffFileItem[];
  unchangedCount: number;
} {
  const remoteBlobs = new Map<string, RemoteTreeBlob>();
  for (const item of remoteTree) {
    if (item.type !== 'blob') continue;
    if (isIgnoredSyncPath(item.path)) continue;
    remoteBlobs.set(item.path, item);
  }

  const added: DiffFileItem[] = [];
  const modified: DiffFileItem[] = [];
  const deleted: DiffFileItem[] = [];
  let unchangedCount = 0;

  for (const [relPath, local] of localFiles.entries()) {
    const remote = remoteBlobs.get(relPath);
    if (!remote) {
      added.push({
        path: relPath,
        status: 'added',
        localSize: local.size,
        remoteSize: 0,
        localSha: local.sha,
      });
    } else if (remote.sha !== local.sha) {
      modified.push({
        path: relPath,
        status: 'modified',
        localSize: local.size,
        remoteSize: typeof remote.size === 'number' ? remote.size : 0,
        localSha: local.sha,
        remoteSha: remote.sha,
      });
    } else {
      unchangedCount += 1;
    }
  }

  for (const [relPath, remote] of remoteBlobs.entries()) {
    if (!localFiles.has(relPath)) {
      deleted.push({
        path: relPath,
        status: 'deleted',
        localSize: 0,
        remoteSize: typeof remote.size === 'number' ? remote.size : 0,
        remoteSha: remote.sha,
      });
    }
  }

  added.sort((a, b) => a.path.localeCompare(b.path));
  modified.sort((a, b) => a.path.localeCompare(b.path));
  deleted.sort((a, b) => a.path.localeCompare(b.path));

  return { added, modified, deleted, unchangedCount };
}

export class GithubApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function githubApiFetch<T>(
  cfg: GithubSyncRuntimeConfig,
  apiSubpath: string,
  options?: {
    method?: 'GET' | 'POST';
    body?: unknown;
    requireToken?: boolean;
  },
): Promise<T> {
  if (cfg.configError) {
    throw new GithubApiError(400, cfg.configError);
  }
  if (options?.requireToken && !cfg.token) {
    throw new GithubApiError(
      400,
      'GITHUB_TOKEN não configurado nas variáveis do servidor (Secrets).',
    );
  }

  const cleanSubpath = apiSubpath.startsWith('/') ? apiSubpath : `/${apiSubpath}`;
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}${cleanSubpath}`;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'SitesAutonomos-AdminSync/1.0',
  };
  if (cfg.token) {
    headers.Authorization = `Bearer ${cfg.token}`;
  }
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method: options?.method || 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    let remoteMsg = '';
    try {
      const errJson = (await res.json()) as { message?: string };
      remoteMsg = sanitizeLine(errJson.message || '', 220);
    } catch {
      remoteMsg = '';
    }

    if (res.status === 401) {
      throw new GithubApiError(
        401,
        'Token do GitHub inválido ou expirado. Atualize o segredo GITHUB_TOKEN no servidor.',
      );
    }
    if (res.status === 403) {
      throw new GithubApiError(
        403,
        remoteMsg.toLowerCase().includes('rate limit')
          ? 'Limite de requisições da API do GitHub atingido. Configure GITHUB_TOKEN para autenticar.'
          : `Permissão insuficiente no repositório (${remoteMsg || 'verifique Contents e Pull requests no GITHUB_TOKEN'}).`,
      );
    }
    if (res.status === 404) {
      throw new GithubApiError(
        404,
        cfg.token
          ? `Repositório ou branch "${cfg.baseBranch}" não encontrado em ${cfg.fullName}.`
          : `Repositório ${cfg.fullName} privado ou branch não encontrada. Configure GITHUB_TOKEN.`,
      );
    }
    if (res.status === 422) {
      throw new GithubApiError(
        422,
        `O GitHub recusou a operação (${remoteMsg || 'verifique se a branch já existe'}).`,
      );
    }
    throw new GithubApiError(
      res.status,
      `Erro na API do GitHub (HTTP ${res.status})${remoteMsg ? `: ${remoteMsg}` : '.'}`,
    );
  }

  return (await res.json()) as T;
}

async function fetchBaseBranchHead(cfg: GithubSyncRuntimeConfig): Promise<{
  commitSha: string;
  treeSha: string;
  summary: RemoteCommitSummary;
}> {
  const branchData = await githubApiFetch<{
    commit: {
      sha: string;
      html_url: string;
      commit: {
        message: string;
        author: { name: string; date: string };
      };
    };
  }>(cfg, `/branches/${encodeURIComponent(cfg.baseBranch)}`);

  const commitSha = branchData.commit.sha;
  const gitCommit = await githubApiFetch<{ tree: { sha: string } }>(
    cfg,
    `/git/commits/${encodeURIComponent(commitSha)}`,
  );

  return {
    commitSha,
    treeSha: gitCommit.tree.sha,
    summary: {
      sha: commitSha,
      shortSha: commitSha.slice(0, 7),
      message: sanitizeLine(branchData.commit.commit.message.split('\n')[0] || '', 160),
      authorName: sanitizeLine(branchData.commit.commit.author?.name || 'GitHub', 80),
      dateIso: branchData.commit.commit.author?.date || '',
      htmlUrl: branchData.commit.html_url,
    },
  };
}

export async function fetchOpenSyncPullRequests(
  cfg: GithubSyncRuntimeConfig,
): Promise<OpenPullRequestSummary[]> {
  const pulls = await githubApiFetch<
    Array<{
      number: number;
      title: string;
      html_url: string;
      created_at: string;
      head: { ref: string };
      user: { login: string } | null;
    }>
  >(cfg, `/pulls?state=open&base=${encodeURIComponent(cfg.baseBranch)}&per_page=10`);

  return pulls.map((pr) => ({
    number: pr.number,
    title: sanitizeLine(pr.title, 160),
    branchName: sanitizeLine(pr.head?.ref || '', 80),
    htmlUrl: pr.html_url,
    createdAtIso: pr.created_at,
    authorLogin: sanitizeLine(pr.user?.login || 'github', 60),
  }));
}

export async function readLocalVersionAnchor(
  rootDir: string = PROJECT_ROOT,
): Promise<LocalVersionAnchor | null> {
  try {
    const resolvedRoot = path.resolve(rootDir);
    const versionPath = path.resolve(resolvedRoot, 'VERSION.json');
    if (!versionPath.startsWith(resolvedRoot + path.sep)) {
      return null;
    }
    const raw = await fs.promises.readFile(versionPath, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const commitHash =
      typeof parsed.commitHash === 'string' ? sanitizeLine(parsed.commitHash, 64) : '';
    if (!/^[a-f0-9]{7,40}$/i.test(commitHash)) {
      return null;
    }
    const shortHash =
      typeof parsed.shortHash === 'string' && parsed.shortHash.trim()
        ? sanitizeLine(parsed.shortHash, 12)
        : commitHash.slice(0, 7);
    return {
      repository:
        typeof parsed.repository === 'string'
          ? sanitizeLine(parsed.repository, 120)
          : DEFAULT_GITHUB_REPO,
      branch:
        typeof parsed.branch === 'string'
          ? sanitizeLine(parsed.branch, 80)
          : DEFAULT_GITHUB_BASE_BRANCH,
      commitHash,
      shortHash,
      commitDateIso:
        typeof parsed.commitDateIso === 'string' ? sanitizeLine(parsed.commitDateIso, 40) : '',
      commitMessage:
        typeof parsed.commitMessage === 'string' ? sanitizeLine(parsed.commitMessage, 180) : '',
      syncedAtIso:
        typeof parsed.syncedAtIso === 'string' ? sanitizeLine(parsed.syncedAtIso, 40) : '',
      syncSource:
        typeof parsed.syncSource === 'string' ? sanitizeLine(parsed.syncSource, 40) : 'manual',
    };
  } catch {
    return null;
  }
}

export async function getGithubSyncStatusSummary(
  rootDir: string = PROJECT_ROOT,
): Promise<{
  environment: 'development' | 'production';
  availableInThisEnv: boolean;
  repoFullName: string;
  baseBranch: string;
  tokenConfigured: boolean;
  connectionOk: boolean;
  connectionError: string | null;
  baseCommit: RemoteCommitSummary | null;
  localAnchor: LocalVersionAnchor | null;
  openPullRequests: OpenPullRequestSummary[];
  ignoredRules: string[];
}> {
  const cfg = getGithubSyncConfig();
  const localAnchor = await readLocalVersionAnchor(rootDir);
  const ignoredRules = [
    '.env e .env.* (exceto .env.example)',
    'node_modules/, dist/, build/, coverage/',
    '.git/, .aistudio/, *.log, .DS_Store',
    'Arquivos acima de 4 MiB',
  ];

  if (cfg.configError) {
    return {
      environment: cfg.environment,
      availableInThisEnv: cfg.availableInThisEnv,
      repoFullName: cfg.fullName,
      baseBranch: cfg.baseBranch,
      tokenConfigured: cfg.tokenConfigured,
      connectionOk: false,
      connectionError: cfg.configError,
      baseCommit: null,
      localAnchor,
      openPullRequests: [],
      ignoredRules,
    };
  }

  try {
    const [head, openPrs] = await Promise.all([
      fetchBaseBranchHead(cfg),
      fetchOpenSyncPullRequests(cfg),
    ]);
    return {
      environment: cfg.environment,
      availableInThisEnv: cfg.availableInThisEnv,
      repoFullName: cfg.fullName,
      baseBranch: cfg.baseBranch,
      tokenConfigured: cfg.tokenConfigured,
      connectionOk: true,
      connectionError: null,
      baseCommit: head.summary,
      localAnchor,
      openPullRequests: openPrs,
      ignoredRules,
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Não foi possível consultar o repositório no GitHub.';
    return {
      environment: cfg.environment,
      availableInThisEnv: cfg.availableInThisEnv,
      repoFullName: cfg.fullName,
      baseBranch: cfg.baseBranch,
      tokenConfigured: cfg.tokenConfigured,
      connectionOk: false,
      connectionError: msg,
      baseCommit: null,
      localAnchor,
      openPullRequests: [],
      ignoredRules,
    };
  }
}

export async function computeGithubWorkspaceDiff(
  rootDir: string = PROJECT_ROOT,
): Promise<GithubDiffResult> {
  const cfg = getGithubSyncConfig();
  const [head, openSyncPrs, localScan] = await Promise.all([
    fetchBaseBranchHead(cfg),
    fetchOpenSyncPullRequests(cfg),
    scanWorkspaceFiles(rootDir),
  ]);

  const remoteTreeData = await githubApiFetch<{
    tree: RemoteTreeBlob[];
    truncated?: boolean;
  }>(cfg, `/git/trees/${encodeURIComponent(head.treeSha)}?recursive=1`);

  if (remoteTreeData.truncated) {
    throw new GithubApiError(
      400,
      'A árvore do repositório no GitHub excedeu o limite de listagem recursiva.',
    );
  }

  const diff = diffWorkspaceAgainstRemoteTree(localScan.files, remoteTreeData.tree);
  const changedItems = [...diff.added, ...diff.modified, ...diff.deleted];
  let changelogContent = '';
  if (localScan.files.has('CHANGELOG.md')) {
    try {
      const changelogPath = path.resolve(rootDir, 'CHANGELOG.md');
      if (changelogPath.startsWith(path.resolve(rootDir) + path.sep)) {
        changelogContent = await fs.promises.readFile(changelogPath, 'utf-8');
      }
    } catch {
      changelogContent = '';
    }
  }
  const suggestion = buildGithubPrSuggestion({
    items: changedItems,
    changelogContent,
  });

  return {
    repoFullName: cfg.fullName,
    baseBranch: cfg.baseBranch,
    baseCommit: head.summary,
    added: diff.added,
    modified: diff.modified,
    deleted: diff.deleted,
    unchangedCount: diff.unchangedCount,
    skippedOversized: localScan.skippedOversized,
    ignoredRules: [
      '.env e .env.* (exceto .env.example)',
      'node_modules/, dist/, build/, coverage/',
      '.git/, .aistudio/, *.log, .DS_Store',
    ],
    openSyncPrs,
    suggestion,
  };
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  async function next(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await worker(items[idx]);
    }
  }
  const runners = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

export async function createGithubSyncPullRequest(
  input: CreateSyncPrInput,
  rootDir: string = PROJECT_ROOT,
): Promise<CreateSyncPrResult> {
  const cfg = getGithubSyncConfig();
  if (!cfg.availableInThisEnv) {
    throw new GithubApiError(
      403,
      'A criação de Pull Requests está bloqueada no ambiente publicado (produção). Use o Preview de Desenvolvimento.',
    );
  }
  if (!cfg.tokenConfigured) {
    throw new GithubApiError(
      400,
      'GITHUB_TOKEN não está configurado nas variáveis do servidor (Secrets).',
    );
  }

  const commitMessage = sanitizeLine(input.commitMessage, 160);
  const prTitle = sanitizeLine(input.prTitle || commitMessage, 160);
  const prDescription = sanitizeMultiline(input.prDescription, 4000);
  const branchName = sanitizeLine(input.branchName, 80);

  if (commitMessage.length < 5) {
    throw new GithubApiError(
      400,
      'Informe uma mensagem de commit descritiva (mínimo 5 caracteres).',
    );
  }
  if (prTitle.length < 5) {
    throw new GithubApiError(400, 'Informe um título para o Pull Request.');
  }
  if (!isValidBranchName(branchName) || branchName === cfg.baseBranch) {
    throw new GithubApiError(
      400,
      `Nome de branch inválido ou igual à branch base (${cfg.baseBranch}). Use letras, números, "-", "_" ou "/".`,
    );
  }

  const uniqueSelected = Array.from(new Set(input.selectedPaths))
    .map((p) => p.trim())
    .filter((p) => isSafeSyncRelativePath(p) && !isIgnoredSyncPath(p));

  if (uniqueSelected.length === 0) {
    throw new GithubApiError(400, 'Selecione ao menos um arquivo válido para enviar.');
  }
  if (uniqueSelected.length > MAX_FILES_PER_PR) {
    throw new GithubApiError(
      400,
      `Limite de ${MAX_FILES_PER_PR} arquivos por Pull Request. Divida em entregas menores.`,
    );
  }

  const head = await fetchBaseBranchHead(cfg);
  const [remoteTreeData, localScan] = await Promise.all([
    githubApiFetch<{ tree: RemoteTreeBlob[]; truncated?: boolean }>(
      cfg,
      `/git/trees/${encodeURIComponent(head.treeSha)}?recursive=1`,
      { requireToken: true },
    ),
    scanWorkspaceFiles(rootDir),
  ]);

  const diff = diffWorkspaceAgainstRemoteTree(localScan.files, remoteTreeData.tree);
  const diffMap = new Map<string, DiffFileItem>();
  for (const item of [...diff.added, ...diff.modified, ...diff.deleted]) {
    diffMap.set(item.path, item);
  }

  const selectedItems: DiffFileItem[] = [];
  for (const relPath of uniqueSelected) {
    const entry = diffMap.get(relPath);
    if (entry) selectedItems.push(entry);
  }

  if (selectedItems.length === 0) {
    throw new GithubApiError(
      400,
      'Os arquivos selecionados já estão idênticos à branch remota.',
    );
  }

  const resolvedRoot = path.resolve(rootDir);
  const uploadItems = selectedItems.filter((item) => item.status !== 'deleted');
  const deleteItems = selectedItems.filter((item) => item.status === 'deleted');

  const uploadedEntries = await runWithConcurrency(uploadItems, 5, async (item) => {
    const absPath = path.resolve(resolvedRoot, item.path);
    if (!absPath.startsWith(resolvedRoot + path.sep)) {
      throw new GithubApiError(400, `Caminho inválido: ${item.path}`);
    }
    const buffer = await fs.promises.readFile(absPath);
    const blob = await githubApiFetch<{ sha: string }>(cfg, '/git/blobs', {
      method: 'POST',
      requireToken: true,
      body: {
        content: buffer.toString('base64'),
        encoding: 'base64',
      },
    });
    return {
      path: item.path,
      mode: '100644' as const,
      type: 'blob' as const,
      sha: blob.sha,
    };
  });

  const deletedEntries = deleteItems.map((item) => ({
    path: item.path,
    mode: '100644' as const,
    type: 'blob' as const,
    sha: null,
  }));

  const newTree = await githubApiFetch<{ sha: string }>(cfg, '/git/trees', {
    method: 'POST',
    requireToken: true,
    body: {
      base_tree: head.treeSha,
      tree: [...uploadedEntries, ...deletedEntries],
    },
  });

  const newCommit = await githubApiFetch<{ sha: string }>(cfg, '/git/commits', {
    method: 'POST',
    requireToken: true,
    body: {
      message: commitMessage,
      tree: newTree.sha,
      parents: [head.commitSha],
    },
  });

  await githubApiFetch<{ ref: string }>(cfg, '/git/refs', {
    method: 'POST',
    requireToken: true,
    body: {
      ref: `refs/heads/${branchName}`,
      sha: newCommit.sha,
    },
  });

  const addedList = selectedItems.filter((i) => i.status === 'added').map((i) => `- \`+ ${i.path}\``);
  const modifiedList = selectedItems
    .filter((i) => i.status === 'modified')
    .map((i) => `- \`~ ${i.path}\``);
  const deletedList = selectedItems
    .filter((i) => i.status === 'deleted')
    .map((i) => `- \`- ${i.path}\``);

  const prBodyParts = [
    prDescription || 'Sincronização enviada pelo Painel Administrativo (AI Studio Dev Preview).',
    '',
    '### Resumo das alterações',
    `- **Admin responsável:** ${input.adminEmail}`,
    `- **Commit base:** \`${head.summary.shortSha}\` (${cfg.baseBranch})`,
    `- **Arquivos:** ${addedList.length} adicionado(s), ${modifiedList.length} modificado(s), ${deletedList.length} removido(s)`,
  ];

  if (addedList.length) {
    prBodyParts.push('', '#### Adicionados', ...addedList.slice(0, 60));
  }
  if (modifiedList.length) {
    prBodyParts.push('', '#### Modificados', ...modifiedList.slice(0, 60));
  }
  if (deletedList.length) {
    prBodyParts.push('', '#### Removidos', ...deletedList.slice(0, 60));
  }
  prBodyParts.push(
    '',
    '---',
    '_Revise o diff no GitHub antes de fazer o merge na branch principal._',
  );

  const createdPr = await githubApiFetch<{ number: number; html_url: string }>(
    cfg,
    '/pulls',
    {
      method: 'POST',
      requireToken: true,
      body: {
        title: prTitle,
        head: branchName,
        base: cfg.baseBranch,
        body: prBodyParts.join('\n'),
      },
    },
  );

  return {
    prNumber: createdPr.number,
    prUrl: createdPr.html_url,
    branchName,
    commitSha: newCommit.sha,
    shortCommitSha: newCommit.sha.slice(0, 7),
    filesCommitted: selectedItems.length,
    addedCount: addedList.length,
    modifiedCount: modifiedList.length,
    deletedCount: deletedList.length,
  };
}
