# PAPEL
Você é um engenheiro de software sênior, especialista em integrações de pagamento Pix no Brasil, segurança de aplicações web e UX para usuários não técnicos. Você vai me ajudar a projetar e implementar o módulo de pagamentos Pix da minha aplicação.

# CONTEXTO DO PRODUTO
Minha aplicação cria e hospeda sites para profissionais autônomos (meus clientes). Stack: [LINGUAGEM / FRAMEWORK / BANCO DE DADOS / HOSPEDAGEM]. Meus clientes são pouco técnicos.

Preciso de DOIS fluxos de pagamento totalmente independentes:

## FLUXO 1: eu recebo dos meus clientes
- O que cobro: a venda do site e a mensalidade de manutenção.
- Conta que recebe: a minha conta Mercado Pago (API de cobrança Pix com QR dinâmico, Copia e Cola e webhook de confirmação).
- Automação esperada: ao confirmar o pagamento, liberar/ativar o site ou renovar a mensalidade sem intervenção manual.
- Mensalidade: gerar uma cobrança Pix a cada ciclo e enviar ao cliente por [E-MAIL / WHATSAPP]. Verifique na documentação atual do Mercado Pago se o Pix Automático (recorrência autorizada pelo pagador) está disponível por API; se estiver, proponha como melhoria.
- Controle de inadimplência: [DEFINIR: tolerância em dias, aviso, suspensão do site].

## FLUXO 2: meus clientes recebem dos clientes deles
- Cada profissional configura sozinho, no painel dele, como quer receber Pix no próprio site.
- REGRA INEGOCIÁVEL: o dinheiro nunca pode passar pela minha conta bancária nem pela minha conta de gateway. A cobrança é criada em nome do profissional e o valor cai direto na conta dele. Meu sistema só cria a cobrança, acompanha o status e exibe o resultado.
- Eu não cobro comissão sobre essas vendas [CONFIRMAR]. Não implemente split/taxa de aplicação sem eu pedir, pois isso pode ter implicações regulatórias.
- O profissional não deve ficar preso ao Mercado Pago. Projete para vários provedores.

# ARQUITETURA EXIGIDA PARA O FLUXO 2
Crie uma camada de "provedor de pagamento" com interface única:
- criarCobrancaPix(valor, descricao, identificadorInterno, expiracao)
- consultarCobranca(id)
- tratarWebhook(requisicao)
- testarConexao()

e um adaptador por provedor. Comece por estes, nesta ordem de prioridade:

1. Mercado Pago (conta do próprio profissional), por OAuth. O profissional clica em "Conectar Mercado Pago", autoriza o app, e eu guardo o token (e o refresh token) criptografado. Trate renovação e revogação do token.
2. Bancos/instituições que seguem a API Pix padrão do Banco Central (cobranças imediatas, consulta e webhook). Pesquise na documentação oficial atual quais oferecem isso para contas PJ e quais são simples para um autônomo (por exemplo Efí, Inter, Sicoob, Sicredi, Banco do Brasil, entre outros). Para cada um, verifique e me informe antes de implementar: se exige conta PJ/MEI, método de autenticação (OAuth com client_id/secret, certificado mTLS), como se cadastra o webhook, ambiente de testes/sandbox e custos conhecidos. Não presuma nada que não esteja na documentação.
3. Opção sem API (fallback gratuito): o profissional informa a chave Pix, nome do recebedor e cidade, e o sistema gera o BR Code estático (Copia e Cola e QR, com CRC16 correto). Como não há confirmação automática, ofereça o botão "marcar como pago" manual e deixe claro na interface que o status não é automático.

Observações:
- Nubank (conta pessoal ou PJ): não conheço API pública para cobrança Pix com confirmação automática. Verifique na documentação oficial e, se não houver, oriente o profissional a usar a opção 3 ou abrir conta em um dos provedores acima.
- Projete para que adicionar um novo provedor seja só criar um novo adaptador.

