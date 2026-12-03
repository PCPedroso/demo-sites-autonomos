# Esquema Sincronizado de Solicitação de Projeto (Cliente) e Simulação/Montagem (Admin)

Arquitetura integrada com duas interfaces espelhadas sobre um mesmo contrato de dados no Firestore: um assistente em etapas para o visitante autenticado com Google solicitar seu site (com rascunho em nuvem, sugestões automáticas e revisão de textos) e um módulo administrativo que carrega automaticamente pedidos reais ou permite preencher manualmente e simular projetos — como o de **Engenheiro** — gerando prévia visual do site limpo, prompt de produção pronto e JSON exportável.

---

## Decisões Confirmadas e Pontos Críticos de Revisão

> [!IMPORTANT]
> As escolhas abaixo refletem suas respostas de planejamento e estruturam todo o esquema antes de qualquer edição de código. Caso deseje ajustar algum detalhe de fluxo ou campo antes da execução, basta pedir revisão no plano.

- **Ponto de Acesso do Cliente (Confirmado)**: Novo modal dedicado (**Solicitar Meu Site**), acessível tanto de dentro do modal **Preferências e Conta Google** quanto pelos botões da seção **Quero meu site** (exigindo login Google apenas no fluxo de solicitação/rascunho, sem bloquear a vitrine pública).
- **Preenchimento Guiado com Rascunho e Sugestões (Confirmado)**: Formulário em **6 etapas guiadas** com salvamento de rascunho na nuvem por usuário, marcação opcional de *"preciso de ajuda da equipe para redigir"* por bloco e botão para autopreencher sugestões coerentes com a profissão escolhida.
- **Saídas da Tela Administrativa (Confirmado)**: Além da fila real, preenchimento manual e botão **Simular Engenheiro** (ou qualquer uma das 8 profissões), o painel administrativo gera simultaneamente **Prévia Simulada do Site Limpo**, **Prompt de Produção Pronto** (alinhado às regras de limpeza da Aplicação Mestre) e **Exportação JSON**.
- **Acompanhamento Híbrido Cliente–Admin (Confirmado)**: Linha do tempo de etapas visível ao cliente no próprio modal + disparo automático de alertas em segundo plano ao enviar/responder + estágio dedicado de **Aprovação de Conteúdo** (`aguardando_aprovacao`), onde o cliente revisa os textos refinados pelo Admin e pode aprovar ou pedir ajustes antes da produção final.
- **Detalhe Adicional Recomendado (Fotos sem Upload Pesado)**: Como documentos no Firestore possuem limite rígido de 1 MB e o plano gratuito não exige Storage separado, recomenda-se registrar no briefing apenas o **status das mídias** (`tenho pronta`, `enviar no atendimento`, `usar espaço reservado`) e URL opcional segura, evitando upload de imagens pesadas dentro do banco.

---

## 1. Visão Geral e Conceito Central

- **O que o Sistema Faz**: Unifica a captação de dados reais do cliente e a preparação técnica do projeto em um único modelo compartilhado. O cliente autenticado com Google preenche um briefing completo em etapas; o administrador recebe esse pedido já carregado no painel (ou cria manualmente / simula um **Engenheiro**) para revisar textos, ajustar identidade visual, validar uma prévia real sem elementos da vitrine e gerar o pacote final de produção.
- **Público-Alvo e Uso**:
  - **Visitante / Futuro Cliente**: Profissionais autônomos que querem contratar o site sem se perder em formulários gigantes de uma vez só, podendo salvar rascunho e acompanhar a entrega.
  - **Administrador / Desenvolvedor**: Responsável por simular modelos de referência (como Engenheiro/CREA), atender pedidos reais recebidos com os campos já populados e transformar o briefing aprovado em site definitivo com um clique.
- **Principal Ganho de Fluxo**: Elimina retrabalho de copiar informações soltas de mensagens informais para o roteiro de produção — a mesma estrutura preenchida pelo cliente alimenta diretamente a simulação visual e o prompt de geração do site final.

---

## 2. Experiência do Usuário e Design Visual

### Fluxo 1 — Tela do Cliente: Modal Dedicado "Solicitar Meu Site"

