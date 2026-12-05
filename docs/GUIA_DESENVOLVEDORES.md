# Guia de Desenvolvedores e Arquitetura Modular

Este guia define as fronteiras de responsabilidade entre os módulos da aplicação para permitir que **múltiplos desenvolvedores ou agentes trabalhem em paralelo** com o mínimo de conflitos de merge e sem duplicação de regras de autenticação, erro ou geração de HTML.

---

## 1. Mapa de Propriedade por Pasta (Trabalho Paralelo)

| Frente / Tarefa | Onde editar | O que evitar |
|---|---|---|
| **Vitrine pública (Welcome Gate, 8 temas, `#quero-meu-site`)** | `index.html`, `public/assets/prof/*` | Não misturar regras React/Admin dentro do `index.html` além das pontes `window.__siteAnalytics` e `window.__sitePrefs`. |
| **Aba Visão Geral & Filtros do Admin** | `src/components/admin/OverviewTab.tsx`, `src/analytics/metrics.ts` | Não duplicar formatação de erro Firestore nem helpers de UI já existentes em `adminUtils.tsx`. |
| **Aba Atendimentos (Triagem & Chat)** | `src/components/admin/MessagesTab.tsx` | Não acessar SDK Firestore direto na UI; usar sempre funções de `src/firebase/messagesRepo.ts`. |
| **Aba Alertas & Atendimento Público** | `src/components/admin/AlertsTab.tsx`, `src/analytics/alertConfig.ts` | Não validar tokens/canais no cliente; status real vem de `GET /api/alerts/admin-status`. |
| **Aba Admins Autorizados** | `src/components/admin/AdminsTab.tsx` | Não alterar `BOOTSTRAPPED_ADMIN_EMAILS` sem revisar `firestore.rules` e `server/firebaseConfig.ts`. |
| **Aba GitHub & Sync (PR via Dev Preview)** | `src/components/admin/GithubSyncTab.tsx`, `server/routes/githubSync.ts`, `server/services/githubSync.ts` | Nunca expor `GITHUB_TOKEN` no cliente nem liberar criação de PR em produção (`NODE_ENV === 'production'`). |
| **Fluxo de Projetos (Admin & Cliente)** | `src/components/AdminProjectBuilder.tsx`, `src/components/ProjectRequestModal.tsx`, `src/components/projects/*` | Colocar novos campos/etapas em comum dentro de `src/components/projects/` em vez de copiar JSX nos dois arquivos. |
| **Motor de Prévia / Prompt / Homologação** | `src/projects/*`, `clientes/<slug>/` | Nunca vazar seletores exclusivos da AM (`#welcome-gate`, `#brand-prof-menu`, `#quero-meu-site`, `.js-demo-wa`) para os bundles gerados. |
| **Rotas e Serviços Backend Express** | `server/routes/*`, `server/services/*` | Nunca reescrever verificação de token Google na rota; usar sempre os middlewares de `server/middleware/auth.ts`. |
| **Persistência e Auth Firebase** | `src/firebase/*` | Manter `src/firebase/client.ts` apenas como barrel de re-exportação para compatibilidade. |

---

## 2. Backend Express (`server.ts` + `server/`)

O arquivo `server.ts` apenas configura limites de JSON (`64kb` para `/api/staging/provision` e `16kb` global), registra os roteadores e entrega Vite (dev) ou `dist/` (produção) na porta **3000**.

### Middlewares Únicos de Autenticação (`server/middleware/auth.ts`)
- **`requireSignedInUser`**: valida o `Bearer <idToken>` no Firebase Identity Toolkit (`accounts:lookup`), exige `emailVerified` e injeta `SignedInUser` acessado por `getSignedUser(res)`.
- **`requireAdmin(forbiddenMessage?)`**: reutiliza `verifySignedInUserBearer`, verifica `BOOTSTRAPPED_ADMINS` ou o documento `/admins_autorizados/{email}` com `active == true` e injeta o e-mail via `getAdminEmail(res)`.

