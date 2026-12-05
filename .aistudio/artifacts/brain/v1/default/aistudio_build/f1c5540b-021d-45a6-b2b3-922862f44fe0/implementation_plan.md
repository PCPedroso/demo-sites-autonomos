# Plano de Desenvolvimento (Revisado) — Programa de Indicação

**Resumo:** Implementação de um Programa de Indicação bilateral exclusivo para usuários autenticados com Google, centralizado integralmente na **Aplicação Mestre** e com **widget/portal embarcado automaticamente em todos os sites criados para clientes**, permitindo acompanhar indicações e indicar novos colegas sem precisar navegar manualmente até a Aplicação Mestre. Inclui canais de envio por **WhatsApp**, **Telegram** e **cópia/compartilhamento de link** (e-mail fora do escopo inicial), captura silenciosa na URL com limpeza automática da barra de endereços, vinculação imutável no login Google e regra econômica progressiva em dois níveis (**Cliente com tanque de até 6 meses grátis + 10% no tanque cheio** vs. **Não-Cliente com 5% sobre base de R$ 600,00**).

---

## Revisão, Validação das Ponderações e Decisões Confirmadas

- **Armazenamento Exclusivo na Aplicação Mestre + Recurso Embutido nos Sites dos Clientes (Validado 100%):**
  Toda a persistência de dados, saldos, livro-razão, auditoria anti-fraude e regras de segurança ficam **exclusivamente na Aplicação Mestre**. Ao mesmo tempo, todo site gerado/provisionado pela plataforma passa a embutir nativamente um módulo leve de **Programa de Indicação do Titular**, permitindo ao cliente visualizar suas indicações, conferir seu medidor de meses/comissões e disparar novos convites (WhatsApp/Telegram) **diretamente pelo próprio site**, consumindo os dados da Aplicação Mestre em tempo real.
- **Regras Financeiras e Progressão de Benefício (Validadas e Modeladas):**
  - **Base de referência:** Valor-base de criação do site = **R$ 600,00**; assinatura mensal de acompanhamento = **R$ 30,00/mês**.
  - **Indicador Cliente (já adquiriu site conosco):** ganha **+1 mês grátis** de assinatura por conversão validada até o limite máximo de **6 meses acumulados** (tanque de retenção). Somente enquanto o saldo estiver **cheio em 6/6 meses**, novas indicações validadas passam a render **10% de comissão** (R$ 60,00 na base de R$ 600,00). Se os meses grátis forem consumidos ao longo do calendário (ex.: caindo de 6 para 5 meses), as próximas indicações **preenchem novamente o tanque até 6 meses** antes de reativar a faixa de 10%.
  - **Indicador Não-Cliente (ainda não adquiriu site):** ganha **5% sobre o valor-base de R$ 600,00** (**R$ 30,00** por conversão validada).
  - **Benefício Bilateral para o Indicado:** Mantido no fluxo bilateral (recomendação abaixo na Seção 2.1).
- **Canais de Compartilhamento (WhatsApp + Telegram):**
  Inclusão oficial do **Telegram** ao lado do **WhatsApp**, usando **Links Universais oficiais** (e compartilhamento nativo do aparelho no mobile), com avaliação técnica honesta sobre detecção de aplicativos na Seção 1.3.

---

## 1. Análise Profunda, Avaliação Econômica e Viabilidade Técnica

### 1.1 Avaliação do Modelo Econômico ("Tanque Cheio de 6 Meses + 10%" vs. "5% Externo")

Sua mecânica financeira é **excelente em unit economics e psicologia de retenção**:

- **Custo de Aquisição (CAC) controlado e saudável:**
  - Nos primeiros 6 meses de um cliente ativo ou nas indicações de não-clientes, o custo para a operação é de **R$ 30,00** (ou apenas custo operacional mínimo de hospedagem quando entregue como mês grátis de manutenção de R$ 30,00) para adquirir um projeto base de **R$ 600,00** — apenas **5% do ticket inicial**.
  - Mesmo no patamar máximo (**10% = R$ 60,00** quando o tanque está cheio em 6 meses), somado a um eventual benefício de boas-vindas de **5% (R$ 30,00)** para o indicado, o CAC total máximo fica em **15% (R$ 90,00)** já com receita garantida e pago apenas **após** conversão validada.
