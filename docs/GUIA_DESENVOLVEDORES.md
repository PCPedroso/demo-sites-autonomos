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
| **Aba Pagamentos Pix (Fluxo 1 — Plataforma)** | `src/components/admin/PixPaymentsTab.tsx`, `src/pix/types.ts`, `src/components/pix/PixChargeModal.tsx` | Nunca misturar credenciais do Fluxo 1 (plataforma) com tokens de profissionais do Fluxo 2 nem criar inputs para segredos globais na UI. |
| **Assistente Pix do Profissional (Fluxo 2)** | `src/components/pix/PixSetupWizard.tsx`, `src/components/pix/PixChargeModal.tsx`, `src/pix/brCode.ts`, `src/components/VisitorSettingsModal.tsx`, `src/components/PartnerPortalEmbed.tsx` | Nunca trafegar tokens OAuth, `clientSecret` ou chaves `.pem` em respostas GET ao navegador; proibido implementar split ou comissão da plataforma no Fluxo 2. |
| **Aba Admins Autorizados** | `src/components/admin/AdminsTab.tsx` | Não alterar `BOOTSTRAPPED_ADMIN_EMAILS` sem revisar `firestore.rules` e `server/firebaseConfig.ts`. |
| **Aba GitHub & Sync (PR via Dev Preview)** | `src/components/admin/GithubSyncTab.tsx`, `server/routes/githubSync.ts`, `server/services/githubSync.ts` | Nunca expor `GITHUB_TOKEN` no cliente nem liberar criação de PR em produção (`NODE_ENV === 'production'`). |
| **Fluxo de Projetos (Admin & Cliente)** | `src/components/AdminProjectBuilder.tsx`, `src/components/ProjectRequestModal.tsx`, `src/components/projects/*` | Colocar novos campos/etapas em comum dentro de `src/components/projects/` em vez de copiar JSX nos dois arquivos. |
| **Motor de Prévia / Prompt / Homologação** | `src/projects/*`, `clientes/<slug>/` | Nunca vazar seletores exclusivos da AM (`#welcome-gate`, `#brand-prof-menu`, `#quero-meu-site`, `.js-demo-wa`) para os bundles gerados. |
| **Rotas, Adaptadores Pix e Serviços Backend** | `server/routes/*`, `server/services/*`, `server/pix/*` | Nunca reescrever verificação de token Google na rota; usar sempre os middlewares de `server/middleware/auth.ts`. |
| **Persistência e Auth Firebase** | `src/firebase/*` | Manter `src/firebase/client.ts` apenas como barrel de re-exportação para compatibilidade. |

---

## 2. Backend Express (`server.ts` + `server/`)