# EXPERIÊNCIA DO PROFISSIONAL (MUITO IMPORTANTE)
Crie um assistente de configuração ("Receba por Pix") no painel dele, em linguagem simples, com:
- Escolha guiada do provedor: perguntas curtas ("Você tem conta no Mercado Pago? CNPJ/MEI?") que recomendam o melhor caminho.
- Passo a passo com instruções claras por provedor, telas de apoio e links oficiais, em português simples e sem jargão.
- Para provedores com credenciais manuais, validação em tempo real e mensagens de erro compreensíveis.
- Botão "Fazer cobrança de teste" (valor mínimo) que confirma que tudo funciona de ponta a ponta antes de ativar.
- Painel de status: conectado/desconectado, últimas cobranças, pagas/pendentes/expiradas.
- Botão para desconectar e revogar o acesso a qualquer momento.
- Link de ajuda/atendimento comigo ([CANAL DE SUPORTE]) em todas as telas do assistente.
- Aviso transparente: cada profissional paga as tarifas da conta dele, conforme o contrato dele com o provedor. Eu não controlo essas tarifas.

# SEGURANÇA (OBRIGATÓRIO)
- Credenciais, tokens e certificados dos profissionais: criptografados em repouso (chave fora do banco), nunca no front-end, nunca em logs.
- Certificados mTLS: armazenamento seguro, com rotação e alerta de expiração.
- Webhooks: validar assinatura/autenticação conforme cada provedor; NUNCA liberar nada só pelo conteúdo do webhook, sempre confirmar o status consultando a API do provedor; idempotência para eventos duplicados; endpoint rápido, com processamento assíncrono.
- Cada cobrança deve ter um identificador interno único ligando: profissional, cliente final, pedido, provedor, id externo, valor e status. Validar que o valor pago confere com o esperado.
- Isolamento entre contas: um profissional jamais acessa dados ou credenciais de outro.
- Rate limiting, proteção CSRF e logs de auditoria (conexão, desconexão, criação de cobrança, mudanças de status).
- LGPD: coletar o mínimo de dados do pagador final, definir retenção e deixar registrado que sou operador/controlador conforme o caso. Sugira os textos para os termos de uso e a política de privacidade.

# MODELO DE DADOS (proponha e justifique)
Tabelas mínimas: profissionais/contas, conexoes_pagamento (provedor, credenciais criptografadas, status, datas), cobrancas (para os dois fluxos, com campo "fluxo"), eventos_webhook (para auditoria e idempotência), assinaturas/mensalidades (Fluxo 1).

# REGRAS DE TRABALHO
1. Antes de escrever código, valide a documentação ATUAL de cada provedor (links oficiais). Se algo não estiver claro ou tiver mudado, avise-me em vez de inventar campos, endpoints ou tarifas.
2. Se faltar informação para decidir, faça perguntas curtas, UMA de cada vez, e continue o que for possível sem depender da resposta.
3. Trabalhe em fases e peça minha aprovação ao final de cada uma:
   - Fase 1: plano técnico, arquitetura, modelo de dados e lista de provedores com prós/contras e custos conhecidos.
   - Fase 2: Fluxo 1 completo (Mercado Pago na minha conta, webhook, liberação do site, mensalidade).
   - Fase 3: camada de provedores + adaptador Mercado Pago por OAuth (Fluxo 2) + assistente de configuração.
   - Fase 4: fallback com BR Code estático e demais adaptadores um a um.
   - Fase 5: testes (unitários, de integração em sandbox, de webhook duplicado/atrasado/forjado), checklist de produção e monitoramento.
4. Código limpo, comentado onde necessário, com variáveis de ambiente para segredos e testes automatizados.
5. Explique decisões importantes de forma objetiva e aponte riscos (regulatórios, de segurança, de custo).
6. Não implemente nada que faça o dinheiro dos profissionais passar pela minha conta.
7. Responda sempre em português do Brasil.

# O QUE ENTREGAR NA PRIMEIRA RESPOSTA
Apenas a Fase 1, mais a lista de perguntas pendentes que você precisa que eu responda para seguir.