- **Efeito Motor Contínuo (Mecânica de Tanque):**
  - Diferente de programas em que o usuário acumula 24 meses grátis e "esquece" o produto por dois anos, travar o teto de assinatura grátis em **6 meses** e vincular o destravamento dos **10%** à manutenção do tanque cheio cria dois comportamentos simultâneos:
    1. Quem indica pouco mantém a própria assinatura quitada sem custo direto de caixa para você;
    2. Quem indica com frequência se torna um verdadeiro parceiro comercial recorrente porque quer defender o nível 6/6 para receber **10%** (e, quando um mês vence no calendário, volta rapidamente a indicar para recompor o 6º mês).

#### Pontos de Atenção Financeira que Devem Constar no Sistema:
1. **Livro-Razão Mensal de Consumo (Sem isso o saldo nunca baixa):**
   - Para que a regra *"se baixar dos 6 meses, precisa preencher novamente até os 6"* funcione de verdade, o sistema não pode guardar apenas um contador fixo; precisa registrar **movimentações no Livro-Razão (`extrato`)**:
     - `+1 mês grátis` quando uma indicação é validada e o saldo está `< 6`;
     - `-1 mês aplicado` a cada ciclo mensal da assinatura ativa (`AAAA-MM`), com botão administrativo simples de **Fechamento do Ciclo Mensal** (ou abatimento manual auditado) para garantir que o saldo de 6 baixe para 5 no mês vigente;
     - `+10% (R$ 60,00)` registrado em **Comissões a Pagar** quando `saldoMesesGratis === 6`;
     - `+5% (R$ 30,00)` registrado em **Comissões a Pagar** para indicador não-cliente.
2. **Transição de Não-Cliente para Cliente:**
   - Caso um usuário comece como Não-Cliente (ganhando 5%), acumule saldo e depois contrate um site seu:
     - A partir da entrega/contratação do próprio site, seu perfil passa automaticamente para **Cliente**;
     - O saldo em aberto de comissões de 5% pode ser pago normalmente **ou convertido em desconto direto na criação do próprio site** (alavanca forte para converter afiliados externos em clientes).
3. **Carência / Confirmação Real:**
   - O status só passa de `briefing_enviado` para `validada` após confirmação comercial da contratação/pagamento do indicado, evitando premiar envios de briefing desistentes ou cancelados.

### 1.2 Avaliação Técnica: Telegram + Detecção de Aplicativos no Celular

> *"Vamos adicionar a este método o Telegram também, e se for possível detectar de forma simples em celulares os aplicativos, podemos ativar/desativar estes ícones, para o caso do desktop acredito que podemos permitir ambos e chamar a versão web de cada um. Avalie."*

**Conclusão técnica direta e honesta:**
- **Adicionar o Telegram é totalmente viável e altamente recomendável.**
- **Detectar no celular se o usuário tem WhatsApp ou Telegram instalados via navegador NÃO é confiável (e é bloqueado propositalmente pelos sistemas operacionais):**
  - Chrome (Android) e Safari (iOS) bloqueiam por segurança e privacidade (*anti-fingerprinting*) que sites leiam a lista de aplicativos instalados no telefone.
  - A API moderna do Chrome (`getInstalledRelatedApps`) funciona **apenas para aplicativos próprios** vinculados ao mesmo domínio via arquivo de associação digital — não funciona para apps de terceiros como WhatsApp ou Telegram.
  - Tentar "testar" esquemas antigos (`whatsapp://` ou `tg://` em iframe/redirect oculto) falha nos navegadores atuais ou dispara alertas de erro nativos ("O Safari não pode abrir a página porque o endereço é inválido") quando o usuário não tem o aplicativo.
  - Desativar um botão com base em uma detecção falha faria usuários que **têm** o app instalado ficarem sem o ícone.

**Como resolver da forma mais elegante e funcional em Mobile e Desktop:**
- Manter **WhatsApp** e **Telegram** sempre visíveis e ativos, roteando de forma inteligente pelo tipo de dispositivo usando **Links Universais oficiais**:
  - **WhatsApp:** no celular usa `https://api.whatsapp.com/send?text=...` (ou `https://wa.me/?text=...`), que abre automaticamente o aplicativo nativo se instalado e cai na página web oficial sem erro caso contrário; no desktop oferece abertura direta na versão Web (`https://web.whatsapp.com/send?text=...` / `wa.me`).
  - **Telegram:** usa o Link Universal oficial `https://t.me/share/url?url=...&text=...` — no celular abre o app Telegram nativo instantaneamente; no desktop abre o Telegram Desktop ou a versão Web (`web.telegram.org`) sem erro.
