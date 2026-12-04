# Próxima Etapa de UI (Google Stitch) — Abas Complementares do Painel Administrativo

Este documento registra o **prompt oficial enviado ao Google Stitch** e o **roteiro de retomada em um novo chat**, garantindo continuidade completa sem perda de contexto entre sessões ou agentes.

---

## 1. Contexto Atual Antes da Implementação

- **O que já está pronto e validado:**
  - Aba **Visão Geral** (`src/components/admin/OverviewTab.tsx`) e cabeçalho/navegação de `AdminDashboard.tsx` já alinhados ao design system da primeira entrega do Stitch (`public/assets/aistudio/Painel_Administrativo_01_7d2c154f.html`).
  - Arquitetura 100% modularizada (`docs/PLANO_MODULARIZACAO.md` concluído), com abas isoladas em `src/components/admin/` e componentes compartilhados em `src/components/projects/`.
- **Objetivo desta próxima etapa:**
  - Elevar o nível visual, hierarquia de leitura e ergonomia das **4 abas restantes do Painel Administrativo**, mantendo o mesmo padrão do Stitch e da Aplicação Mestre:
    1. **Projetos & Simulação** (`src/components/AdminProjectBuilder.tsx` + `src/components/projects/*`)
    2. **Atendimentos** (`src/components/admin/MessagesTab.tsx`)
    3. **Alertas & Atendimento Público** (`src/components/admin/AlertsTab.tsx`)
    4. **Admins Autorizados** (`src/components/admin/AdminsTab.tsx`)

---

## 2. Prompt para Colar no Google Stitch

```text
Você é um Product Designer Sênior especialista em SaaS B2B e interfaces administrativas de alta densidade e baixa fadiga visual.

Preciso que você crie a continuação visual do nosso **Painel Administrativo** (já iniciado na tela "Visão Geral") desenhando agora as **4 abas complementares** do mesmo sistema, em **Português-BR**, respeitando rigorosamente o mesmo Design System, tokens e estrutura de navegação já estabelecidos.

### Design System Obrigatório (Manter 100% fiel à tela "Visão Geral")
- **Tema padrão (Dark Mode):**
  - Fundo principal (`surface`): `#0B1120`
  - Cards e containers (`surface-container`): `#131C31` com borda sutil `#1E293B`
  - Superfície elevada / botões secundários / controles segmentados (`surface-container-high`): `#1A2540`
  - Fundo interno de inputs e listas (`surface-container-low`): `#0F172A` / `#080D1A`
  - Cor primária de ação e destaque (`primary`): `#10B981` (Emerald) com texto `#002113`
  - Cor secundária (`secondary`): `#38BDF8` (Sky), aviso (`warning`): `#F59E0B` (Amber), erro (`error`): `#EF4444`
  - Textos: `#F1F5F9` (principal) e `#94A3B8` (secundário/labels)
- **Tipografia:** `"Plus Jakarta Sans"` para títulos/UI e `"Geist Mono"` com `tabular-nums` para protocolos, códigos de projeto, horários e JSON/Prompt.
- **Cabeçalho Fixo Compartilhado (manter idêntico no topo):**
  - Botão `"← Voltar ao site"`, título `"Painel Administrativo"` + e-mail do admin abaixo, controle de período (`Hoje | 7 dias | 30 dias | Tudo`), botão `"Exportar Acessos CSV"`, botão refresh e `"Sair"`.
  - Barra de 5 abas logo abaixo:
    `Visão Geral` | `Projetos & Simulação` | `Atendimentos` (com badge de pendentes) | `Alertas & Atendimento Público` | `Admins Autorizados`

---

### Gere o layout completo (Desktop 1200px+ e responsivo Mobile) cobrindo estas 4 abas:

#### Aba 2: `Projetos & Simulação` (com badge de clientes aguardando ação)
1. **Card Superior — Barra de Ações & Fila de Solicitações:**
   - Título: *"Solicitações Reais, Preenchimento Manual e Simulação"* + subtítulo curto.
   - Botões de ação à direita: botão primário `"Simular Engenheiro"`, select `"Simular outra área..."` e botão secundário `"Novo Manual"`.
   - Abaixo, fila horizontal/wrap de chips/cards clicáveis dos projetos salvos no Firestore (ex.: `PRJ-4821 · Dra. Beatriz Vasconcelos · Aguardando aprovação`, `SIM-1094 · Eng. Marcelo Tavares · Rascunho`), destacando claramente o item selecionado e diferenciando solicitações reais de cliente das simulações.