### Catálogo de Endpoints

| Método e Rota | Roteador | Proteção | Finalidade |
|---|---|---|---|
| `GET /api/telemetry/context` | `server/routes/telemetry.ts` | Pública | Resolve IP do cliente e geolocalização (`originCity`, `originRegion`, `originCountry`) via `src/analytics/originGeo.ts`. |
| `POST /api/alerts/contact` | `server/routes/alerts.ts` | Pública (rate-limited) | Dispara alerta de novo atendimento em segundo plano sem bloquear a UI. |
| `POST /api/alerts/project-request` | `server/routes/alerts.ts` | `requireSignedInUser` | Dispara alerta ao enviar solicitação ou devolução de revisão no briefing do cliente. |
| `GET /api/alerts/admin-status` | `server/routes/alerts.ts` | `requireAdmin` | Retorna canais configurados e diagnósticos do servidor para a aba Alertas. |
| `POST /api/alerts/test` | `server/routes/alerts.ts` | `requireAdmin` | Envia disparo de teste para o canal selecionado (ou todos os configurados). |
| `POST /api/staging/provision` | `server/routes/staging.ts` | `requireAdmin` | Gera/atualiza a pasta `clientes/<slug>/` (`index.html`, `briefing.json`, `package.json`, `README.md`). |
| `GET /api/staging/:requestId/html` | `server/routes/staging.ts` | `requireSignedInUser` | Entrega o HTML de homologação hidratado para o dono do projeto (`ownerUid`) ou Admin (`noindex`, `no-store`). |
| `GET /api/staging/:requestId/assets/*` | `server/routes/staging.ts` | `requireSignedInUser` | Entrega assets estáticos locais da pasta de homologação com proteção contra *path traversal*. |
| `GET /homologacao/:shareToken` | `server/routes/staging.ts` | Token revogável | Entrega a homologação para terceiros quando `homologacao_links/{shareToken}.active == true`. |
| `GET /homologacao/:shareToken/assets/*` | `server/routes/staging.ts` | Token revogável | Entrega assets da homologação compartilhada com `X-Robots-Tag: noindex, nofollow, noarchive`. |
| `GET /api/github-sync/status` | `server/routes/githubSync.ts` | `requireAdmin` | Retorna ambiente, status do `GITHUB_TOKEN`, último commit remoto e PRs abertos. |
| `GET /api/github-sync/diff` | `server/routes/githubSync.ts` | `requireAdmin` | Compara SHA-1 dos arquivos locais elegíveis contra a árvore da branch base no GitHub. |
| `POST /api/github-sync/create-pr` | `server/routes/githubSync.ts` | `requireAdmin` (Dev only) | Envia arquivos selecionados via GitHub Git Data API em nova branch e abre Pull Request. |

> **Regra obrigatória de ESM no Node (`tsx`):** todos os imports relativos dentro de `server.ts`, `server/**/*.ts`, `src/projects/stagingHydrator.ts` e `src/analytics/*` usados no backend devem manter extensão `.ts` explícita.

---

## 3. Camada Firebase por Domínio (`src/firebase/`)

- **`app.ts`**: instancia `app`, `db`, `auth`, `BOOTSTRAPPED_ADMIN_EMAILS`, `testConnection`, `handleFirestoreError` e `tsToMs`.
- **`auth.ts`**: autenticação Google (`signInWithGoogle`, `formatGoogleSignInError`), verificação de allowlist (`verifyAdminAuthorization`) e `getCurrentIdToken`.
- **`errors.ts`**: `formatFirestoreActionError(err, fallback)` — função única para traduzir `permission-denied`, `resource-exhausted`, `unavailable` e `failed-precondition` em mensagens amigáveis em português.
- **`telemetryRepo.ts`**: gravação de `visitas_pagina`, consultas do painel, `filtros_telemetria/admin_exclusions` e exclusão em lote (`deleteVisitRecordsByIds`).
- **`messagesRepo.ts`**: `mensagens_contato`, threads sem PII em `atendimentos`, configuração pública `config_atendimento/publico` e `admins_autorizados`.
- **`projectsRepo.ts`**: `solicitacoes_projeto`, subcoleções atômicas `briefing/conteudo` & `briefing/visual`, links `homologacao_links` e chamadas de homologação/provisionamento ao backend.
- **`client.ts`**: re-exporta os módulos acima para manter compatibilidade com componentes e testes existentes.