- **Bônus no Celular (`navigator.share`):** Além dos dois ícones fixos (WhatsApp e Telegram) e do botão **Copiar Link**, exibimos o botão **"Outros apps / Compartilhar"** quando o navegador suporta Web Share API — pois essa janela nativa do próprio Android/iOS lista exclusivamente os aplicativos que realmente existem no telefone do usuário!

### 1.3 Arquitetura Master-Only Storage vs. Acesso Embutido nos Sites Criados

Sua ponderação está **totalmente correta**:
1. **Os dados NÃO devem ser espalhados nos bancos dos sites individuais dos clientes.** O armazenamento deve residir **100% na Aplicação Mestre**, porque:
   - O link compartilhado (`?ref=CODIGO`) sempre traz o novo interessado para a Aplicação Mestre;
   - O cálculo de `Cliente vs. Não-Cliente`, o saldo de `0 a 6 meses`, o histórico de indicações e a auditoria anti-fraude precisam de uma única fonte de verdade centralizada e protegida;
   - Replicar dados por site criaria inconsistências graves quando um indicado avançasse de etapa.

2. **Desafio Técnico Crítico dos Sites Publicados em Domínios Próprios (e Como Resolvemos):**
   - Nossos clientes têm duas realidades de hospedagem:
     1. Preview/homologação hospedada sob a própria Aplicação Mestre;
     2. Site final publicado em **domínio próprio do profissional** (ex.: `drjoao.com.br`).
   - Se o site do cliente tentasse conectar direto no SDK do Firebase Auth com popup Google a partir de `drjoao.com.br`, o login falharia se `drjoao.com.br` não fosse adicionado manualmente à lista de *Authorized Domains* do Firebase Console — o que não escala para dezenas ou centenas de clientes.
   - **Solução Elegante (Recurso 100% Embutido + Armazenamento 100% na Aplicação Mestre):**
     - Todo site gerado/provisionado (template de homologação, código final em `clientes/` e estrutura do gerador) passa a incluir nativamente um **Botão/Link Discreto de Parceiro no Rodapé** (*"Programa de Indicação · Área do Titular"*) que abre um **Modal/Painel dentro do próprio site do cliente**.
     - Esse painel embutido funciona em duas camadas integradas à Aplicação Mestre:
       1. **Indicação Rápida Instantânea (sem precisar abrir outra aba):** O código opaco público do titular (`CODIGO`) já vai hidratado nos metadados públicos do site gerado. Ao abrir o painel no próprio site, o titular já consegue clicar direto em **Indicar pelo WhatsApp**, **Indicar pelo Telegram** ou **Copiar Link**, enviando o endereço oficial `https://seusiteprofissional.ai.studio/?ref=CODIGO` com mensagem pronta em 1 toque.
       2. **Acompanhamento Ao Vivo de Indicações e Saldo Dentro do Próprio Site:** O painel embutido carrega uma janela segura hospedada pela própria Aplicação Mestre (modo compacto/embed `/parceiro` ou API autenticada com token revogável do projeto + validação Google no domínio Mestre), exibindo dentro do próprio site do cliente — **sem obrigá-lo a navegar até a Aplicação Mestre** — seu medidor de **0 a 6 meses grátis**, status do bônus **10%**, lista atualizada dos seus indicados e extrato de créditos.

### 1.4 Demais Riscos Técnicos e Anti-Fraude Mantidos

1. **Race Condition na Limpeza da URL (`replaceState` no `<head>`):** Capturar `?ref=` / `?ind=` **sincronamente antes** da rotina existente que limpa `location.search` da barra de endereços, salvando em `localStorage` + cookie `1st-party` (90 dias).
2. **Armadilha do WebView Interno (WhatsApp / Telegram In-App Browser):** Combinar persistência multi-camada com campo manual discreto *"Tem código de indicação?"* antes do envio do primeiro briefing, para recuperar códigos perdidos caso o usuário troque do WebView para Chrome/Safari.
3. **Autoindicação e Contas Falsas:** Bloquear `referrerUid === referredUid` tanto no aplicativo quanto nas regras do Firestore; rastrear `browserId` para alertar sobre possíveis autoindicações no mesmo aparelho; só contabilizar meses/comissões após validação administrativa pós-envio/contratação.
4. **First-Touch Imutável & Privacidade:** O documento de indicação usa o `uid` do indicado como chave única (`indicacoes/{referredUid}`), impedindo matematicamente dupla indicação; a URL nunca contém e-mail ou UID, apenas código opaco curto.

