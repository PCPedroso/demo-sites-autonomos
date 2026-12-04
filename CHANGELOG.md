# Registro de Alterações e Controle de Commits (CHANGELOG)

Este arquivo funciona como o **controle oficial de entregas entre o ambiente AI Studio e o GitHub**. Como o workspace do AI Studio não mantém histórico `.git` local, cada envio (*push*) para o GitHub é fechado aqui como um marco datado — permitindo que qualquer desenvolvedor ou agente saiba exatamente o que já está no repositório remoto e o que está pendente para o próximo commit.

---

## [Em andamento — Próximo commit]

**Mensagem sugerida para commit:**
`feat(admin,projects): aplica design system Stitch com suporte claro/escuro nas 4 abas complementares do painel`

### Painel Administrativo e Projetos (Google Stitch — Etapa 2)
- **Projetos & Simulação (`src/components/AdminProjectBuilder.tsx` e `src/components/projects/*`):** aplicado novo layout modular com barra superior de ações/fila de solicitações, workspace split 6/6, subcard dedicado de incubação na AM (`clientes/<slug>/`), navegador segmentado em 6 etapas, moldura de prévia limpa (`Desktop`/`Celular`) e abas de saída (`Prévia Simulada`, `Prompt Pronto`, `JSON`), preservando todos os IDs e compatibilidade total com `ProjectRequestModal.tsx` (`variant="client"`).
- **Atendimentos (`src/components/admin/MessagesTab.tsx`):** refatorado para layout **Master-Detail** em 2 colunas (caixa de entrada à esquerda + painel de metadados, nota interna e chat ao vivo à direita com balões diferenciados por remetente).
- **Alertas & Atendimento Público (`src/components/admin/AlertsTab.tsx`):** reorganizado com switches de alertas locais, painel de diagnóstico com botão individual **"Testar canal"** por provedor no servidor e subcard destacado para os parâmetros comerciais da seção `#quero-meu-site`.
- **Admins Autorizados (`src/components/admin/AdminsTab.tsx`):** aplicado layout em 2 colunas (lista de contas autorizadas com badge de proteção principal e card lateral para autorizar novos e-mails Google).
- **Dual-Theme (Claro e Escuro):** todos os componentes traduzem os tokens semânticos do Stitch para suporte completo a Light Mode (`slate-*`) e Dark Mode (`dark:bg-[#0B1120]`, `dark:bg-[#131C31]`, `dark:bg-[#0F172A]`, `dark:bg-[#10B981]`).

### Documentação e Fluxo de Trabalho
- **Adicionado** `CHANGELOG.md` na raiz para rastrear o conteúdo de cada envio ao GitHub e o escopo em andamento.
- **Adicionado** `docs/PROXIMA_ETAPA_STITCH.md` com o prompt completo para o Google Stitch das 4 abas complementares do Painel Administrativo (`Projetos & Simulação`, `Atendimentos`, `Alertas & Atendimento Público` e `Admins Autorizados`) e o roteiro exato de retomada para o próximo chat.
- **Atualizado** `docs/GUIA_DESENVOLVEDORES.md` (seção 5) com convenção de commits semânticos por escopo (`vitrine`, `admin`, `projects`, `server`, `firebase`, `analytics`, `docs`), estratégia de branches paralelas para Git local e fluxo de fechamento de commit via AI Studio.
- **Atualizado** `README.md` referenciando `CHANGELOG.md` e `docs/PROXIMA_ETAPA_STITCH.md`.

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
