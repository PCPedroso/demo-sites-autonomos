# Registro de Alterações e Controle de Commits (CHANGELOG)

Este arquivo funciona em conjunto com `VERSION.json` como o **controle oficial de versões e entregas entre o ambiente AI Studio e o GitHub**. Como o workspace do AI Studio não mantém histórico `.git` local, cada pull do repositório remoto atualiza a âncora em `VERSION.json`, e cada envio (*push*) aprovado na `main` fecha aqui um marco datado com seu hash de referência — evitando conflitos de versão.

> **Versão ancorada atual (`VERSION.json`):** `eb51be4` (`eb51be4bd4a6efaa75b9dd85324d20355f562ebb`) · branch `main` · sincronizado em `2026-12-09T22:46:00Z` via `github_pull`.

---

## [Em andamento — Próximo commit]

- **Documento editável em tempo de execução para comandos de voz (`src/voice/voiceRuntimeConfig.ts`, `src/firebase/voiceConfigRepo.ts`, `src/components/admin/VoiceTrainingTab.tsx`, `server/routes/voice.ts`, `firestore.rules`, `firebase-blueprint.json`):** aba **Voz & Treinamento** no painel admin para gerenciar substituições de fala, regras prioritárias de comando, guia em Markdown para o Gemini e simulador instantâneo sincronizados em `/config_voz/global`.

---

## [2026-12-09] — Commit eb51be4 (PR #5): Prévia Social de Indicação (`?ref=`), `robots.txt` e Âncora `VERSION.json`

*Mergeado na branch `main` em `2026-12-09T22:42:45Z` (`PCPedroso/demo-sites-autonomos`).*

### Recursos e Melhorias Funcionais
- **Prévia Social Dinâmica para Indicações (`server/services/socialPreview.ts`, `server.ts`, `index.html`, `public/og-referral.jpg`, `public/robots.txt`, `tests/socialPreview.test.ts`):** injeção dinâmica de metatags OpenGraph, Twitter Card e JSON-LD no HTML raiz quando há parâmetros `?ref=`/`?ind=`/`?codigo=`, além de metatags sociais posicionadas antes dos scripts inline em `index.html`.
- **Âncora Local `VERSION.json` e Comparador (`server/services/githubSync.ts`, `src/analytics/githubSyncSuggestion.ts`, `src/components/admin/GithubSyncTab.tsx`, `src/components/admin/adminUtils.tsx`, `tests/githubSync.test.ts`):** leitura de `VERSION.json` e exibição do card **Versão Ancorada Local** na aba GitHub & Sync, além de regressões de meta/imagens em `tests/app.test.ts`.

---

## [2026-12-08] — Commit e1be8ab (PR #4): Comandos de Voz, Vitrine e Solicitação de Site

*Mergeado na branch `main` em `2026-12-08T14:39:37Z` (`PCPedroso/demo-sites-autonomos`).*

### Recursos e Melhorias Funcionais
- **Comandos de Voz e Assistente na Aplicação (`server/routes/voice.ts`, `src/voice/voiceCommands.ts`, `src/components/voice/VoiceCommandButton.tsx`):** rota `/api/voice` no Express (`server.ts`), interpretador de comandos por voz em português, controles na vitrine (`src/App.tsx`), integração com preferências (`src/preferences/visitorPreferences.ts`) e testes dedicados (`tests/voiceCommands.test.ts`, `tests/voiceUi.test.tsx`).
- **Vitrine e Modal de Solicitação (`index.html`, `src/components/ProjectRequestModal.tsx`, `public/assets/aistudio/`):** atualizações visuais/assets na vitrine e fluxo aprimorado no modal de criação de site, além de regressões atualizadas em `tests/app.test.ts` e `tests/referralsStage3.test.ts`.

---

## [2026-12-06] — Commit 6d0b2a6 (PR #3): Vitrine, Sites de Clientes, Módulo Pix e Manuais

*Mergeado na branch `main` em `2026-12-06T20:00:20Z` (`PCPedroso/demo-sites-autonomos`).*

### Recursos e Melhorias Funcionais
- **Módulo Receba por Pix (`server/pix/*`, `server/routes/pix.ts`, `src/pix/*`, `src/components/pix/*`, `src/components/admin/PixPaymentsTab.tsx`):** geração e gestão de cobranças Pix com QR Code (`qrcode`), painel administrativo dedicado (`PixPaymentsTab`), documentação técnica e manual do usuário (`docs/MANUAL_TECNICO_PIX_BANCOS.md`, `docs/MANUAL_USUARIO_RECEBA_PIX.md`) e testes em `tests/pix.test.ts`.
- **Manuais no Painel Admin e Roadmap Stitch (`src/components/admin/AdminManualsTab.tsx`, `docs/PROXIMA_ETAPA_STITCH.md`, `tests/manualsViewer.test.tsx`):** visualizador integrado de guias e manuais operacionais dentro do painel administrativo.
- **Vitrine, Sites de Clientes e Backend Express (`index.html`, `src/App.tsx`, `src/components/PartnerPortalEmbed.tsx`, `src/components/VisitorSettingsModal.tsx`):** sincronização completa de ajustes na vitrine, portal de parceiros e rotas/serviços do backend.

---

## [2026-12-05] — Commit 8ca59a1 (PR #1): Aba GitHub & Sync e Comparador SHA-1

*Mergeado na branch `main` em `2026-12-05` (`cba28f4` / `8ca59a1`).*

### Recursos e Fluxo de Trabalho
- **Adicionado** serviço `server/services/githubSync.ts` e rotas `server/routes/githubSync.ts` (`GET /api/github-sync/status`, `GET /api/github-sync/diff`, `POST /api/github-sync/create-pr`) protegidos por `requireAdmin`, usando comparação por SHA-1 e GitHub Git Data API sem execução de shell `git` e com bloqueio em produção.
- **Adicionado** componente `src/components/admin/GithubSyncTab.tsx` integrado ao `AdminDashboard.tsx` com comparador de arquivos locais × `main`, preenchimento inteligente via `src/analytics/githubSyncSuggestion.ts`, formulário de Pull Request e guia operacional detalhado para desenvolvedores.
- **Atualizado** `.env.example`, `docs/GUIA_DESENVOLVEDORES.md` e suíte de testes (`tests/githubSync.test.ts`).

---

## [2026-12-05] — Commit bf70f40: Programa de Indicação (Etapas 1–7) e Painel Admin Stitch

*Consolidado na branch `main` em `2026-12-05`.*

### Recursos e Melhorias Funcionais
- **Programa de Indicação Completo:** captura silenciosa de `?ref=CODIGO`, vínculo no login Google, cálculo bilateral de recompensas (1 mês grátis até 6 meses + 10% recorrente após completar os 6 meses para clientes ativos; 5% sobre base R$ 600 para afiliados), compartilhamento via WhatsApp e Telegram, widget embarcado nos sites gerados (`src/projects/clientReferralWidget.ts`), portal `PartnerPortalEmbed.tsx` e aba `ReferralsTab.tsx` no Admin.
- **Painel Administrativo Stitch & Homologação:** tela de `Atendimentos` (`MessagesTab.tsx`), cabeçalho e layout responsivo (`tests/adminHeaderAndLayout.test.tsx`), ajuste no menu de fundo da capa e fluxo completo de staging/homologação.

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