---

## 2. Experiência do Usuário e Apresentação Estratégica

### 2.1 Sugestão para o Benefício Bilateral (Fechando a Conta)
Para tornar a mensagem irresistível sem prejudicar a margem:
- **Para o Indicado:** Condição especial de entrada — sugerimos **5% de desconto na criação do primeiro site** (R$ 30,00 de abatimento sobre a base de R$ 600,00, saindo por R$ 570,00) ou bônus equivalente configurável pelo Admin, com selo visível *"Indicado por [Nome] — Benefício reservado"*.
- **Para Quem Indica:**
  - *Cliente com site ativo:* Exibe um **Medidor Visual de Tanque (0 a 6 meses grátis · R$ 30/mês)** com barra segmentada em 6 blocos. Quando os 6 blocos ficam cheios, acende o badge **"Nível Máximo Ativo: 10% por indicação (R$ 60 na base de R$ 600)"**, explicando de forma cristalina que manter os 6 meses completos preserva o direito aos 10%.
  - *Usuário ainda sem site contratado:* Exibe o cartão claro **"Ganhe 5% por indicação convertida (R$ 30 na base de R$ 600)"** + incentivo mostrando que ao adquirir seu próprio site ele evolui para o plano de **meses grátis + 10%**.

### 2.2 Pontos de Apresentação na Aplicação Mestre e nos Sites dos Clientes

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ 1. NA APLICAÇÃO MESTRE (USUÁRIOS LOGADOS)                                   │
├──────────────────────────────────┬──────────────────────────────────────────┤
│ A) Botão Flutuante Canto Sup Dir │ B) Card no Rodapé de "Meu Site"          │
│    (Logo abaixo do cabeçalho)    │    (Logo antes de "Paulo Cesar Pedroso") │
│ • Compacto, contraste em destaque│ • Resumo claro do benefício bilateral    │
│ • Recolhível em telas pequenas   │ • Regras dos 6 meses / 10% vs 5%         │
│ • Abre Preferências na aba certa │ • Botão abre Preferências na aba certa   │
└──────────────────┬───────────────┴────────────────────┬─────────────────────┘
                   │                                    │
                   └─────────────────┬──────────────────┘
                                     ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ MODAL "PREFERÊNCIAS E CONTA GOOGLE" — ABA "CONTA & INDICAÇÕES"              │
├─────────────────────────────────────────────────────────────────────────────┤
│ • Perfil identificado automaticamente: [Cliente Ativo] ou [Parceiro 5%]     │
│ • Se Cliente: Barra de Tanque [■ ■ ■ ■ ■ □] 5/6 meses grátis (R$ 30/mês)    │
│   + aviso dinâmico: "Mais 1 indicação completa 6/6 meses e ativa 10%"       │
│ • Se Não-Cliente: Card "5% por conversão (R$ 30 na base de R$ 600)"        │
│ • Compartilhar agora: [WhatsApp]  [Telegram]  [Copiar Link]  [Apps*]        │
│ • Lista em tempo real de indicados + Extrato de créditos/comissões          │
└─────────────────────────────────────────────────────────────────────────────┘
                                     ▲
                                     │ Dados e ações em tempo real (100% Master)
┌────────────────────────────────────┴────────────────────────────────────────┐
│ 2. EMBUTIDO EM TODO SITE DE CLIENTE CRIADO (Sem sair do próprio site)       │
├─────────────────────────────────────────────────────────────────────────────┤
│ • Gatilho discreto no rodapé do site do cliente ("Programa de Indicação")   │
│ • Abre modal/drawer embarcado dentro do site do profissional com:           │
│   1) Botões prontos WhatsApp / Telegram / Copiar Link (?ref=CODIGO_DO_SITE) │
│   2) Visor integrado conectado à Aplicação Mestre mostrando seus meses      │
│      grátis (0–6), status dos 10%, comissões e lista de indicados           │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Decisões-Chave de Arquitetura e Trade-offs

