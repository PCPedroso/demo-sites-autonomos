# Plano de Modularização e Isolamento Arquitetural

Este documento registra o plano passo a passo para isolar telas, repositórios de dados e rotas de servidor do projeto, evitando duplicação de lógica e conflitos quando múltiplos desenvolvedores ou agentes trabalharem em paralelo.

**Regra de ouro:** ao concluir cada etapa, rodar `npm test`, `npm run lint` (`tsc --noEmit`) e `npm run build` antes de marcar `[x]` e avançar para a próxima.

---

## Resumo de Progresso

- [x] **Etapa 1:** Utilitários compartilhados de erro Firestore e HTML/URL
- [x] **Etapa 2:** Modularização do backend (`server/`) com middleware único de autenticação
- [x] **Etapa 3:** Fatiamento de `src/firebase/client.ts` em repositórios por domínio
- [x] **Etapa 4:** Fatiamento de `src/components/AdminDashboard.tsx` em abas independentes (`src/components/admin/`)
- [x] **Etapa 5:** Extração de componentes/constantes compartilhados entre `AdminProjectBuilder` e `ProjectRequestModal`
- [x] **Etapa 6:** Verificação final completa (testes, TypeScript, build e restart do servidor)

---

## Detalhamento por Etapa

### Etapa 1 — Utilitários compartilhados (Erro Firestore + HTML/URL)
- [x] Criar `src/firebase/errors.ts` centralizando `formatFirestoreActionError(err, fallback)` (eliminando `formatAdminFirestoreError`, `formatFirestoreActionError` e `formatProjectActionError` duplicados nos 3 componentes).
- [x] Criar `src/projects/htmlUtils.ts` centralizando `escapeHtml`, `sanitizeSafeUrl`, `formatWaDigits`, `formatPhoneHref` e `formatWaLink` (eliminando duplicações entre `src/projects/previewGenerator.ts` e `src/projects/stagingHydrator.ts`).
- [x] Atualizar imports em `AdminDashboard.tsx`, `AdminProjectBuilder.tsx`, `ProjectRequestModal.tsx`, `previewGenerator.ts` e `stagingHydrator.ts`.
- [x] Validar com `npm test` e `tsc --noEmit`.

### Etapa 2 — Modularização do Backend (`server/`)
- [x] Criar `server/firebaseConfig.ts` (leitura segura de `firebase-applet-config.json` + constantes compartilhadas).
- [x] Criar `server/middleware/auth.ts` unificando `verifySignedInUserBearer` e `verifyAdminBearer` (reaproveitando o lookup único de `accounts:lookup`), além dos middlewares `requireSignedInUser` e `requireAdmin`.
- [x] Criar `server/services/alertsDispatcher.ts` (helpers de despacho Discord/Slack/Telegram/WhatsApp/Resend hoje no topo de `server.ts`).
- [x] Criar `server/services/stagingFiles.ts` (helpers de segurança de path, MIME types, headers `noindex` e busca de documento de homologação/link compartilhado).
- [x] Criar roteadores Express isolados:
  - `server/routes/telemetry.ts` (`GET /api/telemetry/context`)
  - `server/routes/alerts.ts` (`POST /api/alerts/contact`, `POST /api/alerts/project-request`, `GET /api/alerts/admin-status`, `POST /api/alerts/test`)
  - `server/routes/staging.ts` (`POST /api/staging/provision`, `GET /api/staging/:requestId/*`, `GET /homologacao/:shareToken*`)
- [x] Enxugar `server.ts` para apenas configurar Express, registrar os roteadores e montar Vite/dist na porta 3000.
- [x] Validar com `npm test`, `tsc --noEmit` e `npm run build`.