2. **Workspace Split em 2 colunas (6/6 no desktop, empilhado no mobile):**
   - **Coluna Esquerda — Editor de Briefing:**
     - Faixa de metadados do registro (`PRJ-4821 · Solicitação de cliente · cliente@email.com`) + select de Status (`Rascunho`, `Enviado`, `Em análise`, `Aguardando aprovação`, `Aprovado`, `Em produção`, `Entregue`, `Arquivado`).
     - Inputs de `"Nota para o cliente (visível na aprovação)"` e `"URL publicada (quando entregue)"`.
     - Subcard dedicado **"Incubação na AM (`clientes/<slug>/`)"**: input mono da pasta (`eng-marcelo-tavares`), atalhos `"Gerar do nome"` e `"Vincular piloto"`, botão ícone de abrir homologação real em modal e controles de **"Link compartilhável com terceiros (noindex)"** (status Ativo/Pausado, input readonly com botão Copiar, Pausar/Reativar acesso e Gerar novo token).
     - Navegador segmentado de **6 etapas**: `1. Área` | `2. Identidade` | `3. Contato` | `4. Conteúdo` | `5. Visual` | `6. Escopo`, exibindo os campos da etapa ativa de forma limpa e organizada (sem excesso de poluição visual).
     - Rodapé fixo da coluna com botões `"Atualizar registro"`, `"Duplicar como novo"`, `"Liberar para aprovação do cliente"` e `"Excluir"`.
   - **Coluna Direita — Saídas Sincronizadas:**
     - Abas segmentadas: `Prévia Simulada` | `Prompt Pronto` | `JSON`, com seletor de viewport `Desktop / Celular` (quando em Prévia) ou `Copiar / Baixar` (quando em Prompt/JSON).
     - Área de visualização em moldura limpa simulando o site final isolado do cliente.

#### Aba 3: `Atendimentos`
Layout Master-Detail em 2 colunas (Lista à esquerda ~40%, Detalhe + Chat à direita ~60%):
1. **Coluna Esquerda — Caixa de Entrada:**
   - Campo de busca (`Nome, telefone, protocolo, profissão...`), filtro segmentado de status (`Todas`, `Novas`, `Em atendimento`, `Respondidas`, `Arquivadas`) e botão `"Exportar CSV"`.
   - Lista de cards de atendimento mostrando: Protocolo em mono (`ATD-4821`), badge de status colorido, nome do lead, profissão/origem, prévia de 1–2 linhas da mensagem e data/hora.
2. **Coluna Direita — Atendimento e Conversa ao Vivo:**
   - Cabeçalho com nome, protocolo, telefone, e-mail, origem do link, dispositivo, pacote de interesse, canal preferido e melhor horário.
   - Seletor rápido de status (`Nova`, `Em atendimento`, `Respondida`, `Arquivada`) + botão discreto de excluir.
   - Bloco **"Nota interna da equipe"** (textarea + botão salvar nota).
   - **Thread de conversa ao vivo pelo protocolo (`atendimentos`)**: balões diferenciando mensagens do `Visitante` (à esquerda) e da `Equipe` (à direita em destaque Emerald), mais campo de resposta e botão `"Enviar resposta ao cliente"`.

#### Aba 4: `Alertas & Atendimento Público`
Layout organizado em 2 colunas ou blocos bem definidos:
1. **Bloco 1 — Alertas Locais no Navegador & Diagnóstico do Servidor:**
   - Toggles claros para **Notificações do navegador** (com status de permissão) e **Alerta sonoro (Chime)** ao chegar novo contato.
   - Painel **"Canais em Segundo Plano no Servidor"** listando cada provedor (`Webhook automático`, `WhatsApp silencioso`, `WhatsApp Cloud API`, `Bot Telegram`, `E-mail transacional Resend`) com badge de status (`Ativo` / `Inativo`), resumo técnico de configuração e botão individual `"Testar canal"` + botão `"Testar todos os canais ativos"`, além de área compacta para resultado do último teste.