| Decisão | Escolha Adotada | Alternativa Descartada | Justificativa |
| :--- | :--- | :--- | :--- |
| **Onde ficam os dados** | **100% na Aplicação Mestre** (Firestore central + endpoints autenticados), consumidos via widget/portal embarcado pelos sites criados. | Bancos separados por cliente ou cópias estáticas desatualizadas. | Fonte única de verdade, zero duplicidade, integridade financeira e atualização em tempo real do medidor 0–6 meses. |
| **Acesso em domínios próprios** | Hidratação do código público para share imediato + **Portal/Drawer embarcado** servido pela Aplicação Mestre (ou token revogável de parceiro). | Cadastrar manualmente cada domínio customizado no Firebase Auth. | Funciona imediatamente para qualquer domínio futuro de cliente sem configuração manual de OAuth por site. |
| **Canais de compartilhamento** | **WhatsApp** + **Telegram** via Links Universais oficiais + **Copiar Link** + `navigator.share` no mobile. | Ocultar ícones via tentativa de detecção de apps instalados. | Browsers móveis bloqueiam detecção de apps de terceiros; Links Universais funcionam sempre no app nativo ou versão web sem erro. |
| **Cálculo da recompensa** | Snapshot no momento da validação pelo Admin conforme status (`cliente` vs `nao_cliente`) e saldo atual do tanque (`0..6`). | Calcular apenas no frontend na hora do login. | Garante proteção contra fraude, respeito estrito à regra de preenchimento dos 6 meses antes dos 10% e trilha contábil no extrato. |
| **Regra de consumo dos meses** | Livro-razão de movimentações (`+1 mês`, `-1 mês mensal`, `+10%`, `+5%`) com dedução por ciclo `AAAA-MM`. | Contador simples que nunca decrementa. | Permite saber exatamente quando o saldo caiu de 6 para 5 e exigir o preenchimento até 6 antes de liberar novos 10%. |

---

## 4. Arquitetura Técnica e Estratégia de Dados

### 4.1 Modelo de Dados Exclusivo na Aplicação Mestre (Firestore Zero-Trust)

1. **`codigos_indicacao/{codigo}` (Lookup Unitário Público):**
   - `code`, `ownerUid`, `ownerFirstName`, `active`, `createdAt`, `updatedAt`.
   - Apenas `get` unitário público (sem `list` público). Impossível listar usuários ou vazar e-mail.

2. **`perfis_indicacao/{uid}` (Estado Financeiro e Atribuição do Participante):**
   - `uid`, `myCode`, `tierType` (`'cliente' | 'nao_cliente'`), `hasActiveSite` (boolean — sincronizado com projetos aprovados/entregues ou marcado pelo Admin), `baseSiteValueBrl` (padrão `600`), `baseMonthlyValueBrl` (padrão `30`).
   - **Saldo do Tanque e Financeiro:**
     - `freeMonthsBalance` (inteiro `0..6` — teto estrito em 6);
     - `lastMonthAppliedPeriod` (`'AAAA-MM'` do último desconto mensal aplicado);
     - `commissionPendingCents` (centavos a receber / abater das faixas 10% ou 5%);
     - `commissionPaidCents` (centavos já liquidados);
     - `pixKeyHint` (opcional para pagamento de comissões quando aplicável).
   - **Vínculo recebido:** `referredByCode`, `referredByUid`, `referredByFirstName`, `attributedAtIso` (imutáveis após gravação inicial).

3. **`indicacoes/{referredUid}` (Registro Único por Indicado):**
   - Chave = `uid` do indicado (impede matematicamente ser indicado duas vezes).
   - `referredUid`, `referredFirstName`, `referrerUid`, `referrerCode`, `status` (`'vinculada' | 'briefing_enviado' | 'validada' | 'cancelada'`), `linkedProjectId`, `linkedRequestCode`, `sameBrowserFlag`, `rewardKindGranted` (`'free_month' | 'commission_10pct' | 'commission_5pct' | null`), `rewardValueCents`, `adminNote`, timestamps.

4. **`extrato_indicacoes/{entryId}` (Livro-Razão Imutável do Tanque e Comissões):**
   - Cada evento gera um lançamento auditável:
     - `uid`, `type` (`'month_earned' | 'month_consumed' | 'commission_10pct' | 'commission_5pct' | 'commission_paid' | 'adjustment'`),
     - `monthsDelta` (`+1`, `-1` ou `0`), `amountCents` (ex.: `6000` para 10% de R$ 600, `3000` para 5% de R$ 600),
     - `cyclePeriod` (ex.: `'2026-12'`), `referralId`, `note`, `createdByAdminUid`, `createdAt`.
   - Garante auditoria completa de **por que** o saldo está em 5/6 ou 6/6 e **quando** cada comissão de 10% ou 5% foi gerada e paga.

