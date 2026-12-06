# Manual Técnico de Integração Pix por Banco / Provedor (Plataforma & Suporte)

Este manual reúne os procedimentos **do lado da equipe técnica da plataforma** e o **roteiro técnico de apoio ao cliente** para configurar, homologar e dar suporte em produção a todos os provedores Pix integrados em `server/pix/` e `src/components/pix/PixSetupWizard.tsx`.

- **Manual complementar para enviar ao profissional/cliente:** [`docs/MANUAL_USUARIO_RECEBA_PIX.md`](./MANUAL_USUARIO_RECEBA_PIX.md)
- **Visão arquitetural e endpoints Express:** [`docs/GUIA_DESENVOLVEDORES.md`](./GUIA_DESENVOLVEDORES.md)

---

## 1. Matriz Comparativa dos Provedores Implementados

| Provedor (`id`) | Aceita CPF | Exige MEI/CNPJ | Autenticação Backend | Endpoints Base (Prod / Sandbox) | Confirmação de Pagamento |
|---|---|---|---|---|---|
| **Mercado Pago** (`mercadopago`) | Sim | Não | OAuth 2.0 (1 clique no Fluxo 2) / Bearer Token (Fluxo 1) | `https://api.mercadopago.com` (credenciais de Prod ou Teste no mesmo endpoint) | **Automática** (Webhook HMAC `x-signature` + consulta ativa `GET /v1/payments/{id}`) |
| **Efí Bank** (`efi`) | Não | Sim | OAuth 2.0 + mTLS (`.pem`) | `https://pix.api.efipay.com.br` / `https://pix-h.api.efipay.com.br` | **Automática via API** (`GET /v2/cob/{txid}` + endpoint receptor de webhook) |
| **Banco Inter** (`inter`) | Não | Sim | OAuth 2.0 + mTLS (`.pem`) | `https://cdpj.partners.bancointer.com.br/pix/v2` / `https://cdpj-sandbox.partners.bancointer.com.br/pix/v2` | **Automática via API** (`GET /cob/{txid}` + endpoint receptor de webhook) |
| **Banco do Brasil** (`bb`) | Não | Sim | OAuth 2.0 + `gw-dev-app-key` + mTLS (`.pem`) | `https://api.bb.com.br/pix/v2` / `https://api.sandbox.bb.com.br/pix/v2` | **Automática via API** (`GET /cob/{txid}` + endpoint receptor de webhook) |
| **Sicoob** (`sicoob`) | Não | Sim | OAuth 2.0 + mTLS (`.pem`) | `https://api.sicoob.com.br/pix/api/v2` / `https://sandbox.sicoob.com.br/sicoob/sandbox/pix/api/v2` | **Automática via API** (`GET /cob/{txid}` + endpoint receptor de webhook) |
| **Sicredi** (`sicredi`) | Não | Sim | OAuth 2.0 + mTLS via CSR (`.pem`) | `https://api-pix.sicredi.com.br/api/v2` / `https://api-pix-h.sicredi.com.br/api/v2` | **Automática via API** (`GET /cob/{txid}` + endpoint receptor de webhook) |
| **Chave Pix sem API** (`brcode_estatico`) | Sim | Não | Nenhuma (apenas Chave Pix pública) | Geração local EMV QRCPS + CRC-16/CCITT (`src/pix/brCode.ts`) | **Manual** (profissional confere extrato e clica em *"Marcar como pago"*) |

---

## 2. Pré-requisitos Gerais da Plataforma (Nosso Lado)

Antes de liberar qualquer integração para clientes em produção (`https://seusiteprofissional.ai.studio/`):

### 2.1. Segredos Obrigatórios no Servidor (Cloud Run / AI Studio)
No serviço oficial **`seusiteprofissional`** (projeto Google Cloud `able-walker-pdrm3`), dentro de **Editar e implantar nova revisão → Variáveis e secrets** (e também nos **Secrets** da conta publicadora no AI Studio):

1. **`PIX_ENCRYPTION_KEY`** — Chave hexadecimal de 64 caracteres (32 bytes), gerada com `openssl rand -hex 32`.
   - *Regra crítica:* **nunca rotacione ou altere esta chave** depois que profissionais reais conectarem contas em produção, pois ela criptografa e descriptografa (AES-256-GCM) todos os tokens OAuth e certificados `.pem` salvos em `.pix-data/pix-store.json`.