1. **Entrada e Autenticação**: O visitante clica em **Solicitar meu site / Iniciar briefing** na seção comercial ou no botão dedicado dentro de **Preferências e Conta Google**. Se ainda não estiver conectado, vê um resumo claro das 6 etapas e o botão **Entrar com conta Google**.
2. **Lista de Projetos & Rascunho Automático**: Ao entrar, se já houver um rascunho ou pedido enviado vinculado ao UID Google, o modal exibe um cabeçalho de resumo com o status atual na linha do tempo (`Rascunho`, `Enviado`, `Em análise`, `Aguardando sua aprovação`, `Em produção`, `Entregue`) e a opção de continuar o rascunho ou iniciar nova solicitação.
3. **Assistente em 6 Etapas Sincronizadas**:
   - **Etapa 1 — Área e Posicionamento**: Seleção da profissão base (8 modelos ou *Outra profissão* digitada), modo de atendimento (`Presencial`, `Online`, `Híbrido`) e cidade/UF. Botão contextual **Preencher sugestões da área** preenche exemplos editáveis sem sobrescrever o que o usuário já digitou.
   - **Etapa 2 — Identidade e Autoridade**: Nome profissional de exibição, nome curto para a barra superior, especialidade, conselho/registro profissional (com máscara orientativa como `CREA-PR`, `OAB`, `CRP`), apresentação "Sobre", 3 diferenciais e 3 indicadores numéricos da capa.
   - **Etapa 3 — Contato, Domínio e Redes**: WhatsApp oficial real do profissional, telefone, e-mail, endereço completo (ou apenas cidade), horários, redes sociais, escolha do endereço web (`.ai.studio` gratuito ou domínio próprio `.com.br`) e modo inicial do formulário (`WhatsApp formatado` ou `E-mail gratuito`).
   - **Etapa 4 — Conteúdo e Conformidade Ética**: Lista dinâmica de 4 a 6 serviços, 3 a 4 etapas de *Como funciona*, bloco de prova social com **aviso ético automático** (convertendo para *Bloco Ético Informativo* por padrão em Psicologia/Advocacia/Medicina ou se não houver depoimentos autorizados) e 3 a 5 perguntas de FAQ.
   - **Etapa 5 — Aparência e Mídias**: Preferência de tema inicial (`Escuro`, `Claro` ou alternância livre), cor de destaque (herda a paleta da área ou aceita código hex personalizado), estilo tipográfico (editorial serifado ou técnico geométrico), efeito de fundo da capa (`Híbrido`, `Constelação`, `Grade 3D`, `Aurora` ou estático), emblema central (`0–100%`, padrão `50%`) e status de foto profissional / imagem de compartilhamento.
   - **Etapa 6 — Escopo, Revisão e Envio**: Escolha do pacote de referência (`Essencial`, `Profissional`, `Completo`), marcação de extras sob orçamento (blog, agenda, páginas extras, GA4/Pixel), aceite do crédito discreto no rodapé, observações livres e botões **Salvar rascunho** (mantém privado do cliente) ou **Enviar solicitação para a equipe** (envia para a fila do Admin e dispara alertas).
4. **Etapa Pós-Envio — Revisão e Aprovação pelo Cliente**: Quando o administrador finaliza ajustes nos textos/configurações e altera o status para `aguardando_aprovacao`, o cliente vê um comparativo limpo dos dados refinados no seu modal e conta com duas ações claras: **Aprovar conteúdo para produção** ou **Solicitar ajuste** (com campo curto de observação).

### Fluxo 2 — Tela do Admin: Simulação, Edição Manual e Fila Real

1. **Abertura Inteligente da Nova Aba no Painel Administrativo**: Ao acessar a aba **Projetos & Simulação**, a interface exibe uma barra superior compacta com três modos de trabalho:
   - **Fila de Solicitações (Padrão)**: Carrega automaticamente os pedidos reais vindos do Firestore (selecionando o primeiro pedido pendente `enviado` ou `em_analise`, com estado vazio claro convidando a simular ou criar manualmente caso não haja pedidos).
   - **Novo Manual**: Abre a ficha canônica limpa para preenchimento manual imediato pelo administrador.
   - **Simular Projeto (Engenheiro e 8 Áreas)**: Botão de destaque **Simular Engenheiro** (e seletor rápido das demais 7 profissões) que popula todos os campos instantaneamente com dados realistas de Engenharia Civil (CREA-PR, laudos, ART NBR 16280, vistoria, paleta `#0369A1`), permitindo testar e ajustar tudo em tempo real.
