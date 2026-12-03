# Plano de Implementação: Login com Google, Painel Administrativo e Análise de Acessos

Este plano define a arquitetura e a experiência da nova **Área Administrativa** do site, com entrada simples via **Conta Google**, controle de permissão por lista de e-mails autorizados, painel de métricas de acesso em tempo real, caixa de mensagens recebidas pelo formulário e exportação de relatórios em CSV — mantendo o carregamento ultrarrápido da demonstração pública no 4G.

---

> [!IMPORTANT]
> **Decisões Confirmadas & Ponto de Atenção antes de Iniciar**
>
> - **Acesso e Visibilidade**: Opção de login visível para todos no site (acessível via ícone/link discreto e rota `#admin`), mas o painel administrativo completo só é carregado e exibido para e-mails presentes na lista de autorizados.
> - **Métricas Iniciais**: Visitas totais e por dia, comparativo das profissões mais acessadas, proporção Celular vs. Computador e origem do link (redes sociais, busca ou acesso direto).
> - **Ferramentas Iniciais**: Caixa de mensagens enviadas pelo formulário de contato e exportação de relatório de acessos em CSV.
> - **Confirmação necessária dos e-mails iniciais**: Antes da execução, confirme quais endereços Google devem começar autorizados na lista (por exemplo, `pclpmarketing@gmail.com` e `pclpedroso@gmail.com`) — você poderá adicionar ou remover outros depois pelo próprio painel.
> - **Provisionamento Seguro**: Ao aprovar este plano, será exibida a etapa de confirmação para habilitar o **Firebase (Autenticação Google + Banco Firestore)** no projeto.

---

## 1. Visão Geral, Conceito e Sugestões de Evolução

### Propósito e Públicos
- **Visitantes e Potenciais Clientes (Profissionais Autônomos)**: Continuam navegando exatamente como hoje pela tela inicial (`Constelação`) e pelas 8 profissões sem perceber peso extra, login obrigatório ou distrações. O registro de visita e origem ocorre de forma silenciosa e anônima em segundo plano.
- **Administrador(es) Autorizado(s)**: Ao clicar no acesso administrativo e entrar com uma conta Google autorizada, visualizam o painel completo com métricas de audiência, interesse por profissão, mensagens recebidas e exportação de dados.

### Sugestões Estratégicas para esta 1ª Versão (e Próximos Passos)
Como o objetivo é criar uma base simples e útil desde o primeiro dia, recomendamos a seguinte divisão:

1. **Incluir já na V1 (alto impacto e baixa complexidade)**:
   - **Captura inteligente de origem antes da limpeza da URL**: O site atualmente remove parâmetros como `?v=2`, `?utm_source=...` ou `?fbclid=` logo ao abrir para manter o link limpo. Vamos capturar a origem (`Instagram`, `Facebook`, `WhatsApp`, `Google`, `Direto` ou parâmetros UTM) *milissegundos antes* dessa limpeza automática, garantindo dados reais sem perder o visual limpo na barra de endereços.
   - **Gestão da lista de e-mails autorizados no próprio painel**: Além da lista inicial pré-configurada, o administrador principal poderá autorizar ou revogar outros e-mails Google em uma aba de configurações simples, sem precisar mexer em código.
   - **Registro automático de troca de profissão**: Saber tanto qual profissão o visitante escolheu na tela inicial quanto quais outras profissões ele explorou no menu do topo.
   - **Mensagens reais no formulário com triagem de status**: Diferenciar ou registrar as mensagens enviadas no formulário de contato diretamente na caixa de entrada do painel com status (`Novo`, `Respondido`, `Arquivado`), mantendo o aviso de LGPD claro para o visitante.

2. **Sugestões para evoluir na V1.1 (após os primeiros dias de uso)**:
   - **Taxa de intenção de compra (Cliques no WhatsApp)**: Medir quantos visitantes clicaram em *"Falar comigo no WhatsApp"* ou *"Quero meu site"* por profissão, descobrindo qual nicho converte melhor.
   - **Gerador de Links para Redes Sociais (UTM)**: Uma mini ferramenta dentro do painel para você gerar links prontos (ex.: para bio do Instagram, anúncio ou mensagem de WhatsApp) e acompanhar exatamente qual post trouxe cada visita.
   - **Resumo semanal e comparativo de período**: Comparação percentual automática (ex.: esta semana vs. semana anterior).