2. **`MERCADO_PAGO_ACCESS_TOKEN`** — Access Token da **sua conta da plataforma** no Mercado Pago (usado no **Fluxo 1**: criação do site e mensalidades).
3. **`MERCADO_PAGO_WEBHOOK_SECRET`** — Assinatura Secreta gerada no painel Webhooks do Mercado Pago para validar `x-signature`.
4. **`MERCADO_PAGO_CLIENT_ID`** e **`MERCADO_PAGO_CLIENT_SECRET`** — Credenciais do **aplicativo OAuth da plataforma** no Mercado Pago Developers (usadas no **Fluxo 2** para o botão 1-clique dos clientes).
5. **`PIX_SUPPORT_URL`** *(opcional)* — URL externa de suporte exibida no assistente; se omitida, o sistema abre o atendimento direto integrado no site.

### 2.2. Regras de Segurança Aplicadas pelo Backend
- **Zero exposição de segredos:** `GET /api/pix/catalog` e `GET /api/pix/pro/status` devolvem apenas flags booleanas e chaves mascaradas.
- **Isolamento Fluxo 1 × Fluxo 2:** rotas `/api/pix/admin/*` exigem `requireAdmin()`; rotas `/api/pix/pro/*` exigem `requireSignedInUser`, verificação same-origin (`verifySameOriginRequest`) e comparação estrita `charge.profissionalUid === user.uid`.
- **Confirmação ativa obrigatória:** nenhum webhook libera acesso ou assinatura apenas pelo corpo do POST recebido. O servidor sempre valida a assinatura, verifica idempotência (`dedupeKey`), consulta ativamente a API do provedor e bloqueia qualquer pagamento com valor inferior ao esperado.

---

## 3. Guia Técnico Detalhado por Banco / Provedor

### 3.1. Mercado Pago — Integração Inicial Prioritária (Fluxo 1 e Fluxo 2)

#### A. O que nós fazemos do nosso lado (Plataforma)
1. **Criar/configurar a aplicação no Mercado Pago Developers (`https://www.mercadopago.com.br/developers/panel/app`):**
   - Tipo de integração: **Pagamentos online** (*Checkout Transparente / API Pix*).
2. **Cadastrar todas as Redirect URIs (OAuth do Fluxo 2):**
   - Oficial produção: `https://seusiteprofissional.ai.studio/api/pix/oauth/mercadopago/callback`
   - Shared App (AI Studio): `https://ais-pre-brandlhdifmtkhg5hwlm67-780141355020.us-west2.run.app/api/pix/oauth/mercadopago/callback`
   - Dev Preview (AI Studio): `https://ais-dev-brandlhdifmtkhg5hwlm67-780141355020.us-west2.run.app/api/pix/oauth/mercadopago/callback`
3. **Cadastrar o Webhook (Fluxo 1 e Fluxo 2):**
   - URL de produção: `https://seusiteprofissional.ai.studio/api/pix/webhooks/mercadopago`
   - *(Durante testes em homologação no Dev Preview, apontar temporariamente ou no modo Teste para `https://ais-dev-brandlhdifmtkhg5hwlm67-780141355020.us-west2.run.app/api/pix/webhooks/mercadopago`).*
   - Evento obrigatório marcado: **`Pagamentos` (`payment`)**.
   - Copiar a **Assinatura Secreta** gerada e salvar em `MERCADO_PAGO_WEBHOOK_SECRET`.
4. **Validar Fluxo 1 no Painel Admin (`#admin → Pagamentos Pix`):**
   - Verificar os 3 cartões verdes (*Token Mercado Pago*, *Segredo Webhook HMAC*, *Criptografia AES-256*).
   - Clicar em **Testar Mercado Pago** (executa `GET /users/me`).
   - Criar uma assinatura de teste com valor simbólico (ex.: `R$ 1,00` em produção ou com token de teste), clicar em **Gerar Pix Criação**, pagar ou clicar em **Sincronizar MP** e conferir a sub-aba **Eventos Webhook** (*Assinatura OK*).

