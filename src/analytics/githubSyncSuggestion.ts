export interface DiffSuggestionInputItem {
  path: string;
  status: 'added' | 'modified' | 'deleted';
}

export interface GithubPrSuggestion {
  commitMessage: string;
  prTitle: string;
  branchName: string;
  prDescription: string;
  detectedScopes: string[];
  impactedAreas: string[];
  fromChangelog: boolean;
}

interface ScopeRule {
  scope: string;
  areaLabel: string;
  isMeta?: boolean;
  match: (filePath: string) => boolean;
}

const SCOPE_RULES: ScopeRule[] = [
  {
    scope: 'referrals',
    areaLabel: 'Programa de Indicação',
    match: (p) =>
      p.startsWith('src/components/referrals/') ||
      p.startsWith('src/referrals/') ||
      p.includes('referralsRepo') ||
      p.includes('ReferralsTab') ||
      p.includes('PartnerPortalEmbed') ||
      p.includes('clientReferralWidget'),
  },
  {
    scope: 'admin',
    areaLabel: 'Painel Administrativo',
    match: (p) =>
      p.startsWith('src/components/admin/') ||
      p === 'src/components/AdminDashboard.tsx' ||
      p === 'src/components/AdminPortal.tsx',
  },
  {
    scope: 'projects',
    areaLabel: 'Projetos e Homologação',
    match: (p) =>
      p.startsWith('src/components/projects/') ||
      p.startsWith('src/projects/') ||
      p.includes('AdminProjectBuilder') ||
      p.includes('ProjectRequestModal'),
  },
  {
    scope: 'server',
    areaLabel: 'Backend Express',
    match: (p) => p === 'server.ts' || p.startsWith('server/'),
  },
  {
    scope: 'firebase',
    areaLabel: 'Firebase e Regras',
    match: (p) =>
      p.startsWith('src/firebase/') ||
      p === 'firestore.rules' ||
      p === 'firebase-blueprint.json',
  },
  {
    scope: 'analytics',
    areaLabel: 'Telemetria e Métricas',
    match: (p) => p.startsWith('src/analytics/'),
  },
  {
    scope: 'vitrine',
    areaLabel: 'Vitrine e Sites de Clientes',
    match: (p) =>
      p === 'index.html' ||
      p.startsWith('public/') ||
      p.startsWith('clientes/'),
  },
  {
    scope: 'test',
    areaLabel: 'Testes Automatizados',
    isMeta: true,
    match: (p) => p.startsWith('tests/'),
  },
  {
    scope: 'docs',
    areaLabel: 'Documentação',
    isMeta: true,
    match: (p) =>
      p === 'CHANGELOG.md' ||
      p === 'README.md' ||
      p.startsWith('docs/'),
  },
  {
    scope: 'chore',
    areaLabel: 'Configuração do Projeto',
    isMeta: true,
    match: (p) =>
      p === '.env.example' ||
      p === 'VERSION.json' ||
      p === 'package.json' ||
      p === 'tsconfig.json' ||
      p === 'vite.config.ts' ||
      p === 'eslint.config.mjs' ||
      p === 'metadata.json',
  },
];

function classifyPath(filePath: string): { scope: string; areaLabel: string; isMeta: boolean } {
  for (const rule of SCOPE_RULES) {
    if (rule.match(filePath)) {
      return { scope: rule.scope, areaLabel: rule.areaLabel, isMeta: Boolean(rule.isMeta) };
    }
  }
  return { scope: 'app', areaLabel: 'Aplicação', isMeta: false };
}

