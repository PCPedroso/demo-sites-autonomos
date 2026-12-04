# Sites para Profissionais Autônomos — Aplicação Mestre (AM) e Portfólio Interativo

Aplicação web criada por **Paulo Cesar Pedroso** (Marau/RS) com papel duplo:

1. **Demonstração prática ao vivo:** permite que profissionais autônomos brasileiros visualizem imediatamente como ficaria um site profissional leve, rápido e focado em conversão no celular para a sua área de atuação.
2. **Aplicação Mestre (AM) com atendimento integrado:** funciona como vitrine comercial, canal de contato direto na própria aplicação (com protocolo em tempo real e alertas em segundo plano) e base arquitetônica para gerar os sites definitivos de cada cliente.

---

## A que a Aplicação se Propõe

Profissionais liberais e autônomos (advogados, engenheiros, fisioterapeutas, personal trainers, nutricionistas, psicólogos, arquitetos e contadores) frequentemente acessam links de portfólio pelo celular em conexões 4G e navegadores embutidos.

Em vez de mostrar capturas de tela estáticas ou portfólios pesados, a aplicação permite que o visitante **escolha sua profissão** e navegue em um **site de exemplo completo, temático e funcional**, adaptado com:
- Nome fictício, cidade/estado e registro de classe compatível com o conselho profissional real (OAB, CREA, CREFITO, CREF, CRN, CRP, CAU, CRC);
- Emblema ilustrativo da área centralizado em marca d'água sutil na capa (`50%` de opacidade padrão);
- Copywriting específico, realista e alinhado às boas práticas éticas de comunicação de cada profissão;
- Identidade visual própria (paleta de cores, tipografia serifada ou geométrica, raios de borda e atmosfera da capa);
- **Atendimento direto na aplicação (sem links públicos de WhatsApp na vitrine):** o formulário da página e os botões de orçamento abrem o atendimento interno com geração de protocolo (`ATD-XXXX`), conversa bidirecional em tempo real no site e disparo de alertas automáticos em segundo plano para a equipe.

---

## Arquitetura Técnica (Híbrida: Núcleo Vanilla + Camadas React, Express e Firebase)

O projeto evoluiu de uma página estática pura para uma arquitetura híbrida que preserva **velocidade extrema na camada pública** e adiciona recursos interativos e administrativos sem comprometer a leveza da vitrine:

- **Camada pública de vitrine (`index.html`):** concentra o *Welcome Gate* (`#welcome-gate`), o site demonstrativo dinâmico de 8 profissões (`#demo-site`), o motor gráfico em `<canvas>` (`#wg-fx` e `#hero-fx`), o emblema de fundo da capa (`#hero-emblem`), o cabeçalho adaptativo (`checkNavFit`), a seção comercial **Quero meu site** (`#quero-meu-site`) e as pontes `window.__siteAnalytics` e `window.__sitePrefs`.
- **Camadas interativas em React 19 + TypeScript (`src/App.tsx`, `src/components/*`, `src/projects/*`):** montadas sobre `#admin-root` com estilização Tailwind CSS v4 (`src/index.css`) apenas quando abertas ou necessárias:
  - `DirectContactWidget.tsx`: modal de contato direto com abertura de protocolo, histórico em tempo real via Firestore (`atendimentos/{threadToken}`), preenchimento opcional via conta Google e sincronização dos parâmetros comerciais em `#quero-meu-site`;
  - `VisitorSettingsModal.tsx`: painel **"Preferências e conta Google"** para visitantes personalizarem opacidade do emblema (`0–100%`), modo claro/escuro, efeito de fundo da capa, escala de fonte, redução de movimento, profissão padrão, exibição da barra fixa inferior, autopreenchimento de contato e atalho direto para solicitar criação do site;
  - `ProjectRequestModal.tsx`: fluxo guiado em **6 etapas** (*Área*, *Identidade*, *Contato*, *Conteúdo*, *Visual* e *Escopo*) para clientes logados com conta Google salvarem rascunhos na nuvem (`solicitacoes_projeto`), aplicarem sugestões automáticas por área, acompanharem a linha do tempo, aprovarem/revisarem textos e visualizarem a homologação privada com link revogável — reutilizando blocos compartilhados de `src/components/projects/`;
  - `AdminPortal.tsx`, `AdminDashboard.tsx`, abas em `src/components/admin/` e `AdminProjectBuilder.tsx`: painel administrativo protegido por login Google + allowlist no Firestore (`admins_autorizados`), com separação entre acessos externos e tráfego próprio da equipe (`filtros_telemetria`), identificação de IP/Cidade de origem, filtros por coluna com seleção múltipla, intervalo de datas e operador `!=`, gráficos interativos, triagem de mensagens e resposta ao vivo no chat do protocolo, diagnóstico/teste de alertas do servidor, gestão de parâmetros comerciais (`config_atendimento/publico`), gestão de administradores e aba **Projetos & Simulação** — que carrega solicitações reais do Firestore ou gera simulações (como **Engenheiro** ou qualquer uma das 8 profissões) com saída ao vivo em **Prévia Simulada** isolada, **Prompt de Produção Pronto** e **JSON Estruturado**.