---

## 2. Experiência do Usuário e Design Visual

O painel administrativo seguirá a mesma identidade visual refinada do site (suporte completo aos modos **Claro e Escuro**, tipografia *Fraunces* nos títulos + *Plus Jakarta Sans* na interface e numerais tabulares alinhados nos gráficos e tabelas), evitando excesso de cartões empilhados ou badges coloridas desnecessárias.

### Fluxo de Entrada e Estados de Acesso
- **Botão de Acesso Discreto e Visível**: Um controle discreto no cabeçalho/rodapé com ícone de cadeado/conta e acesso direto pela rota `#admin`, respeitando a regra de responsividade do menu no topo (sem quebrar o nome do profissional ao redimensionar a janela).
- **Modal / Tela de Login com Google**: Tela limpa com um único botão principal *"Entrar com conta Google"* (via janela popup oficial do Google, compatível com navegadores e visualização integrada) e botão *"Voltar ao site"*.
- **Estado de Acesso Restrito**: Caso alguém entre com uma conta Google que não esteja na lista de autorizados, exibirá uma tela amigável informando *"Esta conta não tem permissão administrativa"* com botão para trocar de conta Google ou retornar à demonstração.

### Estrutura do Painel Administrativo
Quando autenticado e autorizado, o painel exibe uma barra superior limpa com título, seletor de período (`Hoje`, `7 dias`, `30 dias`, `Tudo`), botão **`Exportar CSV`**, botão **`Atualizar`** e **`Sair`**, além de abas funcionais:

1. **Visão Geral (Analytics)**:
   - **4 Indicadores Principais**: Total de Visitas no período, Visitas Hoje, Proporção Mobile vs. Desktop (%) e Total de Mensagens Novas.
   - **Visitas por Dia**: Gráfico limpo de barras verticais com valores exatos ao passar o mouse ou tocar em cada dia.
   - **Profissões Mais Acessadas (Comparativo)**: Lista ranqueada das 8 profissões com barras proporcionais, quantidade absoluta e percentual de participação (ex.: *Advogado 32%*, *Psicólogo 24%*...).
   - **Dispositivos e Origem do Link**: Dois blocos lado a lado mostrando *Celular vs. Computador* e a distribuição por canal de origem (*Instagram/Facebook*, *WhatsApp*, *Google*, *Acesso Direto*, *Outros*).

2. **Mensagens Recebidas**:
   - Lista organizada com busca rápida e filtro por status (`Todas`, `Novas`, `Respondidas`).
   - Exibe nome, telefone/WhatsApp (com link rápido para abrir conversa no WhatsApp), e-mail, profissão que o visitante estava visualizando no momento do envio, mensagem completa, data/hora e ações para marcar como respondida ou excluir.

3. **E-mails Autorizados**:
   - Exibe os e-mails com permissão ativa e permite adicionar um novo endereço Google ou remover acessos secundários com segurança.

---

## 3. Decisões Principais de Produto e Trade-offs

- **Firebase Auth (Google Popup) + Cloud Firestore vs. Servidor Próprio**:
  - *Escolha*: Utilizar Firebase Auth com login Google via popup e Firestore como banco de dados gerenciado.
  - *Por quê*: Elimina criação e manutenção de senhas, sessões manuais e banco de servidor dedicado, além de funcionar de forma nativa e segura dentro do ambiente de publicação.
- **Carregamento Sob Demanda (Performance 4G)**:
  - *Escolha*: O código completo do painel administrativo e as bibliotecas visuais de administração são carregados apenas quando o usuário acessa `#admin` ou clica para entrar.
  - *Por quê*: O visitante comum que abre o link pelas redes sociais continua baixando uma página levíssima, preservando o argumento principal de venda do site (*"abre quase instantaneamente até no 4G"*).