O arquivo `server.ts` apenas configura limites de JSON (`64kb` para `/api/staging/provision`, `/api/github-sync` e `/api/pix/pro/connect/bacen`; `16kb` global), registra os roteadores e entrega Vite (dev) ou `dist/` (produção) na porta **3000**.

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
| `GET /api/pix/catalog` | `server/routes/pix.ts` | Pública | Catálogo de provedores Pix, texto orientativo Nubank, cláusulas LGPD e flags não sensíveis (`mercadoPagoOAuthAvailable`, `oauthCallbackUrl`). |
| `GET /api/pix/pro/status` | `server/routes/pix.ts` | `requireSignedInUser` | Resumo da conexão Pix (chaves mascaradas), estatísticas, cobranças e auditoria isolados pelo `uid` autenticado. |
| `POST /api/pix/pro/oauth/mercadopago/url` | `server/routes/pix.ts` | `requireSignedInUser` + CSRF | Gera URL de autorização Mercado Pago com `state` HMAC assinado (`createSignedOAuthState`). |
| `GET /api/pix/oauth/mercadopago/callback` | `server/routes/pix.ts` | `state` HMAC assinado | Troca `code` por tokens OAuth, valida `/users/me`, criptografa credenciais do profissional e notifica popup via `postMessage`. |
| `POST /api/pix/pro/connect/static` | `server/routes/pix.ts` | `requireSignedInUser` + CSRF + rate limit | Valida chave Pix/BR Code estático (CRC16) e ativa modo gratuito manual para o profissional. |
| `POST /api/pix/pro/connect/bacen` | `server/routes/pix.ts` | `requireSignedInUser` + CSRF + rate limit | Valida credenciais OAuth2 + certificado/chave mTLS `.pem` com o banco (`efi`, `inter`, `bb`, `sicoob`, `sicredi`) e salva criptografado. |
| `POST /api/pix/pro/test` | `server/routes/pix.ts` | `requireSignedInUser` + CSRF + rate limit | Emite cobrança de teste (R$ 0,10 a R$ 5,00; padrão R$ 1,00) usando o adaptador conectado do profissional. |
| `POST /api/pix/pro/charges/:chargeId/mark-paid` | `server/routes/pix.ts` | `requireSignedInUser` + CSRF | Marca cobrança estática manual como paga; bloqueia acesso cruzado entre contas (`403`) e cobranças automáticas (`400`). |
| `POST /api/pix/pro/disconnect` | `server/routes/pix.ts` | `requireSignedInUser` + CSRF | Revoga e remove credenciais Pix do profissional autenticado. |
| `GET /api/pix/checkout/:profissionalUid/info` | `server/routes/pix.ts` | Pública | Retorna dados públicos mínimos do checkout direto de um profissional conectado. |
| `POST /api/pix/checkout/:profissionalUid/charge` | `server/routes/pix.ts` | Pública (rate-limited) | Emite cobrança direta na conta do profissional (Fluxo 2) e devolve QR Code/Copia e Cola. |
| `GET /api/pix/charges/:chargeId/status` | `server/routes/pix.ts` | Pública (rate-limited) | Consulta status de pagamento (`pendente`, `pago`, `expirado`, `cancelado`) para polling do modal. |
| `POST /api/pix/webhooks/:provider` | `server/routes/pix.ts` | HMAC / idempotência | Responde `200` rápido, valida `x-signature`, ignora duplicidade (`dedupeKey`), consulta API ativa do provedor e confere valor integral antes de confirmar. |
| `GET /api/pix/admin/overview` | `server/routes/pix.ts` | `requireAdmin` | Lista assinaturas do Fluxo 1, cobranças, eventos de webhook, auditoria, status das chaves e proposta de Pix Automático. |
| `POST /api/pix/admin/flow1/test` | `server/routes/pix.ts` | `requireAdmin` | Testa `MERCADO_PAGO_ACCESS_TOKEN` da plataforma em `GET /users/me`. |
| `POST /api/pix/admin/flow1/subscriptions` | `server/routes/pix.ts` | `requireAdmin` | Cadastra ou atualiza assinatura (implantação/mensalidade, ciclo, vencimento e tolerância padrão de 5 dias). |
| `POST /api/pix/admin/flow1/charge` | `server/routes/pix.ts` | `requireAdmin` | Gera Pix dinâmico na conta da plataforma (Fluxo 1) vinculado à assinatura. |
| `POST /api/pix/admin/flow1/charges/:chargeId/sync` | `server/routes/pix.ts` | `requireAdmin` | Consulta status na API do Mercado Pago e libera/renova o site ao confirmar valor integral. |
| `POST /api/pix/admin/flow1/subscriptions/run-cycle` | `server/routes/pix.ts` | `requireAdmin` | Executa régua de inadimplência (`em_atraso` durante tolerância; `suspensa` + `siteLiberado: false` após vencimento + tolerância). |

> **Regra obrigatória de ESM no Node (`tsx`):** todos os imports relativos dentro de `server.ts`, `server/**/*.ts`, `src/projects/stagingHydrator.ts` e `src/analytics/*` usados no backend devem manter extensão `.ts` explícita.

---

## 3. Arquitetura Técnica do Módulo Pix (`server/pix/` + `src/pix/`)

O módulo Pix separa estritamente dois fluxos sem custo de intermediação no Fluxo 2:

1. **Fluxo 1 (`plataforma_assinatura`):** cobranças da plataforma (criação do site + mensalidade de manutenção) usando exclusivamente `MERCADO_PAGO_ACCESS_TOKEN` e `MERCADO_PAGO_WEBHOOK_SECRET` configurados no servidor.
2. **Fluxo 2 (`profissional_direto`):** cobranças emitidas diretamente na conta do profissional autenticado (`Mercado Pago OAuth`, `Efí`, `Banco Inter`, `Banco do Brasil`, `Sicoob`, `Sicredi` ou `brcode_estatico` sem API). Nenhuma quantia transita pela plataforma e não há split/comissão.

### Camadas e Segurança Implementadas
- **Criptografia e Assinaturas (`server/pix/crypto.ts`):**
  - Credenciais OAuth e certificados `.pem` dos profissionais criptografados em repouso com **AES-256-GCM** usando `PIX_ENCRYPTION_KEY` (64 chars hex / 32 bytes; fallback efêmero apenas em memória para desenvolvimento se ausente);
  - `state` OAuth assinado com HMAC-SHA256 e expiração de 15 min + `verifySameOriginRequest` anti-CSRF nas mutações autenticadas;
  - Validação da assinatura `x-signature` do Mercado Pago no formato oficial `id:<data.id_lowercase>;request-id:<x-request-id>;ts:<ts>;`.