- **Backend Express Modular (`server.ts` + `server/`):** serve o Vite em desenvolvimento (porta `3000`) e o build `dist/` em produção, centraliza autenticação Firebase em middleware único (`server/middleware/auth.ts`), expõe `GET /api/telemetry/context` (resolução segura de IP e geolocalização via `src/analytics/originGeo.ts`), rotas `/api/alerts/*` com dispatch em segundo plano (Webhook, Telegram, Resend, WhatsApp silencioso) e entrega com cabeçalhos `X-Robots-Tag: noindex, nofollow, noarchive` a camada de **Incubação na AM**: `/api/staging/provision`, `/api/staging/:requestId/html` (homologação privada autenticada para cliente dono e Admin) e `/homologacao/:shareToken` (link compartilhável opcional e revogável).
- **Persistência e Segurança Firebase (`firebase-applet-config.json`, `firebase-blueprint.json`, `firestore.rules`, `src/firebase/`):** repositórios divididos por domínio (`app.ts`, `auth.ts`, `errors.ts`, `telemetryRepo.ts`, `messagesRepo.ts`, `projectsRepo.ts` e barrel compatível `client.ts`) com regras rigorosas validadas com `@firebase/eslint-plugin-security-rules` (isolamento de PII em `mensagens_contato`, threads sem PII em `atendimentos`, exclusões de telemetria restritas a admins em `filtros_telemetria`, solicitações com subcoleções `briefing/conteudo` e `briefing/visual` em `solicitacoes_projeto`, links zero-PII revogáveis em `homologacao_links`, escrita controlada em `visitas_pagina` e leitura pública apenas de `config_atendimento/publico`).

---

## Fluxo de Experiência e Funcionalidades

### 1. Tela Inicial (*Welcome Gate*) e Roteamento por Hash
- **Script anti-flash no `<head>`:** lê `localStorage` (`demo_color_mode`, `demo_prof_chosen`), captura parâmetros UTM/referrer em `window.__visitMeta` antes de higienizar a URL e trata hashes válidos (`#<profissão>`, `#inicio`..`#quero-meu-site`, `#admin`, `#preferencias`).
- **Primeira visita:** aplica `is-gated` no `<html>` e exibe `#welcome-gate` com os 8 cartões ilustrados (`public/assets/prof/*.jpg`).
- **Acesso direto (`/#psicologo`, `/#preferencias`, `/#admin`):** direciona diretamente para a profissão escolhida ou abre a camada correspondente.
- **Retorno à tela inicial:** o item **"Tela inicial"** no menu do profissional reativa o *Welcome Gate* sem recarregar a página nem duplicar cartões.

### 2. Site de Exemplo Dinâmico (8 Profissões)
Todas as profissões ficam centralizadas em `PROFESSIONS` no `index.html` e compartilham a mesma estrutura DOM renderizada dinamicamente:

| Chave | Profissão | Perfil Fictício | Localidade | Conselho | Destaque (`--ac`) |
|---|---|---|---|---|---|
| `advogado` | Advogado(a) | Dr. Henrique Valença | Campinas/SP | OAB/SP | `#0F2744` |
| `engenheiro` | Engenheiro(a) | Eng. Marcelo Tavares | Curitiba/PR | CREA-PR | `#0369A1` |
| `fisioterapeuta` | Fisioterapeuta | Dra. Camila Nogueira | Ribeirão Preto/SP | CREFITO-3 | `#0F766E` |
| `personal` | Personal Trainer | Lucas Mendonça | Belo Horizonte/MG | CREF-MG | `#C2410C` |
| `nutricionista` | Nutricionista | Marina Duarte | Londrina/PR | CRN-8 | `#15803D` |
| `psicologo` | Psicólogo(a) | Dra. Beatriz Vasconcelos | São José dos Campos/SP | CRP 06 | `#475569` |
| `arquiteto` | Arquiteto(a) | Arq. Sofia Almeida | Florianópolis/SC | CAU/SC | `#292524` |
| `contador` | Contador(a) | Roberto Silveira | Caxias do Sul/RS | CRC-RS | `#0F4C5C` |

Cada profissão preenche 7 blocos: Capa (`#inicio` com mockup de celular CSS, emblema central a `50%` e 3 indicadores animados), Sobre (`#sobre`), Serviços (`#servicos`), Como funciona (`#como-funciona`), Depoimentos (`#depoimentos`), Dúvidas frequentes (`#duvidas`) e Contato (`#contato` integrado ao atendimento direto da aplicação).

### 3. Motor Gráfico de Fundo em Canvas (`#wg-fx` e `#hero-fx`)
Renderizador 2D com `devicePixelRatio` limitado a `2x`, sincronizado com `--ac` e reativo ao ponteiro no desktop:
- **4 modos configuráveis:** `hibrido` (padrão no hero), `constelacao` (padrão no *Welcome Gate*), `grade3d` e `aurora`.
- **Pausa inteligente:** interrompe o `requestAnimationFrame` quando `document.hidden` é verdadeiro, fora da viewport (`IntersectionObserver`) ou com `prefers-reduced-motion: reduce` / preferência do usuário.

### 4. Personalização para Visitantes com Login Google (Fase 1)
Visitantes podem clicar no ícone de ajustes no cabeçalho (`#visitor-settings-btn`), no menu móvel ou no rodapé (`Preferências e conta Google`) para entrar com sua conta Google e salvar preferências localmente em cache por UID (`demo_visitor_prefs_v1_<uid>`):
- Transparência do ícone/emblema central da capa (`0%` a `100%`, padrão `50%`);
- Modo de cor (`dark` / `light`), efeito de fundo da capa, tamanho de fonte (`100%`, `+6%`, `+12%`) e redução de animações;
- Profissão inicial preferida, exibição do botão fixo inferior e autopreenchimento de nome/e-mail no atendimento direto.

### 5. Atendimento Direto, Seção Comercial e Painel Administrativo
- **Atendimento direto na aplicação (`DirectContactWidget`):** substitui os antigos links públicos `wa.me`, gera protocolo (`ATD-XXXX`), mantém conversa em tempo real e notifica a equipe pelos canais configurados no servidor.
- **Seção "Quero meu site" (`#quero-meu-site`):** exibe argumentos de prova prática, 3 pacotes (**Essencial**, **Profissional** e **Completo**), passo a passo de contratação, bloco dinâmico de **Prazo estimado e manutenção pós-entrega** (sincronizado com `config_atendimento/publico`) e compartilhamento resiliente (`#share-btn` + `#share-fallback`).
- **Painel Administrativo (`#admin`):** acessível pelo botão de cadeado (`#admin-entry-btn`) ou rodapé, dividido em abas independentes com **Visão Geral & Métricas** (autoexclusão de IPs/navegadores da equipe, KPIs externos, gráficos interativos por dia/profissão/canal e tabela detalhada com filtros de data inicial/final, múltipla seleção e operador `!=`), **Projetos & Simulação**, **Atendimentos** (resposta ao vivo e notas internas), **Alertas & Atendimento Público** e **Admins Autorizados**.