#### B. Como auxiliar o cliente na configuração (Fluxo 2)
- Verificar se o cliente já tem conta Mercado Pago (PF/CPF, MEI ou CNPJ — todos funcionam).
- Orientar que ele acesse `/#receber-pix` com a conta Google dele e clique em **Conectar Mercado Pago (OAuth)**.
- **Regra importante em testes internos:** o Mercado Pago frequentemente **bloqueia a autorização OAuth quando o usuário tenta autorizar a mesma conta que é dona do `CLIENT_ID`**. Para clientes reais, isso nunca ocorre; se você mesmo for testar o OAuth do Fluxo 2, use uma **segunda conta Mercado Pago** diferente da conta dona do aplicativo.
- Após conectar, pedir para o cliente clicar em **Fazer cobrança de teste (R$ 1,00)** e ler o QR Code no app de outro banco apenas para conferir o nome do titular/empresa antes de confirmar.

#### C. Troubleshooting Rápido — Mercado Pago
- **`redirect_uri` inválida / mismatch:** a URL de origem onde o usuário abriu a aplicação não está exatamente igual na lista de Redirect URIs do app Mercado Pago (conferir `https://`, ausência de barra sobrando ou domínio `-dev-` vs. `-pre-` vs. `seusiteprofissional.ai.studio`).
- **`Assinatura Rejeitada` na aba Webhooks:** a variável `MERCADO_PAGO_WEBHOOK_SECRET` no servidor pertence a outro aplicativo/ambiente ou a URL foi alterada gerando nova assinatura no painel MP.
- **Pop-up não abre:** navegador/iFrame bloqueou pop-up; orientar habilitar pop-ups para o domínio.
- **Renovação de token OAuth:** tokens expiram em ~180 dias; o adaptador renova automaticamente via `refresh_token` usando `MERCADO_PAGO_CLIENT_ID` e `MERCADO_PAGO_CLIENT_SECRET`.

---

### 3.2. Efí Bank (antiga Gerencianet) — API Pix Bacen

#### A. Dados Técnicos da Integração (`bacenPixAdapter.ts`)
- **Base URLs:** Produção `https://pix.api.efipay.com.br` | Sandbox `https://pix-h.api.efipay.com.br`
- **Auth:** `POST /oauth/token` (HTTP Basic Auth JSON com `client_id:client_secret`) + mTLS obrigatório.
- **Cobrança:** `PUT /v2/cob/{txid}` e `GET /v2/cob/{txid}`.

#### B. Como auxiliar o cliente na configuração
1. Confirmar que o cliente possui conta **PJ ou MEI ativa** na Efí Bank e **chave Pix já registrada** nessa conta (idealmente EVP aleatória ou CNPJ).
2. No painel web Efí (`https://app.sejaefi.com.br/`), guiá-lo até **API → Aplicações → Criar aplicação** (escopos Pix: `cob.write`, `cob.read`, `pix.read`, `webhook.write`).
3. Em **API → Meus Certificados**, gerar/baixar o certificado de **Homologação** (para teste) e de **Produção**.
4. **Conversão obrigatória caso a Efí baixe apenas `.p12`:** nosso assistente recebe **PEM separado** (`Certificado público` + `Chave privada sem senha`). Se o cliente só tiver o arquivo `certificado.p12`, orientar ou converter localmente antes de colar no assistente:
   ```bash
   # Extrai certificado público (BEGIN CERTIFICATE)
   openssl pkcs12 -in certificado.p12 -clcerts -nokeys -out cert.pem
   # Extrai chave privada sem passphrase (BEGIN PRIVATE KEY)
   openssl pkcs12 -in certificado.p12 -nocerts -nodes -out key.pem
   ```
   *(Nunca guardar `.p12` ou `.pem` de clientes em repositório, WhatsApp aberto ou computador compartilhado — orientar o cliente a colar diretamente no formulário seguro do assistente).*
5. Preencher **Validade do certificado mTLS** no formulário para que o painel emita alerta automático 15 dias antes do vencimento.
6. Testar primeiro com **"Usar ambiente de testes (Sandbox)"** marcado (usando credenciais de Homologação) e depois trocar para Produção.