5. **Token de Acesso do Portal Embarcado no Site do Cliente (Extensão em `solicitacoes_projeto` / `partner_portal_tokens`):**
   - Além do login Google direto quando na Aplicação Mestre, cada projeto entregue/em homologação pode possuir um identificador de parceria/código embarcado e link seguro para a rota dedicada de parceiro (`/parceiro` ou modal embarcado via iframe com pós-autenticação Google na origem Mestre), garantindo que o dono do site acesse **seu próprio painel de indicações direto do seu site** com total segurança sem precisar cadastrar o domínio dele no Firebase Console.

### 4.2 Fluxo de Decisão Financeira na Validação (Transação Atômica)

```
 [Admin clica em "Validar Indicação" para indicacoes/{referredUid}]
                                │
                                ▼
             Indicador possui site contratado/ativo?
             ├── NÃO (Não-Cliente) ──▶ Gera comissão 5% sobre R$ 600 (R$ 30,00)
             │                         + Registra no extrato + Status: validada
             │
             └── SIM (Cliente Ativo)
                      │
                      ▼
         Saldo atual freeMonthsBalance < 6?
         ├── SIM (0 a 5 meses) ──▶ Soma +1 mês grátis (freeMonthsBalance + 1)
         │                         + Registra 'month_earned' no extrato
         │                         (Preenche o tanque rumo aos 6 meses)
         │
         └── NÃO (Tanque cheio = 6/6) ──▶ Mantém 6 meses e gera 10% (R$ 60,00)
                                          + Registra 'commission_10pct' no extrato
```

*(Observação: Quando um mês do plano do cliente vira no calendário, a ação de fechamento mensal — ou abatimento no Admin — reduz `freeMonthsBalance` em `-1` registrando `'month_consumed'` para o período `'AAAA-MM'`, fazendo a próxima validação preencher novamente até `6` antes de voltar a gerar `10%`.)*

---

## 5. Plano de Execução em Etapas com Checkpoints e Handoff

### Protocolo Obrigatório de Continuidade entre Etapas
> [!IMPORTANT]
> Para garantir retomada imediata caso haja interrupção por limite de sessão ou troca de desenvolvedor:
> 1. **Uma etapa por vez com check rastreável:** Cada etapa abaixo possui status `[ ]` (pendente) ou `[x]` (concluída e verificada). Só marcar `[x]` após cumprir todos os critérios de aceite da etapa e registrar ao lado a data/observação do que ficou entregue.
> 2. **Portão de qualidade por etapa (`Check`):** Ao concluir cada etapa, executar validação técnica mínima compatível (checagem de compilação/tipos e testes aplicáveis ao módulo entregue) antes de iniciar a etapa seguinte.
> 3. **Handoff autocontido:** Caso o trabalho seja interrompido no meio, o próximo desenvolvedor deve retomar diretamente da primeira etapa marcada com `[ ]`, preservando integralmente os contratos e coleções já fechados nas etapas `[x]`.

---

- [x] **Etapa 1 — Infraestrutura de Captura, Persistência e Rota Embarcada na Aplicação Mestre** *(Concluída e verificada em 05/12/2026: captura síncrona no `<head>` antes de `history.replaceState`, persistência 90 dias First-Touch em `localStorage` + cookie `demo_ref_code` preservada entre reloads, ponte `openSettings` para aba `referral`, rota embarcada `/parceiro` / `#parceiro` com `PartnerPortalEmbed.tsx`, 5 testes em `tests/referralsStage1.test.ts` + suíte completa 65/65, `tsc --noEmit` e `vite build` aprovados)*
  - **Entregáveis:** Leitura síncrona de `?ref=` / `?ind=` antes de `history.replaceState` no boot inicial; gravação em `localStorage` + cookie `1st-party` (90 dias, política First-Touch); ponte global expondo abertura direta da aba de indicações e modo embarcado compacto (`/parceiro` / `#parceiro`) para consulta segura vinda de sites de clientes.
  - **Check de conclusão:** Testar abertura com `?ref=TESTE1`, confirmar limpeza imediata da barra de endereços, persistência após reload e leitura correta pela aplicação + compilação sem erros.