---

## Estrutura de Arquivos do Projeto

```text
.
├── index.html                      # Vitrine single-page (Welcome Gate, 8 temas, Canvas FX, #quero-meu-site, __sitePrefs)
├── server.ts                       # Entrada Express (middlewares globais, montagem das rotas e Vite dev / dist prod na porta 3000)
├── server/                         # Backend modularizado por responsabilidade
│   ├── firebaseConfig.ts           # Leitura segura de firebase-applet-config.json e sanitizadores compartilhados
│   ├── middleware/
│   │   └── auth.ts                 # Validação única Google Bearer (requireSignedInUser e requireAdmin)
│   ├── routes/
│   │   ├── alerts.ts               # Rotas /api/alerts/* (contato, projeto, status admin e teste)
│   │   ├── staging.ts              # Rotas /api/staging/* e /homologacao/:shareToken*
│   │   └── telemetry.ts            # Rota GET /api/telemetry/context (IP e geolocalização)
│   └── services/
│       ├── alertsDispatcher.ts     # Despacho em segundo plano (Discord, Slack, Telegram, Resend, WhatsApp)
│       └── stagingFiles.ts         # Segurança de caminhos em clientes/, MIME types, noindex e leitura Firestore REST
├── package.json                    # Dependências e scripts (dev, build, start, lint, test)
├── tsconfig.json                   # Configuração TypeScript
├── vite.config.ts                  # Configuração Vite (porta 3000)
├── eslint.config.mjs               # Configuração ESLint para regras de segurança Firestore
├── firebase-applet-config.json     # Configuração do projeto Firebase / databaseId
├── firebase-blueprint.json         # Schema formal (IR) das coleções e entidades no Firestore
├── firestore.rules                 # Regras de segurança Firestore validadas e implantadas
├── metadata.json                   # Metadados da aplicação
├── CHANGELOG.md                    # Controle de commits enviados ao GitHub e alterações em andamento
├── .env.example                    # Modelo das variáveis de ambiente de alertas do servidor
├── docs/
│   ├── GUIA_PARA_CLIENTES.md       # Guia comercial transparente para interessados
│   ├── GUIA_DESENVOLVEDORES.md     # Mapa de propriedade por módulo, rotas, repositórios e checklist dev
│   ├── PLANO_MODULARIZACAO.md      # Histórico concluído da arquitetura modular em 6 etapas
│   ├── PROXIMA_ETAPA_STITCH.md     # Prompt Stitch e roteiro de retomada das 4 abas restantes do Admin
│   └── PROMPT_PRODUCAO_AGENTE.md   # Prompt estruturado para gerar sites reais a partir da AM
├── public/
│   ├── og-image.jpg                # Imagem de compartilhamento Open Graph / Twitter Card
│   ├── favicon.ico                 # Favicon público
│   ├── v1.backup.html              # Backup de referência da primeira versão
│   └── assets/
│       ├── prof/                   # 8 miniaturas/emblemas (.jpg), um para cada profissão
│       └── aistudio/               # Arquivos históricos de referência
├── src/
│   ├── main.tsx                    # Ponto de entrada React (com ErrorBoundary)
│   ├── App.tsx                     # Orquestração dos modais React, auth Google e sincronização de preferências
│   ├── index.css                   # Entrada Tailwind CSS v4
│   ├── analytics/
│   │   ├── alertConfig.ts          # Resolução de canais de alerta, sentinelas e segurança de webhooks
│   │   ├── metrics.ts              # Tipos, normalização UTM/referrer, filtros de coluna/data, métricas e CSV
│   │   ├── originGeo.ts            # Extração de IP cliente, detecção de rede local e geolocalização
│   │   └── telemetry.ts            # Ponte window.__siteAnalytics, browserId, sessão e protocolo ativo
│   ├── components/
│   │   ├── AdminDashboard.tsx      # Orquestrador fino do Painel Admin (cabeçalho, abas, banner de alertas)
│   │   ├── AdminPortal.tsx         # Fluxo de autenticação Google e verificação de admin autorizado
│   │   ├── AdminProjectBuilder.tsx # Simulador (Engenheiro/8 áreas) + gerador de Prévia HTML, Prompt e JSON
│   │   ├── DirectContactWidget.tsx # Modal de contato direto e acompanhamento em tempo real
│   │   ├── ErrorBoundary.tsx       # Limite de erro para componentes React
│   │   ├── ProjectRequestModal.tsx # Briefing guiado em 6 etapas para cliente logado + timeline e revisão
│   │   ├── VisitorSettingsModal.tsx# Modal de login Google e preferências do visitante
│   │   ├── admin/                  # Abas e helpers isolados do Painel Administrativo
│   │   │   ├── adminUtils.tsx      # Tipos, ícones de origem, formatação de data, chime e download CSV
│   │   │   ├── OverviewTab.tsx     # Autoexclusão, KPIs, gráficos, funil e registro detalhado filtrável
│   │   │   ├── MessagesTab.tsx     # Triagem, busca, exportação CSV, chat ao vivo e notas internas
│   │   │   ├── AlertsTab.tsx       # Alertas navegador/som, diagnóstico servidor e parâmetros públicos
│   │   │   └── AdminsTab.tsx       # Gestão de e-mails Google autorizados
│   │   └── projects/               # Blocos compartilhados entre AdminProjectBuilder e ProjectRequestModal
│   │       ├── projectFormConstants.ts # Passos de briefing, FX_LABELS e opções de pacotes
│   │       ├── BriefingVisualSection.tsx # Formulário compartilhado da etapa Visual & Mídia
│   │       ├── BriefingScopeSection.tsx  # Formulário compartilhado da etapa Escopo & Observações
│   │       ├── ShareLinkControls.tsx     # Controles compartilhados do link revogável de homologação
│   │       └── StagingPreviewModal.tsx   # Modal desktop/mobile para homologação autenticada
│   ├── firebase/                   # Repositórios Firebase separados por domínio
│   │   ├── app.ts                  # Inicialização Firebase App/Auth/Firestore, testConnection e timestamps
│   │   ├── auth.ts                 # Login Google, verifyAdminAuthorization e tokens de sessão
│   │   ├── errors.ts               # Formatação amigável de erros de permissão/rede Firestore
│   │   ├── telemetryRepo.ts        # Gravação/leitura/exclusão de visitas e exclusões de telemetria
│   │   ├── messagesRepo.ts         # Mensagens de contato, threads ao vivo, config pública e admins
│   │   ├── projectsRepo.ts         # Briefing/subcoleções, provisionamento de pasta e links de homologação
│   │   └── client.ts               # Barrel de re-exportação compatível com imports legados
│   ├── preferences/
│   │   └── visitorPreferences.ts   # Normalização, cache localStorage por UID e ponte DOM __sitePrefs
│   └── projects/
│       ├── projectBriefing.ts      # Schema ProjectBriefing, presets das 8 profissões e gerador de Prompt
│       ├── previewGenerator.ts     # Gerador de Prévia Simulada HTML limpa (sem elementos exclusivos da AM)
│       ├── htmlUtils.ts            # Escape HTML/script JSON, sanitização de URL e links WhatsApp/telefone
│       ├── heroFxScript.ts         # Motor compartilhado de Canvas FX embutido na prévia/homologação
│       ├── stagingHydrator.ts      # Hidratação de homologação em clientes/ a partir do Firestore
│       └── stagingProvisioner.ts   # Provisionamento seguro de pastas/arquivos de homologação em clientes/
├── clientes/                       # Área temporária de Incubação na AM (staging + roteiro de emancipação)
│   ├── README.md                   # Regras da incubação temporária e checklist para novo projeto/GitHub
│   └── eng-marcelo-tavares/        # Piloto funcional de Engenheiro pronto para homologação e extração
│       ├── index.html              # Site limpo (sem módulos da AM, noindex, Canvas FX, contato WhatsApp)
│       ├── briefing.json           # Snapshot estruturado do briefing para auditoria/reprodução
│       ├── package.json            # Manifesto mínimo do projeto emancipado
│       └── README.md               # Roteiro de publicação independente e remoção na AM
└── tests/
    ├── analytics.test.ts           # Testes de métricas, filtros de coluna/data, autoexclusão, CSV e alertas
    ├── app.test.ts                 # Testes JSDOM de fluxo da vitrine, emblema 50%, no-WhatsApp e __sitePrefs
    ├── preferences.test.ts         # Testes de normalização, clamp e cache por UID das preferências
    ├── projects.test.ts            # Testes de presets (Engenheiro), sanitização, Prompt, Prévia e Incubação AM
    └── visualPreview.test.ts       # Testes do motor Canvas FX em prévia simulada, emblema e proteção srcDoc
```