#### C. Nota técnica sobre Webhook Bacen na Efí
- O registro de webhook na API Pix v2 da Efí (`PUT /v2/webhook/{chavePix}`) exige que o endpoint HTTPS do servidor apresente validação mTLS mútua com a cadeia pública da Efí (ou `x-skip-mtls-checking` conforme política vigente do PSP).
- Caso o proxy/Cloud Run esteja operando sem mTLS no ingress para webhooks públicos da Efí, a cobrança funciona normalmente no modal via consulta ativa (`GET /v2/cob/{txid}` em sincronização/checkout) ou requer configurar um endpoint/proxy compatível com a cadeia mTLS da Efí.

---

### 3.3. Banco Inter Empresas — API Pix Bacen

#### A. Dados Técnicos da Integração (`bacenPixAdapter.ts`)
- **Base URLs:** Produção `https://cdpj.partners.bancointer.com.br/pix/v2` | Sandbox `https://cdpj-sandbox.partners.bancointer.com.br/pix/v2`
- **Auth:** `POST /oauth/v2/token` (`application/x-www-form-urlencoded`, Basic Auth, `scope=cob.write cob.read pix.read webhook.write`) + mTLS obrigatório.
- **Cobrança:** `PUT /cob/{txid}` e `GET /cob/{txid}`.

#### B. Como auxiliar o cliente na configuração
1. Validar que o cliente usa **Inter Empresas (MEI/CNPJ)** — conta pessoa física do Inter **não** possui portal de APIs Pix.
2. Guiá-lo no **Internet Banking Inter Empresas** (`https://empresas.bancointer.com.br/`) em **Soluções para sua empresa → Integrações → Nova integração**.
3. Selecionar permissões de **Pix (cobrança e consulta)**, baixar o arquivo `.crt`/`.pem` e a chave privada `.key`/`.pem` gerados na hora (o Inter exibe o `Client Secret` e a chave privada **apenas na criação** — pedir para o cliente salvar antes de fechar a tela).
4. Conferir se `certPem` inicia com `-----BEGIN CERTIFICATE-----` e `keyPem` com `-----BEGIN PRIVATE KEY-----` (ou `RSA PRIVATE KEY`), informar a chave Pix cadastrada no Inter e validar com R$ 1,00.

---

### 3.4. Banco do Brasil — API Pix Bacen

#### A. Dados Técnicos da Integração (`bacenPixAdapter.ts`)
- **Base URLs:** Produção `https://api.bb.com.br/pix/v2` | Sandbox `https://api.sandbox.bb.com.br/pix/v2`
- **Diferencial obrigatório no BB:** envia automaticamente `?gw-dev-app-key=<developerAppKey>` nas chamadas `/cob` quando `provedor === 'bb'`.
- **Auth:** `POST /oauth/token` (`application/x-www-form-urlencoded`, Basic Auth, `scope=cob.write cob.read pix.read`) + mTLS.

#### B. Como auxiliar o cliente na configuração
1. Informar previamente ao cliente que o BB exige **conta PJ corporativa**, contratação/liberação da API Pix junto ao gerente/convênio da agência e, em produção, geralmente **certificado digital ICP-Brasil e-CNPJ A1** (com custo externo anual).
2. No Portal Developers BB (`https://developers.bb.com.br/`), criar aplicação, solicitar escopo **API Pix v2** e copiar **3 credenciais** (além da chave Pix):
   - **Client ID**
   - **Client Secret**
   - **Developer Application Key (`gw-dev-app-key`)** — campo exclusivo que aparece no assistente quando **Banco do Brasil** está selecionado.
3. Caso o cliente possua certificado A1 em `.pfx`/`.p12`, orientar a extração para `.pem` (mesmo comando `openssl pkcs12` da seção 3.2) e testar primeiro em Sandbox antes da aprovação comercial em Produção.

---

### 3.5. Sicoob — API Pix Bacen

#### A. Dados Técnicos da Integração (`bacenPixAdapter.ts`)
- **Base URLs:** Produção `https://api.sicoob.com.br/pix/api/v2` | Sandbox `https://sandbox.sicoob.com.br/sicoob/sandbox/pix/api/v2`
- **Auth:** `POST /oauth/token` (`application/x-www-form-urlencoded`, `scope=cob.write cob.read pix.read`) + mTLS.