2. **Área Dividida de Trabalho (Desktop 1440px e Responsiva)**:
   - **Coluna Principal — Editor Estruturado em Acordeão/Abas (Mesmas 6 Seções do Cliente)**: Permite editar qualquer campo manualmente, alternar status do fluxo (`rascunho` → `enviado` → `em_analise` → `aguardando_aprovacao` → `aprovado` → `em_producao` → `entregue`), registrar nota técnica para o cliente ao enviar para aprovação e preencher a URL definitiva ao entregar.
   - **Painel de Saída Sincronizada (3 Sub-abas de Resultado)**:
     - **Prévia Simulada**: Renderiza em quadro isolado uma versão ao vivo fiel do site definitivo do cliente — **já sem Welcome Gate, sem seletor de profissões, sem seção comercial da AM e com os dados preenchidos no editor** — com alternância Desktop/Mobile e Claro/Escuro.
     - **Prompt de Produção**: Gera em tempo real o documento completo pronto para copiar ou baixar, já combinando o questionário preenchido, a lista de limpeza obrigatória da Aplicação Mestre e as regras éticas da profissão escolhida.
     - **JSON Estruturado**: Exibe o payload normalizado com botões **Copiar JSON** e **Baixar .json** para registro ou automação.

### Identidade Visual, Tipografia e Regras de Layout

- **Continuidade Visual e Dual-Theme**: Mantém o sistema já consolidado do painel (`Plus Jakarta Sans` + `Fraunces` na prévia quando editorial, numerais `tabular-nums` em contadores, códigos de protocolo e limites de caracteres, com classes pareadas para modo claro e escuro via `@custom-variant dark`).
- **Disciplina Anti-Poluição**:
  - Superfícies planas de elevação única com bordas sutis de `1px` (`border-slate-200 dark:border-slate-800`), sem caixas aninhadas dentro de outras caixas e sem barras laterais coloridas grossas.
  - Metadados de pedido (data, profissão, modo de origem, protocolo) exibidos como texto limpo separado por `·`, usando botões segmentados apenas para filtros e trocas de aba interativas.
  - Estados completos obrigatórios em ambas as telas: estado de carregamento tipo esqueleto, estado vazio orientativo com ação primária clara e confirmação visual discreta ao salvar rascunho, enviar, aprovar ou copiar prompt.

---

## 3. Principais Decisões de Produto e Detalhes Mapeados

- **Decisão 1 — Esquema Único Compartilhado (Single Source of Truth)**
  - *Abordagem Escolhida*: Definir uma interface canônica `ProjectBriefing` que representa exatamente a interseção entre o questionário de produção, os campos dinâmicos do site modelo (capa, sobre, serviços, etapas, depoimentos/bloco ético, FAQ, contato) e as preferências visuais.
  - *Por quê*: Garante que o que o administrador preenche manualmente na simulação de Engenheiro seja 100% idêntico ao que um cliente real preenche após logar com Google, sem conversões frágeis nem campos faltantes.
  - *Alternativa Descartada*: Ter um formulário simples para cliente e outro modelo isolado para admin exigiria tradução manual e duplicaria manutenção.

- **Decisão 2 — Detalhes Frequentemente Esquecidos Incorporados ao Esquema**
  - **Conformidade Ética Automática**: Campo `proofSectionMode` (`depoimentos` vs `bloco_etico`) com sugestão automática conforme o conselho profissional, evitando promessas vedadas por CRP/CFM/OAB ou depoimentos inventados.
  - **Sinalizadores de "Preciso de Ajuda para Redigir"**: Matriz leve `needsCopyHelp` por seção (`about`, `services`, `faq`, `howItWorks`), para que o cliente não trave no formulário por falta de texto pronto e o Admin veja na hora quais blocos precisa redigir na geração do prompt.
  - **Destino do Formulário & Domínio Real**: Campos explícitos para escolha do endereço (`.ai.studio` vs domínio próprio), crédito no rodapé e método gratuito inicial do formulário do site do cliente (`WhatsApp formatado` ou `E-mail gratuito`).
  - **Separação Segura entre Simulação e Pedidos Reais**: Campo `originMode` (`solicitacao_cliente`, `manual_admin`, `simulacao_admin`) permite salvar simulações como referência sem misturá-las às solicitações de clientes reais nem disparar alertas externos indesejados durante testes.

- **Decisão 3 — Persistência e Segurança no Firestore (`solicitacoes_projeto`)**
  - *Abordagem Escolhida*: Nova coleção protegida por dono autenticado (`ownerUid == request.auth.uid` com `email_verified == true`) e administradores autorizados (`isAdmin()`).
  - *Por quê*: Briefings contêm dados pessoais reais (WhatsApp, telefone, e-mail, endereço profissional); isolar leitura e listagem por dono + Admin protege a privacidade (LGPD) desde a regra do banco.
  - *Alternativa Descartada*: Salvar apenas no `localStorage` impediria o carregamento automático dos pedidos reais na tela do Admin e quebraria a etapa de revisão/aprovação entre dois usuários.