---

## Scripts e Execução Local

**Pré-requisitos:** Node.js 22+ e npm.

```bash
# Instalar dependências
npm install

# Iniciar servidor Express + Vite na porta 3000
npm run dev

# Verificar tipagem TypeScript
npm run lint

# Validar regras de segurança do Firestore
npx eslint firestore.rules

# Executar todas as suítes de testes automatizados
npm test

# Gerar build de produção em dist/
npm run build
```

---

## Cobertura dos Testes Automatizados (`tests/`)

As **5 suítes** utilizam **Vitest** (com **JSDOM** para a camada pública, totalizando 60 testes) cobrindo:
1. **`tests/app.test.ts`:** *Welcome Gate*, integridade física das imagens em `public/`, desbloqueio por clique ou hash (`/#psicologo`), troca de profissão no menu superior e retorno à tela inicial, modo escuro/claro, menu de efeitos de fundo, simulação do formulário, meta tags Open Graph/Twitter e adaptação de `--obg`/`--oa`, cabeçalho responsivo `.nav-icons-only`, canvas `#wg-fx`/`#hero-fx`, captura de UTMs e limpeza de URL, ausência total de `wa.me`/WhatsApp público na vitrine, emblema central a `50%` sem controle provisório na capa e sincronização via `__sitePrefs` (incluindo parâmetros comerciais dinâmicos em `#quero-meu-site`).
2. **`tests/analytics.test.ts`:** normalização de origem (UTM, `fbclid`, `gclid`, referrer e acesso direto), detecção mobile/desktop, agregação de métricas e taxa de conversão, filtros por coluna/data com múltipla seleção e operador `!=`, autoexclusão por IP/`browserId`, exportação CSV com BOM UTF-8, sentinelas seguros (`disabled`, `off`, etc.), bloqueio SSRF em webhooks e formatação automática Discord/Slack.
3. **`tests/preferences.test.ts`:** clamp de opacidade (`0–100%`), validação de valores padrão, isolamento de cache em `localStorage` por `uid` do visitante e fallback seguro de valores corrompidos.
4. **`tests/projects.test.ts`:** preset completo de **Engenheiro** (`buildBriefingPreset`), sanitização segura de campos (`sanitizeProjectBriefing`), geração do prompt de produção estruturado (`buildProductionPromptText`), hidratação REST do Firestore e isolamento completo da **Prévia Simulada** (`buildClientPreviewHtml`) sem elementos exclusivos da AM.
5. **`tests/visualPreview.test.ts`:** execução do motor **Canvas FX** na prévia simulada em todos os modos sem recarregar a página (`__amUpdateHeroFx`), controle de emblema central e proteção `prepareSrcDocHtml` contra navegação indevida em âncoras `#`.