- **Coleta de Origem Antes da Limpeza da URL + Proteção da Rota `#admin`**:
  - *Escolha*: O script inicial da página lerá `document.referrer` e parâmetros de rastreamento (`utm_source`, `fbclid`, `v`, etc.) e salvará em memória antes de limpar a barra de endereços, além de reconhecer `#admin` como âncora válida para não removê-la ao abrir diretamente.
  - *Por quê*: Garante que compartilhamentos limpos (sem `?v=2` visível) e estatísticas de origem coexistam sem conflito.
- **Segurança Baseada em Regras no Banco (Zero-Trust)**:
  - *Escolha*: Visitantes anônimos têm permissão **apenas de envio (escrita restrita e validada)** para registrar uma visita ou enviar uma mensagem de contato, sem poder ler dados de outros usuários. Apenas usuários com e-mail verificado pelo Google e cadastrado na coleção de administradores autorizados podem ler métricas, listar mensagens ou gerenciar acessos.
  - *Trade-off*: Requer configuração inicial das regras de segurança no Firestore (feita automaticamente na etapa de implementação).
- **Privacidade (LGPD) e Deduplicação de Visitas**:
  - *Escolha*: Não armazenamos IP nem dados pessoais nas métricas de acesso (apenas tipo de dispositivo, origem resumida, profissão escolhida e data), usando um identificador de sessão temporário no navegador para evitar inflar contagens com recarregamentos acidentais em sequência.

---

## 4. Arquitetura Técnica e Estratégia de Dados

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    VISITANTE (Demonstração Pública)                     │
│                                                                         │
│  1. Pré-renderização (<head>):                                          │
│     • Captura referrer + UTMs/parâmetros sociais em memória             │
│     • Limpa caracteres após "/" mantendo "#admin" e profissões válidos  │
│  2. Navegação leve (Tela Inicial + 8 Profissões + Formulário Contato)   │
│     • Envia evento assíncrono de visita / troca de profissão            │
│     • Envia mensagem do formulário com validação de campos              │
└───────────────────────────────┬───────────────────┬─────────────────────┘
                                │                   │
                     (Escrita validada)      (Apenas ao abrir #admin)
                                ▼                   ▼
┌────────────────────────────────────────┐   ┌────────────────────────────┐
│            CLOUD FIRESTORE             │   │       FIREBASE AUTH        │
│                                        │   │  (Login Google via Popup)  │
│  • visitas_pagina                      │   └─────────────┬──────────────┘
│    (data, dia_iso, profissao, origem,  │                 │
│     dispositivo, navegador_sessao)     │                 ▼
│                                        │   ┌────────────────────────────┐
│  • mensagens_contato                   │◄──┤  PAINEL ADMIN (Lazy-load)  │
│    (nome, telefone, email, mensagem,   │   │                            │
│     profissao_ativa, status, data)     │   │ • Valida email na allowlist│
│                                        │   │ • Gráficos & Comparativos  │
│  • admins_autorizados (id = email)     │   │ • Caixa de Mensagens       │
│    (email, adicionado_em, ativo)       │   │ • Exportação CSV (UTF-8)   │
└────────────────────────────────────────┘   └────────────────────────────┘
```

### Fluxo de Dados e Regras de Segurança
1. **Coleção de Visitas**: Aceita criação anônima estritamente validada (apenas campos permitidos, tamanhos máximos limitados para evitar abuso e carimbo de data do servidor). Leitura e listagem bloqueadas para o público; liberadas somente para administradores autorizados.
2. **Coleção de Mensagens de Contato**: Aceita criação validada com nome, telefone/WhatsApp, mensagem e profissão visualizada. Leitura, alteração de status (`novo` → `respondido`) e exclusão exclusivas para administradores autorizados.
3. **Coleção de Administradores Autorizados**: Armazena os e-mails Google autorizados (com bootstrap seguro dos e-mails iniciais nas regras). Apenas administradores autenticados com `email_verified === true` podem consultar a lista e adicionar/remover outros e-mails.
4. **Exportação CSV**: Gerada localmente no navegador do administrador autenticado a partir dos dados filtrados no período selecionado, com codificação UTF-8 (compatível com Excel e Google Planilhas, mantendo acentuação em português correta).