- [x] **Etapa 2 — Modelo de Dados, Regras Zero-Trust e Motor de Regras Econômicas** *(Concluída e verificada em 05/12/2026: schemas e regras Zero-Trust publicadas no Firebase (`codigos_indicacao`, `perfis_indicacao`, `indicacoes/{referredUid}`, `extrato_indicacoes` e parâmetros comerciais em `config_atendimento/publico`), `referralEngine.ts` + `referralsRepo.ts` transacionais com vínculo automático no login em `App.tsx`, avanço para `briefing_enviado` em `projectsRepo.ts`, endpoint `/api/alerts/referral`, 6 testes em `tests/referralsStage2.test.ts` + suíte completa 71/71, ESLint security-rules, `tsc --noEmit` e `vite build` aprovados)*
  - **Entregáveis:** Estrutura e regras de segurança no Firestore para `codigos_indicacao`, `perfis_indicacao`, `indicacoes/{referredUid}` e `extrato_indicacoes` (bloqueio de autoindicação, unicidade por indicado, bloqueio de listagem pública de códigos); repositório transacional implementando vínculo automático no login Google, transição `vinculada → briefing_enviado` e motor econômico **Tanque de 6 Meses (R$ 30/mês) → 10% no tanque cheio** vs. **5% sobre R$ 600,00 para não-clientes**, além de fechamento mensal (`-1 mês`).
  - **Check de conclusão:** Validar regras de segurança, testes unitários do cálculo `0..6 meses` ↔ `10%` ↔ queda para `5` ↔ recarga até `6` e regra `5%` de não-cliente, além de build limpo.

- [x] **Etapa 3 — Pontos de Entrada na Aplicação Mestre (Usuários Logados)** *(Concluída e verificada em 05/12/2026: botão flutuante recolhível `#referral-floating-cta` abaixo do cabeçalho sincronizado por `ResizeObserver`/`--hdr-h`, atalho `#mobile-referral-btn` no drawer móvel e card `#own-referral-card` posicionado imediatamente antes de "Paulo Cesar Pedroso" no rodapé de `#quero-meu-site`; visibilidade estritamente condicionada a `data-visitor-logged-in="true"` e oculta no Welcome Gate e em `/parceiro`; 3 testes em `tests/referralsStage3.test.ts` + suíte completa 74/74, `tsc --noEmit` e `vite build` aprovados)*
  - **Entregáveis:** Botão flutuante compacto no canto superior direito abaixo do cabeçalho (exclusivo para usuários logados, oculto no Welcome Gate inicial, recolhível no mobile respeitando área útil) e cartão destacado no rodapé da seção **Meu Site** posicionado imediatamente antes da faixa **Paulo Cesar Pedroso**. Ambos acionam **Preferências e Conta Google** diretamente na aba de indicações.
  - **Check de conclusão:** Verificar visibilidade condicional (deslogado vs. logado), não-sobreposição de menus/cabeçalho no desktop e mobile e abertura correta na aba de indicações.

- [x] **Etapa 4 — Central de Indicação em "Preferências e Conta Google" & Fluxo de Briefing** *(Concluída e verificada em 05/12/2026: criado `ReferralDashboardPanel.tsx` em tempo real com código exclusivo, links universais WhatsApp desktop/mobile + Telegram + copiar link + Web Share nativo sem e-mail, medidor segmentado 0–6 meses grátis + faixa dinâmica de 10% no tanque cheio vs cartão 5% não-cliente, resgate manual pré-briefing e extrato; integrado às abas de `VisitorSettingsModal.tsx`, `PartnerPortalEmbed.tsx` e banner bilateral + transição automática em `ProjectRequestModal.tsx`; 5 testes em `tests/referralsStage4.test.tsx` + suíte completa 79/79, `tsc --noEmit` e `vite build` aprovados)*
  - **Entregáveis:** Aba **Conta & Indicações** dentro de **Preferências e Conta Google** com identificação automática de perfil (`Cliente` vs. `Não-Cliente`), medidor visual segmentado `0/6 meses grátis` (ou cartão `5%`), compartilhamento via **WhatsApp** (`wa.me` / WhatsApp Web), **Telegram** (`t.me/share/url`), **Copiar Link** e `navigator.share` no mobile (sem e-mail nesta fase), resgate manual discreto (anti-perda em WebView), histórico de indicados em tempo real, extrato de movimentações e disparo automático da transição `briefing_enviado` ao enviar solicitação de projeto.
  - **Check de conclusão:** Testar links universais de WhatsApp e Telegram, cópia com feedback visual, resgate manual de código, vínculo no login e avanço automático ao enviar briefing.

