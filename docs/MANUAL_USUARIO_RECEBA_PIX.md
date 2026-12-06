# Manual do Usuário — Como Configurar o "Receba por Pix" no Seu Site

Este passo a passo mostra tudo o que **você precisa fazer** para receber pagamentos por Pix dos seus pacientes ou clientes diretamente na sua conta, usando o assistente **"Receba por Pix"**.

> **Transparência total:**
> - Todo pagamento cai **diretamente na sua conta bancária ou Mercado Pago** — o dinheiro nunca passa pela conta da nossa plataforma.
> - **0% de comissão da plataforma:** não cobramos taxa por venda ou atendimento recebido. Você paga apenas as tarifas normais da sua própria conta no banco/provedor.

---

## 1. Qual opção escolher? (Guia Rápido)

| Seu perfil hoje | Melhor opção no assistente | Confirmação de pagamento |
|---|---|---|
| **Já tenho ou posso abrir conta gratuita no Mercado Pago** (CPF, MEI ou CNPJ) | **Mercado Pago (OAuth 1 clique)** | **Automática** em segundos (sem certificados) |
| **Tenho MEI ou CNPJ e quero receber direto na minha conta bancária com baixa automática** | **Efí Bank, Banco Inter, Banco do Brasil, Sicoob ou Sicredi** | **Automática** (exige credenciais e certificado do banco) |
| **Uso Nubank (PF ou PJ), Caixa, Itaú, Bradesco, Santander, PicPay — ou quero ativar em 30 segundos sem burocracia** | **Chave Pix sem API (BR Code Estático Gratuito)** | **Manual** (você olha seu extrato/comprovante e clica em *"Marcar como pago"*) |

---

## 2. Como abrir o assistente

1. Acesse a Aplicação Mestre e faça login com a **sua conta Google**.
2. Abra **Preferências e conta Google → aba "Receba por Pix"** (ou acesse direto pelo atalho **`/#receber-pix`** ou pelo **Portal do Parceiro**).
3. Responda às duas perguntas iniciais (*"Você já tem conta no Mercado Pago?"* e *"Você possui CNPJ ou MEI ativo?"*) para ver a sugestão recomendada, ou clique diretamente no provedor desejado.

---

## 3. O que você precisa fazer em cada provedor

### Opção A — Mercado Pago (Mais rápida e recomendada)
*Aceita CPF, MEI e CNPJ. Não exige certificados nem conhecimentos técnicos.*

1. Caso ainda não tenha conta, baixe o app **Mercado Pago** e crie sua conta gratuitamente (verifique seu documento no app para liberar recebimentos Pix).
2. No assistente **"Receba por Pix"**, selecione **Mercado Pago** e clique no botão azul **Conectar Mercado Pago (OAuth)**.
3. Na janela do Mercado Pago que abrir, faça login na sua conta e clique em **Autorizar / Permitir**.
4. A janela fechará sozinha mostrando **Conectado**.
5. Vá para o **Passo 4 (Teste obrigatório de R$ 1,00)** abaixo!

---

### Opção B — Efí Bank (MEI ou CNPJ)
*Ideal para quem quer conta digital PJ com certificado gratuito emitido direto no painel.*

1. Tenha uma conta **PJ ou MEI ativa** na Efí Bank (`app.sejaefi.com.br`) com uma **chave Pix cadastrada**.
2. No painel da Efí na internet, acesse **API → Aplicações** e crie uma nova aplicação marcando as permissões de **Pix** (`cob.write`, `cob.read`, `pix.read`).
3. Anote o **Client ID** e o **Client Secret** exibidos.
4. No menu **API → Meus Certificados**, gere e baixe seu certificado digital (de preferência primeiro o de Homologação para testar, depois o de Produção).
   - *Atenção:* se a Efí baixar um arquivo único terminado em **`.p12`**, peça auxílio ao nosso suporte ou converta para os dois arquivos de texto **`.pem`** (certificado público e chave privada) antes de colar no formulário.
5. No nosso assistente, selecione **Efí Bank**, preencha **Client ID**, **Client Secret**, sua **Chave Pix**, a validade do certificado, cole o conteúdo dos dois arquivos `.pem`, marque *Sandbox* se estiver usando o certificado de homologação e clique em **Validar e salvar credenciais**.

---

### Opção C — Banco Inter Empresas (MEI ou CNPJ)
*Disponível apenas para conta Inter Empresas (não funciona na conta pessoa física comum).*

1. Acesse o **Internet Banking Inter Empresas** pelo computador (`empresas.bancointer.com.br`).
2. Entre em **Soluções para sua empresa → Integrações** e crie uma nova integração marcando as permissões da **API Pix**.
3. **Atenção:** na hora que o Inter mostrar o **Client ID**, o **Client Secret** e os arquivos do certificado (`.crt`/`.pem` e chave privada `.key`/`.pem`), salve tudo em local seguro antes de fechar a tela (o sistema do banco não mostra o segredo novamente depois).
4. Selecione **Banco Inter** no nosso assistente, cole o Client ID, Client Secret, sua chave Pix do Inter e o conteúdo do certificado público e da chave privada, e clique em **Validar e salvar credenciais**.