export function extractChangelogPendingSuggestion(changelogText: string): {
  suggestedCommit: string | null;
  bullets: string[];
} {
  if (!changelogText || typeof changelogText !== 'string') {
    return { suggestedCommit: null, bullets: [] };
  }
  const normalized = changelogText.replace(/\r/g, '');
  const marker = '## [Em andamento';
  const startIdx = normalized.indexOf(marker);
  if (startIdx === -1) return { suggestedCommit: null, bullets: [] };

  const afterStart = normalized.slice(startIdx);
  const sepIdx = afterStart.indexOf('\n---');
  const nextSectionIdx = afterStart.indexOf('\n## [', marker.length);
  let endIdx = afterStart.length;
  if (sepIdx !== -1) endIdx = Math.min(endIdx, sepIdx);
  if (nextSectionIdx !== -1) endIdx = Math.min(endIdx, nextSectionIdx);

  const rawBlock = afterStart.slice(0, endIdx);
  const block = rawBlock.replace(/<!--[\s\S]*?-->/g, '');

  let suggestedCommit: string | null = null;
  const commitMatch = block.match(/\*\*Mensagem sugerida para commit:\*\*\s*\n+`([^`\n]+)`/i);
  if (commitMatch?.[1]) {
    const candidate = commitMatch[1].trim().slice(0, 160);
    if (candidate.length >= 5) {
      suggestedCommit = candidate;
    }
  }

  const bullets = block
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .slice(0, 8);

  return { suggestedCommit, bullets };
}

export function formatSyncBranchTimestamp(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
}

export function buildGithubPrSuggestion(params: {
  items: DiffSuggestionInputItem[];
  changelogContent?: string;
  now?: Date;
}): GithubPrSuggestion {
  const { items, changelogContent, now = new Date() } = params;
  const stamp = formatSyncBranchTimestamp(now);

  if (!items || items.length === 0) {
    return {
      commitMessage: '',
      prTitle: '',
      branchName: `aistudio-sync/${stamp}`,
      prDescription: '',
      detectedScopes: [],
      impactedAreas: [],
      fromChangelog: false,
    };
  }

  const scopeCounts = new Map<string, { count: number; areaLabel: string; isMeta: boolean }>();
  let addedCount = 0;
  let modifiedCount = 0;
  let deletedCount = 0;
  let hasChangelog = false;
  let hasFirebaseRules = false;
  let hasCodeOrTests = false;

  for (const item of items) {
    if (item.status === 'added') addedCount += 1;
    else if (item.status === 'modified') modifiedCount += 1;
    else deletedCount += 1;

    if (item.path === 'CHANGELOG.md') hasChangelog = true;
    if (item.path === 'firestore.rules' || item.path === 'firebase-blueprint.json') {
      hasFirebaseRules = true;
    }
    if (
      item.path.startsWith('src/') ||
      item.path.startsWith('server/') ||
      item.path.startsWith('tests/') ||
      item.path === 'server.ts'
    ) {
      hasCodeOrTests = true;
    }

    const info = classifyPath(item.path);
    const prev = scopeCounts.get(info.scope);
    if (prev) {
      prev.count += 1;
    } else {
      scopeCounts.set(info.scope, { count: 1, areaLabel: info.areaLabel, isMeta: info.isMeta });
    }
  }

  const sortedAll = Array.from(scopeCounts.entries()).sort((a, b) => b[1].count - a[1].count);
  const nonMeta = sortedAll.filter(([, meta]) => !meta.isMeta);
  const primaryList = nonMeta.length > 0 ? nonMeta : sortedAll;

  const detectedScopes = primaryList.slice(0, 2).map(([scope]) => scope);
  const impactedAreas = sortedAll.map(([, meta]) => meta.areaLabel);

  const primarySlug = (detectedScopes[0] || 'update').replace(/[^a-zA-Z0-9_-]/g, '-');
  const branchName = `aistudio-sync/${primarySlug}-${stamp}`.slice(0, 80);

  const changelogParsed =
    hasChangelog && changelogContent
      ? extractChangelogPendingSuggestion(changelogContent)
      : { suggestedCommit: null, bullets: [] };

  let commitType = 'feat';
  if (nonMeta.length === 0) {
    if (scopeCounts.has('docs') && !scopeCounts.has('chore') && !scopeCounts.has('test')) {
      commitType = 'docs';
    } else if (scopeCounts.has('test') && !scopeCounts.has('chore')) {
      commitType = 'test';
    } else {
      commitType = 'chore';
    }
  } else if (addedCount === 0 && modifiedCount <= 2 && deletedCount === 0) {
    commitType = 'fix';
  }

  const topAreas = primaryList.slice(0, 2).map(([, meta]) => meta.areaLabel);
  const areaText =
    topAreas.length === 2 ? `${topAreas[0]} e ${topAreas[1]}` : topAreas[0] || 'aplicação';
  const scopeTag = detectedScopes.length > 0 ? `(${detectedScopes.join(',')})` : '';
  const verb =
    addedCount > 0 && modifiedCount === 0 && deletedCount === 0
      ? 'adiciona melhorias em'
      : deletedCount > 0 && addedCount === 0 && modifiedCount === 0
        ? 'remove arquivos obsoletos em'
        : 'atualiza';

  const fallbackCommit = `${commitType}${scopeTag}: ${verb} ${areaText} (${items.length} ${
    items.length === 1 ? 'arquivo' : 'arquivos'
  })`.slice(0, 160);

  const commitMessage = changelogParsed.suggestedCommit || fallbackCommit;
  const prTitle = commitMessage;

  const descLines: string[] = [
    '### Contexto da sincronização (AI Studio → GitHub)',
    `- **Áreas impactadas:** ${impactedAreas.join(', ')}`,
    `- **Alterações detectadas:** ${addedCount} adicionado(s), ${modifiedCount} editado(s), ${deletedCount} removido(s)`,
  ];

  if (changelogParsed.bullets.length > 0) {
    descLines.push('', '### Destaques registrados no CHANGELOG', ...changelogParsed.bullets);
  } else {
    const sampleFiles = items.slice(0, 10).map((i) => {
      const tag = i.status === 'added' ? '+' : i.status === 'modified' ? '~' : '-';
      return `- \`${tag} ${i.path}\``;
    });
    descLines.push('', '### Principais arquivos', ...sampleFiles);
    if (items.length > 10) {
      descLines.push(`- _...e mais ${items.length - 10} arquivo(s) anexado(s) abaixo._`);
    }
  }

  descLines.push('', '### Checklist de revisão');
  descLines.push('- [x] Arquivos sensíveis (`.env*`) e artefatos de build filtrados automaticamente');
  if (hasCodeOrTests) {
    descLines.push('- [ ] Conferir `npm test`, `npm run lint` e `npm run build`');
  }
  if (hasFirebaseRules) {
    descLines.push(
      '- [ ] Validar `npx eslint firestore.rules` e publicar regras no Firebase Console após merge',
    );
  }

  return {
    commitMessage,
    prTitle,
    branchName,
    prDescription: descLines.join('\n').slice(0, 4000),
    detectedScopes,
    impactedAreas,
    fromChangelog: Boolean(changelogParsed.suggestedCommit),
  };
}