2. **Bloco 2 — Parâmetros Públicos do Atendimento e Seção Comercial (`#quero-meu-site`):**
   - Switch para **Atendimento direto no site ativo/pausado**.
   - Campos de texto organizados para: *Título de boas-vindas*, *Descrição curta*, *Prazo de retorno (SLA)* e *Horário de atendimento*.
   - Subseção destacada **"Parâmetros Comerciais Exibidos na Vitrine (`#quero-meu-site`)"**: *Prazo estimado de entrega*, *Referência de manutenção avulsa* e *Referência de plano mensal*, com botão primário `"Salvar configurações públicas"`.

#### Aba 5: `Admins Autorizados`
Layout em 2 colunas (2/3 lista + 1/3 formulário):
1. **Lista de Contas Google Autorizadas:**
   - Itens com e-mail, rótulo/função (`Principal protegido`, `Acesso ativo`, `Acesso pausado`), badge de proteção para o admin principal e botões `"Pausar / Reativar"` + `"Remover"` para contas secundárias.
2. **Card Lateral — Autorizar Novo E-mail Google:**
   - Inputs `"E-mail Google"` e `"Identificação (opcional)"`, botão primário `"Autorizar e-mail"` e nota discreta de segurança no rodapé do card.

### Regras de Qualidade Visual
- Use HTML único navegável (com JavaScript leve para alternar entre as 4 abas no preview do Stitch, se útil) utilizando Tailwind CSS CDN + Lucide Icons, igual ao arquivo `Painel_Administrativo_01`.
- Evite excesso de pills/badges decorativos: use indicadores de status discretos e alinhados, bom respiro entre cards, contraste alto e alinhamento rigoroso de inputs e botões.
```

---

## 3. Como Proceder no Novo Chat (Roteiro para o Usuário)

Quando você receber o código HTML gerado pelo Google Stitch:

1. **Salve ou anexe o HTML** diretamente no novo chat (como fez em `Painel_Administrativo_01_7d2c154f.html`).
2. **Cole uma instrução curta de abertura no novo chat**, por exemplo:
   > *"Leia primeiro `docs/PROXIMA_ETAPA_STITCH.md`, `docs/GUIA_DESENVOLVEDORES.md` e `CHANGELOG.md` para retomar o contexto completo. Em anexo está o retorno do Google Stitch para as 4 abas restantes do Painel Administrativo. Aplique esse layout de forma modular mantendo suporte a tema claro/escuro, todos os IDs existentes e 100% de compatibilidade com os testes e o Firestore."*
3. **Se preferir aplicar uma aba por vez** (recomendado para commits limpos no GitHub):
   - Peça primeiro **Atendimentos** (`MessagesTab.tsx`) + **Admins Autorizados** (`AdminsTab.tsx`), faça o push para o GitHub;
   - Depois **Alertas & Atendimento Público** (`AlertsTab.tsx`), faça o push;
   - Por último **Projetos & Simulação** (`AdminProjectBuilder.tsx` + `src/components/projects/*`), faça o push.

### Checklist Obrigatório para o Agente do Novo Chat
- Preservar os seletores e IDs usados nos fluxos/testes (ex.: `#admin-simulate-engineer-btn`, `#admin-new-manual-project-btn`, `#admin-save-project-btn`, `#admin-open-staging-btn`, `#admin-create-share-btn`, `#admin-generated-prompt`, `#admin-generated-json`, `#admin-staging-preview-overlay`, `#admin-email-input`).
- Manter suporte completo a **Light Mode (`slate-*`) e Dark Mode (`dark:bg-[#0B1120]`, `dark:bg-[#131C31]`, etc.)**, evitando travar apenas em tema escuro.
- Editar apenas os componentes isolados em `src/components/admin/`, `src/components/projects/` e `AdminProjectBuilder.tsx`, sem duplicar helpers de `adminUtils.tsx`, `src/firebase/errors.ts` ou `src/firebase/*`.
- Ao final de cada etapa, atualizar a seção `[Em andamento — Próximo commit]` do `CHANGELOG.md` e validar com `npm test`, `npm run lint` e `npm run build`.