### Etapa 3 — Fatiamento de `src/firebase/client.ts` por domínio
- [x] Criar `src/firebase/app.ts` (`app`, `db`, `auth`, `testConnection`, `handleFirestoreError`, `OperationType`, `FirestoreErrorInfo`).
- [x] Criar `src/firebase/auth.ts` (`isBootstrappedAdminEmail`, `signInWithGoogle`, `formatGoogleSignInError`, `signOutAdmin`, `subscribeAuthState`, `getCurrentIdToken`, `verifyAdminAuthorization`).
- [x] Criar `src/firebase/telemetryRepo.ts` (`CreateVisitPayload`, `createVisitRecord`, `fetchDashboardVisits`, `subscribeTelemetryExclusions`, `saveTelemetryExclusions`, `deleteVisitRecordsByIds`).
- [x] Criar `src/firebase/messagesRepo.ts` (`CreateContactPayload`, `createContactMessage`, `subscribeDirectThread`, `appendThreadReply`, `subscribeContactPublicConfig`, `saveContactPublicConfig`, `subscribeContactMessages`, `updateContactMessage`, `replyToContactThreadFromAdmin`, `deleteContactMessage`, `subscribeAuthorizedAdmins`, `addAuthorizedAdmin`, `toggleAuthorizedAdminActive`, `removeAuthorizedAdmin`).
- [x] Criar `src/firebase/projectsRepo.ts` (leitura/escrita de `solicitacoes_projeto`, subcoleções `briefing/conteudo` & `briefing/visual`, `homologacao_links`, `provisionAdminStagingFolder` e `fetchAuthenticatedStagingHtml`).
- [x] Manter `src/firebase/client.ts` como barrel de re-exportação compatível para zero quebra de imports existentes.
- [x] Validar com `npm test` e `tsc --noEmit`.

### Etapa 4 — Fatiamento do `AdminDashboard.tsx` (`src/components/admin/`)
- [x] Criar `src/components/admin/adminUtils.tsx` (`AdminTab`, `MessageFilter`, `AlertChannelKey`, `ServerAlertStatus`, `formatDateTime`, `formatIsoTime`, `renderSourceIcon`, `playNotificationChime`, `downloadCsvFile`).
- [x] Extrair `src/components/admin/OverviewTab.tsx` (Bloco A autoexclusão + Bloco B KPIs + Bloco C gráficos/funil + Bloco D registro detalhado com filtros de coluna/data).
- [x] Extrair `src/components/admin/MessagesTab.tsx` (busca, filtro de status, exportação CSV de leads, conversa ao vivo e notas internas).
- [x] Extrair `src/components/admin/AlertsTab.tsx` (alertas navegador/som, diagnóstico e disparo em segundo plano + configuração pública do atendimento).
- [x] Extrair `src/components/admin/AdminsTab.tsx` (gestão de e-mails Google autorizados).
- [x] Reduzir `src/components/AdminDashboard.tsx` a orquestrador fino (cabeçalho, abas, banner de novo atendimento, quotaWarning e composição das abas).
- [x] Validar com `npm test` e `tsc --noEmit`.

### Etapa 5 — Componentes compartilhados de Projetos (`src/components/projects/`)
- [x] Criar `src/components/projects/projectFormConstants.ts` (`FX_LABELS`, `BRIEFING_STEPS`, `PACKAGE_INTEREST_CHOICES` compartilhados entre modal do cliente e builder admin).
- [x] Criar `src/components/projects/StagingPreviewModal.tsx` e `src/components/projects/ShareLinkControls.tsx` (modal de homologação real desktop/mobile com `prepareSrcDocHtml` e controles de link compartilhável revogável).
- [x] Extrair subseções compartilháveis (`src/components/projects/BriefingVisualSection.tsx` e `src/components/projects/BriefingScopeSection.tsx` para as etapas comuns de Visual e Escopo entre `AdminProjectBuilder.tsx` e `ProjectRequestModal.tsx`).
- [x] Validar com `npm test` e `tsc --noEmit`.

### Etapa 6 — Verificação Final e Entrega
- [x] Rodar `npm test` (suíte completa) e garantir 100% de aprovação.
- [x] Rodar `compile_applet` (`vite build`) e `lint_applet` (`tsc --noEmit`).
- [x] Reiniciar o servidor dev (`restart_dev_server`) e conferir logs/status final.
- [x] Marcar todas as etapas como concluídas `[x]` neste arquivo.