#### B. Como auxiliar o cliente na configuração
1. **Passo prévio obrigatório:** pedir para o cooperado entrar em contato com a **cooperativa Sicoob local** solicitando a **habilitação da API Pix PJ** na conta (sem essa liberação administrativa da cooperativa, o OAuth falha com erro de autorização).
2. Após a liberação, acessar `https://developers.sicoob.com.br/portal/`, cadastrar o aplicativo, vincular o certificado digital mTLS exigido, copiar `Client ID`, `Client Secret`, `.pem` público + privado e testar no assistente.

---

### 3.6. Sicredi — API Pix Bacen

#### A. Dados Técnicos da Integração (`bacenPixAdapter.ts`)
- **Base URLs:** Produção `https://api-pix.sicredi.com.br/api/v2` | Sandbox `https://api-pix-h.sicredi.com.br/api/v2`
- **Auth:** `POST /oauth/token` (`application/x-www-form-urlencoded`, `scope=cob.write cob.read pix.read`) + mTLS via CSR.

#### B. Como auxiliar o cliente na configuração
1. **Passo prévio obrigatório:** orientar o cooperado a **assinar o termo de adesão da API Pix** junto à agência Sicredi.
2. No Portal do Desenvolvedor Sicredi (`https://developer.sicredi.com.br/`), o Sicredi utiliza pedido de certificado via **CSR (*Certificate Signing Request*)**:
   - Caso o cliente precise gerar o par chave privada + CSR no computador para enviar ao portal Sicredi:
     ```bash
     openssl req -new -newkey rsa:2048 -nodes -keyout sicredi-privada.pem -out sicredi-pedido.csr
     ```
   - O arquivo `sicredi-pedido.csr` vai para o portal Sicredi baixar o `certificado.pem` assinado; no nosso assistente entram o `certificado.pem` (público) e o `sicredi-privada.pem` (chave privada).
3. Validar em homologação (`api-pix-h`) e depois virar para Produção.

---

### 3.7. Chave Pix sem API (`brcode_estatico`) — Nubank e Bancos Tradicionais

#### A. Dados Técnicos da Integração (`staticBrCodeAdapter.ts` + `src/pix/brCode.ts`)
- Gera payload **BR Code EMV® QRCPS** válido com `br.gov.bcb.pix`, valor em BRL (`Tag 54`), `txid` sanitizado (`Tag 62-05`) e checksum **CRC-16/CCITT-FALSE (`0x1021`)** na `Tag 63`.
- Confirmação estritamente **manual** (`automatico: false`): o endpoint `/api/pix/pro/charges/:chargeId/mark-paid` permite que **somente o próprio profissional autenticado** dê baixa.

#### B. Como auxiliar o cliente (incluindo Nubank PF/PJ)
- **Por que usar no Nubank:** o Nubank não disponibiliza API Pix pública aberta para terceiros gerarem cobranças dinâmicas com baixa automática por webhook.
- **Regras de preenchimento que mais geram dúvidas:**
  1. **Chave Pix:** CPF (11 dígitos), CNPJ (14 dígitos), e-mail, telefone no padrão `+55DDDNUMERO` ou chave aleatória (UUID).
  2. **Nome do titular (máx. 25 caracteres) e Cidade (máx. 15 caracteres):** devem ser escritos **sem acentos** (o sistema sanitiza, mas manter legível evita cortes no app do banco do pagador).
  3. **Validação real:** sempre pedir para gerar a **cobrança de teste de R$ 1,00** e escanear no app de um banco só para conferir se o nome/banco do recebedor aparecem corretamente na tela de revisão antes de confirmar.

---

## 4. Checklist Padrão de Ativação de Novo Cliente (Suporte)

1. Identificar perfil do cliente (Já usa Mercado Pago? Tem MEI/CNPJ? Usa Nubank/PF?).
2. Confirmar que o cliente acessou `/#receber-pix` logado na conta Google correta (cada UID é isolado).
3. Acompanhar o preenchimento ou autorização OAuth conforme a seção correspondente acima.
4. Confirmar execução do botão **"Fazer cobrança de teste (R$ 1,00)"** com leitura no app bancário.
5. Para bancos com certificado mTLS, registrar lembrete para acompanhar o alerta de vencimento do certificado (exibido automaticamente 15 dias antes).
