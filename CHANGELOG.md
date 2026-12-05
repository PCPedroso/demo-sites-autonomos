# Registro de Alterações e Controle de Commits (CHANGELOG)

Este arquivo funciona como o **controle oficial de entregas entre o ambiente AI Studio e o GitHub**. Como o workspace do AI Studio não mantém histórico `.git` local, cada envio (*push*) para o GitHub é fechado aqui como um marco datado — permitindo que qualquer desenvolvedor ou agente saiba exatamente o que já está no repositório remoto e o que está pendente para o próximo commit.

---

## [Em andamento — Próximo commit]

**Mensagem sugerida para commit:**
`feat(admin,server): adiciona aba GitHub & Sync com comparador e abertura de PR`

### Recursos e Fluxo de Trabalho
- **Adicionado** serviço `server/services/githubSync.ts` e rotas `server/routes/githubSync.ts` (`GET /api/github-sync/status`, `GET /api/github-sync/diff`, `POST /api/github-sync/create-pr`) protegidos por `requireAdmin`, usando comparação por SHA-1 e GitHub Git Data API sem execução de shell `git` e com bloqueio em produção.
- **Adicionado** componente `src/components/admin/GithubSyncTab.tsx` integrado ao `AdminDashboard.tsx` com comparador de arquivos locais × `main`, formulário de Pull Request e guia operacional detalhado para desenvolvedores (Push via PR, Pull via chat do AI Studio e regras de segurança).
- **Atualizado** `.env.example`, `docs/GUIA_DESENVOLVEDORES.md` e suíte de testes (`tests/githubSync.test.ts`).

---

## [2026-12-04] — Baseline Modularização, Telemetria IP/Origem e Filtros Admin

*Enviado ao GitHub em `2026-12-04`.*

### Recursos e Melhorias Funcionais
- **Telemetria de Origem (`server/routes/telemetry.ts`, `src/analytics/originGeo.ts`, `src/analytics/telemetry.ts`):** captura de endereço IP, cidade, região e país de origem via `GET /api/telemetry/context`, somada a identificador persistente de navegador (`browserId`) para diferenciar acessos próprios com múltiplas contas Google.
- **Autoexclusão de Tráfego da Equipe (`src/firebase/telemetryRepo.ts`, `src/components/admin/OverviewTab.tsx`):** gerenciamento de IPs e navegadores excluídos em `filtros_telemetria`, pausa local por dispositivo, exclusão em lote de registros e separação entre tráfego externo e próprio.
- **Filtros Avançados no Painel Administrativo (`src/analytics/metrics.ts`, `src/components/admin/OverviewTab.tsx`):** filtros por coluna com operador **Incluir (`=`)** / **Excluir (`!=`)**, seleção múltipla, intervalo de data inicial/final, opções resumidas pelo valor principal (data `dd/mm/aa`, cidade, profissão sem evento e dispositivo sem link) e ajuste visual no gráfico **"Visitas por dia"** exibindo a seleção atual do filtro.

### Refatoração e Isolamento Arquitetural (`docs/PLANO_MODULARIZACAO.md` — Etapas 1 a 6 concluídas)
- **Utilitários compartilhados:** criados `src/firebase/errors.ts` (`formatFirestoreActionError`) e `src/projects/htmlUtils.ts` (`escapeHtml`, `escapeScriptJson`, `sanitizeSafeUrl`, formatadores de telefone/WhatsApp).
- **Backend modular (`server/`):** `server.ts` reduzido a configuração e montagem dos roteadores `server/routes/{telemetry,alerts,staging}.ts`, serviços `server/services/{alertsDispatcher,stagingFiles}.ts`, `server/firebaseConfig.ts` e middleware único de autenticação `server/middleware/auth.ts` (`requireSignedInUser`, `requireAdmin`).
- **Repositórios Firebase por domínio (`src/firebase/`):** fatiamento em `app.ts`, `auth.ts`, `telemetryRepo.ts`, `messagesRepo.ts` e `projectsRepo.ts`, mantendo `src/firebase/client.ts` como barrel compatível.
- **Painel Admin modular (`src/components/admin/`):** `AdminDashboard.tsx` fatiado em `OverviewTab.tsx`, `MessagesTab.tsx`, `AlertsTab.tsx`, `AdminsTab.tsx` e `adminUtils.tsx`.
- **Projetos compartilhados (`src/components/projects/`):** extraídos `projectFormConstants.ts`, `StagingPreviewModal.tsx`, `ShareLinkControls.tsx`, `BriefingVisualSection.tsx` e `BriefingScopeSection.tsx` para uso comum entre `AdminProjectBuilder.tsx` e `ProjectRequestModal.tsx`.

### Documentação e Testes
- Atualizados `README.md`, `docs/PROMPT_PRODUCAO_AGENTE.md`, `clientes/README.md` e `docs/PLANO_MODULARIZACAO.md`.
- Criado `docs/GUIA_DESENVOLVEDORES.md` com mapa de propriedade por pasta e catálogo de rotas.
- Suíte validada com **5 arquivos / 60 testes** passando (`npm test`), verificação de tipos (`tsc --noEmit`) e build (`vite build`).