---

## Documentação Complementar e Aplicação Mestre (AM)

Este repositório atua como a **Aplicação Mestre (AM)** — além de servir como vitrine interativa pública, é a base de referência e ponto de partida para gerar os sites individuais de cada cliente:

- **[Guia para Possíveis Clientes (`docs/GUIA_PARA_CLIENTES.md`)](docs/GUIA_PARA_CLIENTES.md):** documento comercial explicando o que está incluído no modelo base, opções de endereço (`.ai.studio` gratuito vs. domínio próprio `.com.br`), prazos, modalidades de manutenção (avulsa ou mensal), observações éticas e possibilidades de expansão sob orçamento.
- **[Guia de Desenvolvedores e Arquitetura Modular (`docs/GUIA_DESENVOLVEDORES.md`)](docs/GUIA_DESENVOLVEDORES.md):** mapa de propriedade por pasta para desenvolvimento paralelo sem conflitos, catálogo de rotas Express, middlewares de autenticação, repositórios Firebase e convenção de commits.
- **[Registro de Commits e Entregas (`CHANGELOG.md`)](CHANGELOG.md):** controle versionado do que já foi enviado ao GitHub e do escopo pendente para o próximo commit.
- **[Plano de Modularização (`docs/PLANO_MODULARIZACAO.md`)](docs/PLANO_MODULARIZACAO.md):** histórico das 6 etapas executadas para isolar backend, dados e telas administrativas.
- **[Próxima Etapa Stitch UI (`docs/PROXIMA_ETAPA_STITCH.md`)](docs/PROXIMA_ETAPA_STITCH.md):** prompt pronto para o Google Stitch das 4 abas complementares do Painel Administrativo e guia de continuidade entre chats.
- **[Prompt de Produção para Agente (`docs/PROMPT_PRODUCAO_AGENTE.md`)](docs/PROMPT_PRODUCAO_AGENTE.md):** prompt estruturado para iniciar a produção do site real de um cliente a partir da AM, conduzindo primeiro a coleta dos dados reais e aplicando automaticamente as regras de limpeza completa dos módulos exclusivos da AM, conformidade ética por profissão, formulário funcional gratuito e crédito discreto no rodapé com link para a AM.

