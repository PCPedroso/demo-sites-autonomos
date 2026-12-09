import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeGitBlobSha,
  createGithubSyncPullRequest,
  diffWorkspaceAgainstRemoteTree,
  getGithubSyncConfig,
  GithubApiError,
  isIgnoredSyncPath,
  isSafeSyncRelativePath,
  isValidBranchName,
  readLocalVersionAnchor,
  scanWorkspaceFiles,
} from '../server/services/githubSync.ts';
import {
  buildGithubPrSuggestion,
  extractChangelogPendingSuggestion,
} from '../src/analytics/githubSyncSuggestion';
import { GithubSyncTab } from '../src/components/admin/GithubSyncTab';

describe('GitHub & Sync — Segurança, Diff SHA-1 e Fluxo de PR', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('calcula hash SHA-1 idêntico ao padrão Git blob (git hash-object)', () => {
    const sha = computeGitBlobSha(Buffer.from('hello world\n', 'utf8'));
    expect(sha).toBe('3b18e512dba79e4c8300dd08aeb37f8e728b8dad');
  });

  it('bloqueia segredos, diretórios internos e path traversal na varredura', () => {
    expect(isIgnoredSyncPath('.env')).toBe(true);
    expect(isIgnoredSyncPath('.env.local')).toBe(true);
    expect(isIgnoredSyncPath('.env.production')).toBe(true);
    expect(isIgnoredSyncPath('.env.example')).toBe(false);
    expect(isIgnoredSyncPath('node_modules/react/index.js')).toBe(true);
    expect(isIgnoredSyncPath('.aistudio/artifacts/plan.md')).toBe(true);
    expect(isIgnoredSyncPath('.git/config')).toBe(true);
    expect(isIgnoredSyncPath('dist/assets/index.js')).toBe(true);
    expect(isIgnoredSyncPath('DRAFT_firestore.rules')).toBe(true);
    expect(isIgnoredSyncPath('debug.log')).toBe(true);
    expect(isIgnoredSyncPath('src/components/AdminDashboard.tsx')).toBe(false);

    expect(isSafeSyncRelativePath('../etc/passwd')).toBe(false);
    expect(isSafeSyncRelativePath('/etc/passwd')).toBe(false);
    expect(isSafeSyncRelativePath('src\\App.tsx')).toBe(false);
    expect(isSafeSyncRelativePath('src/App.tsx')).toBe(true);
  });

  it('valida nomes de branch e configurações de ambiente com trava em produção', () => {
    expect(isValidBranchName('aistudio-sync/2026-12-05-0800')).toBe(true);
    expect(isValidBranchName('feat/admin-github-sync')).toBe(true);
    expect(isValidBranchName('bad..branch')).toBe(false);
    expect(isValidBranchName('/leading-slash')).toBe(false);
    expect(isValidBranchName('a')).toBe(false);

    process.env.NODE_ENV = 'production';
    delete process.env.GITHUB_SYNC_ALLOW_IN_PROD;
    const prodCfg = getGithubSyncConfig();
    expect(prodCfg.environment).toBe('production');
    expect(prodCfg.availableInThisEnv).toBe(false);

    process.env.NODE_ENV = 'development';
    const devCfg = getGithubSyncConfig();
    expect(devCfg.environment).toBe('development');
    expect(devCfg.availableInThisEnv).toBe(true);
  });

  it('varre workspace temporário ignorando .env e calcula diff completo (added, modified, deleted, unchanged)', async () => {
    const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gh-sync-test-'));
    try {
      await fs.promises.mkdir(path.join(tmpDir, 'src'), { recursive: true });
      await fs.promises.mkdir(path.join(tmpDir, 'node_modules/pkg'), { recursive: true });
      await fs.promises.writeFile(path.join(tmpDir, '.env'), 'SECRET=123\n');
      await fs.promises.writeFile(path.join(tmpDir, '.env.example'), 'GITHUB_TOKEN=""\n');
      await fs.promises.writeFile(path.join(tmpDir, 'node_modules/pkg/a.js'), 'noop');
      await fs.promises.writeFile(path.join(tmpDir, 'src/same.ts'), 'export const a = 1;\n');
      await fs.promises.writeFile(path.join(tmpDir, 'src/edited.ts'), 'export const b = 2;\n');
      await fs.promises.writeFile(path.join(tmpDir, 'src/added.ts'), 'export const c = 3;\n');

      const { files } = await scanWorkspaceFiles(tmpDir);
      expect(files.has('.env')).toBe(false);
      expect(files.has('node_modules/pkg/a.js')).toBe(false);
      expect(files.has('.env.example')).toBe(true);

      const sameSha = computeGitBlobSha(Buffer.from('export const a = 1;\n', 'utf8'));
      const envExSha = computeGitBlobSha(Buffer.from('GITHUB_TOKEN=""\n', 'utf8'));
      const diff = diffWorkspaceAgainstRemoteTree(files, [
        { path: 'src/same.ts', mode: '100644', type: 'blob', sha: sameSha, size: 20 },
        { path: '.env.example', mode: '100644', type: 'blob', sha: envExSha, size: 16 },
        { path: 'src/edited.ts', mode: '100644', type: 'blob', sha: '0000000000000000000000000000000000000000', size: 10 },
        { path: 'src/old-deleted.ts', mode: '100644', type: 'blob', sha: '1111111111111111111111111111111111111111', size: 12 },
      ]);

      expect(diff.unchangedCount).toBe(2);
      expect(diff.added.map((f) => f.path)).toEqual(['src/added.ts']);
      expect(diff.modified.map((f) => f.path)).toEqual(['src/edited.ts']);
      expect(diff.deleted.map((f) => f.path)).toEqual(['src/old-deleted.ts']);
    } finally {
      await fs.promises.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('recusa criação de PR em produção ou direto na branch main', async () => {
    process.env.NODE_ENV = 'production';
    process.env.GITHUB_TOKEN = 'ghp_test_token_123';
    await expect(
      createGithubSyncPullRequest({
        adminEmail: 'pclpedroso@gmail.com',
        commitMessage: 'feat(admin): teste',
        prTitle: 'feat(admin): teste',
        prDescription: '',
        branchName: 'aistudio-sync/test',
        selectedPaths: ['README.md'],
      }),
    ).rejects.toBeInstanceOf(GithubApiError);

    process.env.NODE_ENV = 'development';
    await expect(
      createGithubSyncPullRequest({
        adminEmail: 'pclpedroso@gmail.com',
        commitMessage: 'feat(admin): teste',
        prTitle: 'feat(admin): teste',
        prDescription: '',
        branchName: 'main',
        selectedPaths: ['README.md'],
      }),
    ).rejects.toThrow(/branch base/i);
  });

  it('renderiza a aba GithubSyncTab com o guia claro de Push via PR e Pull via chat', () => {
    const html = renderToStaticMarkup(React.createElement(GithubSyncTab));
    expect(html).toContain('Sincronização com GitHub (Push via Pull Request)');
    expect(html).toContain('Guia de Fluxo Git — Como proceder sem dúvidas (para toda a equipe)');
    expect(html).toContain('Este painel NÃO faz');
    expect(html).toContain('Atualize nossa aplicação por meio do repositório');
    expect(html).toContain('Comparar workspace com a main');
  });

  it('gera sugestão automática de commit, título, branch e descrição a partir das alterações e do CHANGELOG', () => {
    const fixedNow = new Date(2026, 11, 5, 13, 34);
    const suggestion = buildGithubPrSuggestion({
      items: [
        { path: 'src/components/admin/GithubSyncTab.tsx', status: 'added' },
        { path: 'server/routes/githubSync.ts', status: 'added' },
        { path: 'firestore.rules', status: 'modified' },
      ],
      now: fixedNow,
    });

    expect(suggestion.commitMessage).toMatch(/^feat\(admin,server\): /);
    expect(suggestion.prTitle).toBe(suggestion.commitMessage);
    expect(suggestion.branchName).toBe('aistudio-sync/admin-2026-12-05-1334');
    expect(isValidBranchName(suggestion.branchName)).toBe(true);
    expect(suggestion.prDescription).toContain('Painel Administrativo');
    expect(suggestion.prDescription).toContain('npx eslint firestore.rules');
    expect(suggestion.fromChangelog).toBe(false);

    const changelogSample = [
      '## [Em andamento — Próximo commit]',
      '',
      '**Mensagem sugerida para commit:**',
      '`feat(admin,server): adiciona aba GitHub & Sync com preenchimento automático`',
      '',
      '- **Adicionado** comparador com preenchimento automático de PR.',
      '---',
    ].join('\n');

    const extracted = extractChangelogPendingSuggestion(changelogSample);
    expect(extracted.suggestedCommit).toBe(
      'feat(admin,server): adiciona aba GitHub & Sync com preenchimento automático',
    );
    expect(extracted.bullets).toHaveLength(1);

    const fromChangelog = buildGithubPrSuggestion({
      items: [
        { path: 'src/components/admin/GithubSyncTab.tsx', status: 'modified' },
        { path: 'CHANGELOG.md', status: 'modified' },
      ],
      changelogContent: changelogSample,
      now: fixedNow,
    });
    expect(fromChangelog.fromChangelog).toBe(true);
    expect(fromChangelog.commitMessage).toBe(
      'feat(admin,server): adiciona aba GitHub & Sync com preenchimento automático',
    );
    expect(fromChangelog.prDescription).toContain('Destaques registrados no CHANGELOG');
  });

  it('lê a âncora VERSION.json do workspace e mantém CHANGELOG sincronizado', async () => {
    const anchor = await readLocalVersionAnchor(process.cwd());
    expect(anchor).not.toBeNull();
    expect(anchor?.repository).toBe('PCPedroso/demo-sites-autonomos');
    expect(anchor?.branch).toBe('main');
    expect(anchor?.commitHash).toMatch(/^[a-f0-9]{40}$/);
    expect(anchor?.shortHash).toBe(anchor?.commitHash.slice(0, 7));

    const changelog = await fs.promises.readFile(path.join(process.cwd(), 'CHANGELOG.md'), 'utf-8');
    expect(changelog).toContain(anchor!.shortHash);
    const pending = extractChangelogPendingSuggestion(changelog);
    expect(pending.suggestedCommit).toBeNull();
  });
});