- **Adaptadores Desacoplados (`server/pix/providerInterface.ts`, `server/pix/providerRegistry.ts`, `server/pix/adapters/*`):**
  - `mercadoPagoAdapter.ts`: geração/consulta `/v1/payments`, refresh automático de OAuth token e verificação de webhook;
  - `bacenPixAdapter.ts`: OAuth2 `client_credentials` + `https.Agent` com **mTLS** (`certPem`/`keyPem`), cobrança imediata `/v2/cob/{txid}` e `gw-dev-app-key` para BB;
  - `staticBrCodeAdapter.ts` + `src/pix/brCode.ts`: geração/validação EMV QRCPS com cálculo **CRC-16/CCITT-FALSE** (`0x1021`) e validação de chaves (CPF, CNPJ, e-mail, telefone `+55` e EVP).
- **Persistência Local e Regra de Confirmação (`server/pix/store.ts`):**
  - Armazena estado em `.pix-data/pix-store.json` (ignorado pelo `.gitignore` e excluído explicitamente de `server/services/githubSync.ts` para nunca sincronizar dados sensíveis no repositório);
  - **Regra anti-fraude:** webhooks nunca liberam acesso sozinhos — `processPixWebhookNotification` consulta ativamente `provider.consultarCobranca()` na API do provedor e `applyConfirmedChargePayment` rejeita qualquer valor pago inferior ao esperado.
- **Evolução futura — Pix Automático / Recorrência:** preparada para usar `/preapproval_plan` e `/preapproval` (ou `/v1/orders` recorrente) no Mercado Pago, pois o Pix Automático regulado pelo Bacen exige mandato/consentimento explícito no banco do pagador.

### Variáveis de Ambiente e Deploy (Cloud Run / AI Studio)
- **Segredos no servidor (`.env.example` — nunca usar prefixo `VITE_` nem criar formulário de chaves no `#admin`):**
  - `PIX_ENCRYPTION_KEY`: não rotacionar após existir profissional conectado em produção, senão os tokens salvos perdem a leitura.
  - `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET`: conta recebedora da plataforma (Fluxo 1).
  - `MERCADO_PAGO_CLIENT_ID`, `MERCADO_PAGO_CLIENT_SECRET`: aplicativo Mercado Pago para OAuth dos profissionais (Fluxo 2).
  - `PIX_SUPPORT_URL` *(opcional)*: URL externa de suporte; quando omitida, o assistente usa atendimento integrado no próprio site.
- **Publicação conjunta no domínio oficial (`https://seusiteprofissional.ai.studio/`):**
  - O serviço oficial `seusiteprofissional` roda no Cloud Run dentro do projeto GCP **`able-walker-pdrm3`**;
  - Devs autorizados a publicar nesse mesmo serviço precisam de acesso no projeto `able-walker-pdrm3` (IAM: *Administrador do Cloud Run*, *Usuário da conta de serviço* e *Editor do Cloud Build*/projeto) e de manter as **Variáveis e secrets** configuradas entre revisões;
  - No painel do Mercado Pago, manter cadastradas a Redirect URI `https://<dominio>/api/pix/oauth/mercadopago/callback` (incluindo o domínio oficial `seusiteprofissional.ai.studio` e os ambientes de dev/pre) e o Webhook de produção em `https://seusiteprofissional.ai.studio/api/pix/webhooks/mercadopago`.
- **Manuais operacionais por banco:**
  - Para procedimentos de equipe/suporte, endpoints por instituição e comandos `.p12`→`.pem`/CSR: [`docs/MANUAL_TECNICO_PIX_BANCOS.md`](./MANUAL_TECNICO_PIX_BANCOS.md).
  - Para enviar passo a passo ao cliente final: [`docs/MANUAL_USUARIO_RECEBA_PIX.md`](./MANUAL_USUARIO_RECEBA_PIX.md).

---

## 4. Camada Firebase por Domínio (`src/firebase/`)