- [x] **Etapa 5 — Embutimento Nativo em Todos os Sites Criados para Clientes** *(Concluída e verificada em 05/12/2026: criado `clientReferralWidget.ts` com gatilho discreto no rodapé `#am-partner-footer-bar`, compartilhamento instantâneo WhatsApp desktop/mobile + Telegram + Copiar Link + Web Share apontando exclusivamente para `?ref=CODIGO` na Aplicação Mestre e visor ao vivo embarcado via iframe `/parceiro?siteCode=CODIGO`; integrado em `stagingHydrator.ts`, `previewGenerator.ts`, `stagingProvisioner.ts`, `server/services/stagingFiles.ts`, `server/routes/staging.ts`, `projectBriefing.ts` e piloto `clientes/eng-marcelo-tavares/index.html`; 2 testes em `tests/referralsStage5.test.ts` + suíte completa 81/81, `tsc --noEmit` e `vite build` aprovados)*
  - **Entregáveis:** Inclusão automática do módulo discreto do Programa de Indicação nos templates de homologação, hidratador/provisionador de projetos de clientes e gerador de estrutura/prévia. O recurso embutido permite ao titular compartilhar sua indicação (`?ref=CODIGO` via WhatsApp/Telegram/Copiar Link) e abrir o painel ao vivo conectado exclusivamente à Aplicação Mestre **diretamente pelo próprio site** (inclusive em domínios externos customizados).
  - **Check de conclusão:** Provisionar/hidratar um projeto de exemplo, abrir a página gerada e confirmar funcionamento completo dos botões de indicação e do visor conectado à Aplicação Mestre sem precisar navegar manualmente para a aplicação principal.

- [x] **Etapa 6 — Painel Administrativo ("Indicações" & Fechamento Mensal)** *(Concluída e verificada em 05/12/2026: criada aba `Indicações` em `AdminDashboard.tsx` + `ReferralsTab.tsx` com 6 KPIs em numerais tabulares, filtro/busca, alertas anti-fraude `sameBrowserFlag`, simulação e validação atômica `5→6→10%`, cancelamento, fechamento mensal em lote/individual `-1 mês` (`6→5`), baixa de comissões pagas, extrato em tempo real, edição dos parâmetros comerciais em `config_atendimento/publico` e selo de origem em `AlertsTab.tsx` / `alertsDispatcher.ts`; 2 testes em `tests/referralsStage6.test.tsx` + suíte completa 83/83, `tsc --noEmit` e `vite build` aprovados)*
  - **Entregáveis:** Nova aba **Indicações** no Painel Administrativo com KPIs em numerais tabulares, listagem filtrável, alertas visuais anti-fraude (`sameBrowserFlag`), ações atômicas de **Validar Benefício** / **Cancelar**, registro de **Aplicação de Mês Grátis (`-1 mês` por ciclo)**, baixa de comissões pagas (`10%` / `5%`), etiqueta de origem nos alertas em segundo plano e edição dos parâmetros comerciais (base R$ 600 / R$ 30 / 6 meses / 10% / 5% e textos bilaterais).
  - **Check de conclusão:** Simular ponta a ponta no Admin: validação de indicação preenchendo de 5 para 6 meses, nova validação gerando 10%, aplicação de fechamento mensal reduzindo para 5 meses e verificação de que a validação seguinte volta a preencher o 6º mês.

- [x] **Etapa 7 — Verificação Final Integrada e Homologação** *(Concluída e verificada em 05/12/2026: `npx eslint firestore.rules` aprovado sem avisos, suíte completa Vitest `11/11 arquivos · 83/83 testes` aprovados cobrindo Etapas 1–6 e regressões gerais, `tsc --noEmit` e `vite build` aprovados sem erros)*
  - **Entregáveis:** Suíte completa de compilação, linter, testes automatizados e inspeção visual final em desktop e mobile cobrindo toda a jornada (captura na URL, limpeza, login, briefing, painel embutido em site de cliente e auditoria administrativa).
  - **Check de conclusão:** Build, lint e 100% dos testes aprovados sem regressões e checklist completo com todas as etapas `[x]`.