- **Decisão 4 — Alertas e Segurança de Entrada**
  - *Abordagem Escolhida*: Reaproveitar a infraestrutura existente de alertas do servidor Express (Webhook/Discord, Telegram, Resend) com um evento dedicado quando o status muda de `rascunho` para `enviado` ou quando o cliente conclui a revisão (`aprovado` / `ajuste_solicitado`), protegido por verificação de ID Token do Firebase e sanitização estrita.
  - *Por quê*: Aproveita os canais já testados pelo usuário sem criar dependência de credenciais novas nem expor segredos no navegador.

---

## 4. Arquitetura Técnica e Estratégia de Dados *(Referência Técnica)*

### Diagrama de Arquitetura e Fluxo Sincronizado

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                     CAMADA PÚBLICA & PONTOS DE ENTRADA                       │
│  Seção #quero-meu-site ──┐                                                   │
│  Modal Preferências    ──┼──▶ Modal Cliente: Solicitar Meu Site              │
│  Botão Cadeado #admin  ──┼──▶ Portal Admin ─▶ Aba Projetos & Simulação       │
└──────────────────────────┴───────────────────────────────────────────────────┘
                                      │
          ┌───────────────────────────┴───────────────────────────┐
          ▼                                                       ▼
┌────────────────────────────────────┐        ┌────────────────────────────────┐
│   TELA DO CLIENTE (Google Auth)    │        │  TELA DO ADMIN (Allowlist)     │
│  • 6 Etapas Guiadas + Sugestões    │        │  • Fila Real (auto-carregada)  │
│  • Salvar Rascunho / Enviar        │        │  • Modo Manual + Simular Eng.  │
│  • Linha do Tempo + Aprovar Textos │        │  • Editor 6 Seções + Status    │
└─────────────────┬──────────────────┘        └──────────────┬─────────────────┘
                  │                                          │
                  │    Esquema Canônico (ProjectBriefing)    │
                  └────────────────────┬─────────────────────┘
                                       ▼
          ┌─────────────────────────────────────────────────────────┐
          │         PERSISTÊNCIA & REGRAS FIRESTORE                 │
          │  Coleção: solicitacoes_projeto/{requestId}              │
          │  • Leitura/Lista: ownerUid == auth.uid OR isAdmin()     │
          │  • Cliente: edita rascunho; aprova/revisa quando liberado│
          │  • Admin: revisão completa, simulação e entrega final   │
          └────────────────────┬──────────────────────────┬─────────┘
                               │                          │
        ┌──────────────────────▼────────┐      ┌──────────▼────────────────────┐
        │   SERVIDOR EXPRESS (/api)     │      │   GERADORES CLIENT-SIDE (Admin)│
        │  • Notifica ao Enviar/Aprovar │      │  1. Prévia HTML Isolada       │
        │  • Valida Firebase ID Token   │      │  2. Prompt de Produção (.md)  │
        │  • Telegram / Discord / Resend│      │  3. Payload Canônico (.json)  │
        └───────────────────────────────┘      └───────────────────────────────┘