- **`app.ts`**: instancia `app`, `db`, `auth`, `BOOTSTRAPPED_ADMIN_EMAILS`, `testConnection`, `handleFirestoreError` e `tsToMs`.
- **`auth.ts`**: autenticação Google (`signInWithGoogle`, `formatGoogleSignInError`), verificação de allowlist (`verifyAdminAuthorization`) e `getCurrentIdToken`.
- **`errors.ts`**: `formatFirestoreActionError(err, fallback)` — função única para traduzir `permission-denied`, `resource-exhausted`, `unavailable` e `failed-precondition` em mensagens amigáveis em português.
- **`telemetryRepo.ts`**: gravação de `visitas_pagina`, consultas do painel, `filtros_telemetria/admin_exclusions` e exclusão em lote (`deleteVisitRecordsByIds`).
- **`messagesRepo.ts`**: `mensagens_contato`, threads sem PII em `atendimentos`, configuração pública `config_atendimento/publico` e `admins_autorizados`.
- **`projectsRepo.ts`**: `solicitacoes_projeto`, subcoleções atômicas `briefing/conteudo` & `briefing/visual`, links `homologacao_links` e chamadas de homologação/provisionamento ao backend.
- **`client.ts`**: re-exporta os módulos acima para manter compatibilidade com componentes e testes existentes.

---

## 5. Fluxo de Alterações em Banco, Regras e UI

1. **Alterou schema/campos no Firestore?** Atualize `firebase-blueprint.json`, `firestore.rules` e valide com `npx eslint firestore.rules`.
2. **Alterou filtros ou agregação do Painel Admin?** Adicione/atualize testes em `tests/analytics.test.ts` e tipos em `src/analytics/metrics.ts`.
3. **Alterou lógica do módulo Pix?** Atualize/expanda `tests/pix.test.ts` (BR Code, AES-256-GCM, assinatura webhook, pagamento a menor, inadimplência e isolamento por `uid`).
4. **Alterou etapas Visual ou Escopo de Projetos, ou modal de homologação?** Edite diretamente em `src/components/projects/` para manter paridade automática entre cliente (`ProjectRequestModal.tsx`) e admin (`AdminProjectBuilder.tsx`).
5. **Antes de finalizar qualquer entrega:**
   ```bash
   npm test
   npm run lint
   npm run build
   npx eslint firestore.rules
   ```

---

## 6. Controle de Commits, Branches e Changelog (`CHANGELOG.md`)

Como o ambiente AI Studio não mantém repositório `.git` local, o histórico de commits não fica visível para agentes em sessões futuras. Por isso, o arquivo **`CHANGELOG.md`** na raiz funciona como ponte oficial entre o AI Studio e o GitHub.

### Padrão de Mensagens de Commit (Escopos Alinhados às Pastas)
Use mensagens curtas no formato `tipo(escopo): resumo imperativo`:

- **Tipos:** `feat` (nova funcionalidade), `fix` (correção), `refactor` (reorganização sem mudar comportamento), `docs` (documentação), `test` (testes), `chore` (configuração/dependências).
- **Escopos oficiais:**
  - `vitrine` → `index.html`, `public/assets/*`
  - `admin` → `src/components/AdminDashboard.tsx`, `src/components/admin/*`
  - `pix` → `src/pix/*`, `src/components/pix/*`, `src/components/admin/PixPaymentsTab.tsx`, `server/pix/*`, `server/routes/pix.ts`
  - `projects` → `src/components/projects/*`, `AdminProjectBuilder.tsx`, `ProjectRequestModal.tsx`, `src/projects/*`
  - `server` → `server.ts`, `server/*`
  - `firebase` → `src/firebase/*`, `firestore.rules`, `firebase-blueprint.json`
  - `analytics` → `src/analytics/*`
  - `docs` / `workflow` → `README.md`, `CHANGELOG.md`, `docs/*`

*Exemplo:* `feat(pix): adiciona integração Fluxo 1 plataforma e assistente Fluxo 2 profissional`

### Fluxo no AI Studio (Envios pelo Painel para o GitHub)
1. **Trabalhar uma frente lógica por envio** sempre que possível, mantendo o commit limpo para revisão.
2. Enquanto alterações estiverem sendo feitas, elas ficam listadas na seção **`[Em andamento — Próximo commit]`** do `CHANGELOG.md`, junto com uma sugestão pronta de mensagem de commit.
3. Ao enviar para o GitHub, avisar no chat (*"enviei para o GitHub"*); o agente fecha o bloco pendente com a data do push e abre um novo `[Em andamento — Próximo commit]` vazio para o próximo ciclo.

### Fluxo para Desenvolvedores em Git Local (VS Code / Cursor)
- Criar branches curtas a partir da `main` usando o escopo da tarefa: `feat/pix-fluxo-1-2`, `fix/staging-headers`, `refactor/projects-preview`.
- Manter cada commit focado em uma única pasta de responsabilidade (Seção 1) para evitar conflitos entre desenvolvedores.
- Se uma entrega alterar comportamento relevante, rotas ou schema do banco, incluir a atualização do `CHANGELOG.md` no próprio PR/commit antes de mesclar na `main`.