---

## 4. Fluxo de Alterações em Banco, Regras e UI

1. **Alterou schema/campos no Firestore?** Atualize `firebase-blueprint.json`, `firestore.rules` e valide com `npx eslint firestore.rules`.
2. **Alterou filtros ou agregação do Painel Admin?** Adicione/atualize testes em `tests/analytics.test.ts` e tipos em `src/analytics/metrics.ts`.
3. **Alterou etapas Visual ou Escopo de Projetos, ou modal de homologação?** Edite diretamente em `src/components/projects/` para manter paridade automática entre cliente (`ProjectRequestModal.tsx`) e admin (`AdminProjectBuilder.tsx`).
4. **Antes de finalizar qualquer entrega:**
   ```bash
   npm test
   npm run lint
   npm run build
   npx eslint firestore.rules
   ```

---

## 5. Controle de Commits, Branches e Changelog (`CHANGELOG.md`)

Como o ambiente AI Studio não mantém repositório `.git` local, o histórico de commits não fica visível para agentes em sessões futuras. Por isso, o arquivo **`CHANGELOG.md`** na raiz funciona como ponte oficial entre o AI Studio e o GitHub.

### Padrão de Mensagens de Commit (Escopos Alinhados às Pastas)
Use mensagens curtas no formato `tipo(escopo): resumo imperativo`:

- **Tipos:** `feat` (nova funcionalidade), `fix` (correção), `refactor` (reorganização sem mudar comportamento), `docs` (documentação), `test` (testes), `chore` (configuração/dependências).
- **Escopos oficiais:**
  - `vitrine` → `index.html`, `public/assets/*`
  - `admin` → `src/components/AdminDashboard.tsx`, `src/components/admin/*`
  - `projects` → `src/components/projects/*`, `AdminProjectBuilder.tsx`, `ProjectRequestModal.tsx`, `src/projects/*`
  - `server` → `server.ts`, `server/*`
  - `firebase` → `src/firebase/*`, `firestore.rules`, `firebase-blueprint.json`
  - `analytics` → `src/analytics/*`
  - `docs` / `workflow` → `README.md`, `CHANGELOG.md`, `docs/*`

*Exemplo:* `feat(admin): adiciona filtro por campanha UTM na aba Visão Geral`

### Fluxo no AI Studio (Envios pelo Painel para o GitHub)
1. **Trabalhar uma frente lógica por envio** sempre que possível, mantendo o commit limpo para revisão.
2. Enquanto alterações estiverem sendo feitas, elas ficam listadas na seção **`[Em andamento — Próximo commit]`** do `CHANGELOG.md`, junto com uma sugestão pronta de mensagem de commit.
3. Ao enviar para o GitHub, avisar no chat (*"enviei para o GitHub"*); o agente fecha o bloco pendente com a data do push e abre um novo `[Em andamento — Próximo commit]` vazio para o próximo ciclo.

### Fluxo para Desenvolvedores em Git Local (VS Code / Cursor)
- Criar branches curtas a partir da `main` usando o escopo da tarefa: `feat/admin-utm-filter`, `fix/staging-headers`, `refactor/projects-preview`.
- Manter cada commit focado em uma única pasta de responsabilidade (Seção 1) para evitar conflitos entre desenvolvedores.
- Se uma entrega alterar comportamento relevante, rotas ou schema do banco, incluir a atualização do `CHANGELOG.md` no próprio PR/commit antes de mesclar na `main`.