### Evoluções da Aplicação Mestre (AM) por Fases

- **Fase 1 — Entregue nesta versão:**
  - **Parâmetros comerciais configuráveis na AM:** prazo estimado de entrega, referência de manutenção avulsa e referência de acompanhamento mensal gerenciáveis no painel administrativo (`config_atendimento/publico`) e exibidos dinamicamente na seção `#quero-meu-site`;
  - **Login Google para visitantes com preferências em cache:** área **"Preferências e conta Google"** permitindo que visitantes autenticados ajustem opacidade do emblema da capa (`0–100%`), tema, efeito de fundo, tamanho de fonte, redução de movimento, profissão inicial e autopreenchimento de contato, salvos localmente em cache por UID;
  - **Briefing guiado do cliente e Portal de Solicitação (`ProjectRequestModal` + `solicitacoes_projeto`):** fluxo em 6 etapas acessível por **Preferências e conta Google** ou **Quero meu site** (`#solicitar-site`), com rascunho salvo no Firestore, sugestões automáticas por área, acompanhamento de etapas de entrega, alertas em segundo plano (`/api/alerts/project-request`) e etapa de revisão/aprovação de textos pelo cliente;
  - **Simulador e Construtor de Projetos no Admin (`AdminProjectBuilder`):** aba **"Projetos & Simulação"** sincronizada com a fila real do Firestore, criação manual do zero ou simulação imediata (como **Engenheiro** e todas as 8 profissões), gerando em tempo real **Prévia Simulada limpa**, **Prompt de Produção Pronto** e **JSON Estruturado**;
  - **Incubação temporária na AM (`clientes/<slug>/`) + Homologação privada e link revogável:** pasta isolada com piloto funcional de Engenheiro (`clientes/eng-marcelo-tavares/`), visualização autenticada exclusiva para o cliente dono e Admin (`/api/staging/:requestId/html`) e geração/pausa/rotação de link compartilhável opcional (`/homologacao/:shareToken`, zero PII e `noindex`) antes da emancipação para repositório GitHub próprio;
  - **Atendimento direto integrado sem exposição pública de WhatsApp:** protocolo em tempo real (`atendimentos`), triagem administrativa e alertas em segundo plano via servidor Express.
- **Fase 2 — Próximas evoluções planejadas:**
  - **Sincronização em nuvem das preferências de tema e envio de arquivos/fotos no briefing:** persistir também as preferências visuais do visitante no Firestore entre dispositivos e habilitar upload direto de foto profissional, logotipo e documentos de apoio no portal do cliente.