```

### Modelo de Dados Canônico (`ProjectBriefing`) e Coleção Firestore

- **Coleção Firestore**: `solicitacoes_projeto/{requestId}` (ID validado por regex seguro e limites rígidos de tamanho em todas as strings e arrays no `firebase-blueprint.json` e `firestore.rules`, conforme os Oito Pilares de segurança).
- **Blocos Principais do Documento**:
  - **Metadados de Controle e Fluxo**: `requestCode` (ex.: `PRJ-4821`), `ownerUid`, `ownerEmail`, `ownerName`, `originMode` (`solicitacao_cliente` | `manual_admin` | `simulacao_admin`), `status` (`rascunho` | `enviado` | `em_analise` | `aguardando_aprovacao` | `aprovado` | `em_producao` | `entregue` | `arquivado`), `createdAt`, `updatedAt`, `submittedAt`, `approvedAt`, `deliveredUrl`, `adminReviewNote`, `clientRevisionNote`.
  - **Bloco 1 — Área e Posicionamento**: `professionKey` (uma das 8 chaves ou `outro`), `customProfessionLabel`, `serviceModality` (`presencial` | `online` | `hibrido`), `cityState`.
  - **Bloco 2 — Identidade e Autoridade**: `displayName`, `shortBrand`, `specialtyHeadline`, `councilCode`, `councilSummary`, `heroTitle`, `heroSubtitle`, `statIndicators` (lista limitada a 3 itens: valor, unidade/prefixo, rótulo), `aboutTitle`, `aboutBio`, `aboutHighlights` (até 3 itens).
  - **Bloco 3 — Contato, Domínio e Redes**: `whatsappNumber`, `whatsappPrefill`, `phoneNumber`, `contactEmail`, `fullAddress`, `hideExactAddress`, `serviceHours`, `instagramUrl`, `linkedinUrl`, `otherSocialUrl`, `domainPreference` (`ai_studio_gratuito` | `dominio_proprio`), `desiredDomain`, `formBehavior` (`whatsapp_formatado` | `email_gratuito` | `outro`).
  - **Bloco 4 — Conteúdo da Página**: `servicesIntro`, `services` (lista limitada de 1 a 6 itens com ícone, título e descrição), `steps` (lista de 3 a 4 etapas), `proofSectionMode` (`depoimentos` | `bloco_etico`), `testimonials` (até 3 itens), `ethicalBlockTitle`, `ethicalItems` (até 3 itens), `faqs` (até 5 pares pergunta/resposta), `needsCopyHelp` (mapa booleano por seção).
  - **Bloco 5 — Visual e Mídia**: `initialColorMode` (`dark` | `light`), `allowThemeToggle`, `accentColorHex`, `fontStyle` (`editorial_serif` | `tecnica_sans`), `heroFxMode` (`hibrido` | `constelacao` | `grade3d` | `aurora` | `estatico`), `showHeroEmblem`, `emblemOpacity` (`0–100`), `photoStatus` (`tenho_pronta` | `enviar_no_atendimento` | `preciso_orientacao`), `photoUrl`.
  - **Bloco 6 — Escopo Contratado**: `packageInterest` (`essencial` | `profissional` | `completo`), `extraFeatures` (lista limitada de identificadores de extras), `acceptFooterCredit`, `additionalNotes`.

### Mapeamento de Componentes Interativos e Regras de Estado

1. **Gerador de Presets & Sugestões (`buildBriefingPreset`)**: Converte qualquer uma das 8 profissões da Aplicação Mestre (com destaque imediato para **Engenheiro**) em um objeto `ProjectBriefing` válido e completo, usado tanto pelo botão *"Preencher sugestão"* do cliente quanto pelo botão *"Simular Engenheiro"* do Admin.
2. **Motor de Geradores Administrativos**:
   - **Compilador de Prévia HTML (`buildClientPreviewHtml`)**: Gera em memória um documento HTML autônomo fiel ao design system do projeto, aplicando as cores, tipografia, emblema, modo claro/escuro, serviços, etapas, bloco ético ou depoimentos, FAQ e contato direto do cliente — removendo integralmente qualquer elemento exclusivo da Aplicação Mestre para inspeção realista no iframe `srcDoc` (com `sandbox="allow-scripts"` sem acesso privilegiado).
   - **Compilador de Prompt (`buildProductionPromptText`)**: Formata todos os campos preenchidos/revisados em um prompt estruturado pronto para colar em um novo projeto de cliente, já incorporando as diretrizes obrigatórias de limpeza, ética profissional e SEO.
3. **Regras de Segurança Sincronizadas (`firestore.rules`)**:
   - Criação exigindo `isVerifiedUser()`, `ownerUid == request.auth.uid`, timestamps validados via `request.time`, limites `.size()` em todos os textos e arrays, e bloqueio de estados administrativos na criação por visitante.
   - Atualização em duas camadas (Tier 1 `isAdmin()` completo; Tier 2 `isOwner()` restrito a edição enquanto `rascunho` ou envio `rascunho -> enviado`, além da ação específica de revisão quando em `aguardando_aprovacao` usando `affectedKeys().hasOnly(...)`).
   - Imutabilidade garantida de `ownerUid` e `createdAt`, além de travamento terminal quando `entregue` para evitar alterações acidentais do cliente após entrega.
4. **Endpoints de Notificação (`server.ts`)**: Nova rota autenticada via Bearer Firebase ID Token para disparar resumo de solicitação enviada ou revisão concluída pelo cliente nos canais já ativos (Discord/Slack, Telegram, Resend), respeitando rate limit e validação de esquema.