---

### Opção D — Banco do Brasil (Conta PJ)
*Recomendado para empresas e clínicas que já operam com convênio PJ no Banco do Brasil.*

1. Fale com seu gerente ou acesse o **Portal Developers BB** (`developers.bb.com.br`) para habilitar o uso da **API Pix** na sua conta jurídica.
2. Cadastre sua aplicação no Portal Developers BB e anote **3 códigos**:
   - **Client ID**
   - **Client Secret**
   - **Developer Application Key (`gw-dev-app-key`)**
3. Providencie o certificado digital exigido pelo BB (normalmente **e-CNPJ A1** no padrão ICP-Brasil, no formato `.pem` público + chave privada).
4. No assistente, escolha **Banco do Brasil**, preencha todos os campos (incluindo o campo *Developer Application Key*) e clique em **Validar e salvar credenciais**.

---

### Opção E — Sicoob e Sicredi (Cooperados MEI ou CNPJ)

- **Se você usa Sicoob:**
  1. Primeiro peça ao atendimento da sua **cooperativa Sicoob** para **liberar a API Pix PJ** na sua conta.
  2. Depois acesse `developers.sicoob.com.br/portal/`, crie a aplicação, vincule seu certificado e pegue o **Client ID**, **Client Secret** e os dois arquivos **`.pem`**.
  3. Informe esses dados na aba **Sicoob** do assistente e valide.

- **Se você usa Sicredi:**
  1. Assine o **Termo de Adesão à API Pix** junto à sua agência Sicredi.
  2. No portal `developer.sicredi.com.br`, gere o certificado enviando o pedido (CSR — se precisar de ajuda para gerar o arquivo CSR, acione nosso suporte), obtenha **Client ID** e **Client Secret**.
  3. Cole o certificado assinado, a sua chave privada, os códigos e sua chave Pix na aba **Sicredi** do assistente.

---

### Opção F — Chave Pix sem API (Nubank, Caixa, Itaú, Bradesco, Santander, PicPay etc.)
*Mais simples de todas, 100% gratuita e funciona com qualquer banco do Brasil — sem CNPJ e sem certificado.*

> **Por que clientes do Nubank usam esta opção?** O Nubank não oferece API Pix pública para terceiros confirmarem pagamentos de fora do app. Por isso, esta opção gera um QR Code oficial válido direto para sua chave do Nubank (ou você pode conectar uma conta gratuita do Mercado Pago se quiser baixa automática).

1. Escolha **Chave Pix (Manual)** no assistente.
2. Digite sua **Chave Pix** exata (CPF, CNPJ, e-mail, celular com `+55` e DDD, ou chave aleatória).
3. Digite o **Nome do titular** exatamente como quer exibir (máx. 25 letras, sem acentos) e a **Cidade** (máx. 15 letras, sem acentos).
4. Clique em **Salvar chave Pix gratuita**.
5. **Como você confirma os pagamentos no dia a dia:** quando um cliente pagar usando o QR Code gerado, o dinheiro cai direto na sua conta; você confere no extrato do app do seu banco e clica no botão verde **"Marcar como pago"** na lista de cobranças do painel.

---

## 4. Passo Obrigatório: Teste de Segurança de R$ 1,00

Logo depois de conectar qualquer uma das opções acima:

1. No painel de status do assistente, clique em **Fazer cobrança de teste (R$ 1,00)**.
2. Abra o **app de qualquer banco** no seu celular e aponte a câmera para o QR Code na tela (ou use o *Copia e Cola*).
3. **Você nem precisa concluir o pagamento** se estiver apenas conferindo no modo estático — olhe na tela de confirmação do aplicativo do banco se aparecem:
   - O **seu nome completo / razão social** correto;
   - A **sua instituição financeira** correta;
   - O valor de **R$ 1,00**.
4. Se estiver tudo certo, sua integração está pronta! *(Se você escolheu um provedor automático e quiser testar a baixa automática de ponta a ponta, pode concluir o Pix de R$ 1,00 e ver o status mudar para **Pago** automaticamente).*

---

## 5. Cuidados do Dia a Dia e Dúvidas Rápidas

- **Precisa trocar de banco ou desligar o Pix?** Clique em **Desconectar** no topo do assistente a qualquer momento — suas credenciais anteriores são apagadas imediatamente com segurança.
- **Uso de certificado mTLS (bancos PJ):** certificados têm validade (geralmente 1 ano). O próprio assistente mostrará um aviso amarelo **15 dias antes do vencimento** para você gerar um novo no painel do banco sem interromper seus recebimentos.
- **Precisa de ajuda para configurar ou converter um certificado?** Clique no botão **"Precisa de ajuda? Falar com suporte"** no topo do próprio assistente.
