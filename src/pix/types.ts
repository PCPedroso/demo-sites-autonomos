export type PixFlowType = 'plataforma_assinatura' | 'profissional_direto';

export type PixProviderId =
  | 'mercadopago'
  | 'efi'
  | 'inter'
  | 'bb'
  | 'sicoob'
  | 'sicredi'
  | 'brcode_estatico';

export type PixChargeStatus =
  | 'pendente'
  | 'pago'
  | 'expirado'
  | 'cancelado'
  | 'estornado';

export type PixConnectionStatus =
  | 'desconectado'
  | 'conectado'
  | 'erro_token'
  | 'certificado_expirado';

export type SubscriptionBillingKind = 'implantacao' | 'mensalidade';

export type SubscriptionStatus =
  | 'ativa'
  | 'aguardando_pagamento'
  | 'em_atraso'
  | 'suspensa'
  | 'cancelada';

export interface PixProviderCatalogItem {
  id: PixProviderId;
  name: string;
  shortLabel: string;
  priorityOrder: number;
  supportsAutoConfirmation: boolean;
  requiresPjOrMei: boolean;
  acceptsCpf: boolean;
  authMethod: 'oauth2' | 'oauth2_mtls' | 'none_static_brcode';
  authMethodLabel: string;
  webhookSetupSummary: string;
  sandboxAvailable: boolean;
  knownFeesSummary: string;
  pros: string[];
  cons: string[];
  recommendedFor: string;
  officialDocsUrl: string;
  officialPortalUrl: string;
  setupSteps: string[];
}

export interface PixConnectionSummary {
  profissionalUid: string;
  profissionalEmail: string;
  profissionalNome: string;
  provedor: PixProviderId | null;
  provedorLabel: string;
  status: PixConnectionStatus;
  supportsAutoConfirmation: boolean;
  sandbox: boolean;
  chavePixMasked: string;
  nomeRecebedor: string;
  cidadeRecebedora: string;
  contaExternaIdMasked: string;
  tokenExpiraEmIso: string | null;
  certificadoExpiraEmIso: string | null;
  certificadoProximoVencimento: boolean;
  ultimaValidacaoIso: string | null;
  ultimoErro: string | null;
  testChargeConfirmed: boolean;
  atualizadoEmIso: string | null;
}

export interface PixChargeRecord {
  identificadorInterno: string;
  fluxo: PixFlowType;
  profissionalUid: string;
  profissionalNome: string;
  clienteFinalNome: string;
  clienteFinalDocumentoHint: string;
  pedidoId: string;
  descricao: string;
  provedor: PixProviderId;
  idExterno: string;
  txid: string;
  valorCentavos: number;
  valorPagoCentavos: number | null;
  status: PixChargeStatus;
  automatico: boolean;
  isTeste: boolean;
  qrCode: string;
  qrCodeBase64: string;
  ticketUrl: string;
  expiraEmIso: string;
  pagoEmIso: string | null;
  criadoEmIso: string;
  atualizadoEmIso: string;
}

export interface PixWebhookEventRecord {
  eventId: string;
  dedupeKey: string;
  provedor: PixProviderId;
  fluxo: PixFlowType;
  idExterno: string;
  identificadorInterno: string;
  assinaturaValida: boolean;
  confirmadoNaApi: boolean;
  duplicado: boolean;
  statusAnterior: PixChargeStatus | null;
  statusNovo: PixChargeStatus | null;
  detalhe: string;
  recebidoEmIso: string;
}

export interface PixSubscriptionRecord {
  id: string;
  profissionalUid: string;
  profissionalEmail: string;
  profissionalNome: string;
  siteSlug: string;
  projetoId: string;
  tipoAtual: SubscriptionBillingKind;
  valorImplantacaoCentavos: number;
  valorMensalidadeCentavos: number;
  cicloAtual: string; // YYYY-MM
  vencimentoIso: string;
  toleranciaDias: number;
  status: SubscriptionStatus;
  siteLiberado: boolean;
  avisoInadimplenciaEnviadoEmIso: string | null;
  ultimaCobrancaId: string | null;
  criadoEmIso: string;
  atualizadoEmIso: string;
}

export interface PixAuditLogEntry {
  id: string;
  fluxo: PixFlowType | 'sistema';
  profissionalUid: string;
  atorEmail: string;
  acao:
    | 'conexao_iniciada'
    | 'conexao_ativada'
    | 'conexao_falhou'
    | 'conexao_revogada'
    | 'token_renovado'
    | 'cobranca_criada'
    | 'cobranca_teste_criada'
    | 'pagamento_confirmado_api'
    | 'pagamento_marcado_manual'
    | 'webhook_rejeitado'
    | 'webhook_duplicado'
    | 'assinatura_criada'
    | 'site_liberado'
    | 'site_suspenso_inadimplencia';
  detalhe: string;
  criadoEmIso: string;
}

export interface PixFlow1OverviewPayload {
  mercadoPagoConfigured: boolean;
  webhookSecretConfigured: boolean;
  encryptionKeyConfigured: boolean;
  defaultToleranceDays: number;
  pixAutomaticoProposal: {
    status: string;
    apiReference: string;
    summary: string;
  };
  subscriptions: PixSubscriptionRecord[];
  charges: PixChargeRecord[];
  webhookEvents: PixWebhookEventRecord[];
  auditLogs: PixAuditLogEntry[];
}

export interface PixProfessionalOverviewPayload {
  connection: PixConnectionSummary;
  charges: PixChargeRecord[];
  stats: {
    total: number;
    pagas: number;
    pendentes: number;
    expiradas: number;
    totalRecebidoCentavos: number;
  };
  auditLogs: PixAuditLogEntry[];
  mercadoPagoOAuthAvailable: boolean;
  oauthCallbackUrl: string;
  supportChannelHint: string;
}

export const PIX_PROVIDER_CATALOG: readonly PixProviderCatalogItem[] = [
  {
    id: 'mercadopago',
    name: 'Mercado Pago (OAuth)',
    shortLabel: 'Mercado Pago',
    priorityOrder: 1,
    supportsAutoConfirmation: true,
    requiresPjOrMei: false,
    acceptsCpf: true,
    authMethod: 'oauth2',
    authMethodLabel: 'OAuth 2.0 com 1 clique (sem certificado mTLS)',
    webhookSetupSummary:
      'Webhook configurado na aplicação Mercado Pago com assinatura HMAC-SHA256 (x-signature) + confirmação ativa via GET /v1/payments/{id}.',
    sandboxAvailable: true,
    knownFeesSummary:
      'Consulte as taxas vigentes na sua conta Mercado Pago (tarifa típica para Pix via Checkout Transparente costuma ficar próxima de 0,99%, podendo variar por contrato/campanha).',
    pros: [
      'Aceita conta Pessoa Física (CPF), MEI e CNPJ.',
      'Conexão com 1 clique via OAuth — o profissional não precisa gerar certificados.',
      'Confirmação automática em segundos com QR Code dinâmico e Copia e Cola.',
    ],
    cons: [
      'Cobra tarifa percentual por transação conforme contrato da conta Mercado Pago.',
      'Token OAuth expira em ~180 dias (renovado automaticamente com refresh_token).',
    ],
    recommendedFor: 'Profissionais sem CNPJ ou que querem conectar em 1 minuto sem lidar com certificados.',
    officialDocsUrl: 'https://www.mercadopago.com.br/developers/pt/docs/checkout-api/integration-configuration/integrate-with-pix',
    officialPortalUrl: 'https://www.mercadopago.com.br/developers/panel/app',
    setupSteps: [
      'Clique em "Conectar Mercado Pago" no assistente.',
      'Entre na sua conta Mercado Pago na janela segura que será aberta e autorize a integração.',
      'Faça uma cobrança de teste (valor mínimo) para confirmar que o QR Code cai direto na sua conta.',
    ],
  },
  {
    id: 'efi',
    name: 'Efí Bank (API Pix Bacen)',
    shortLabel: 'Efí Bank',
    priorityOrder: 2,
    supportsAutoConfirmation: true,
    requiresPjOrMei: true,
    acceptsCpf: false,
    authMethod: 'oauth2_mtls',
    authMethodLabel: 'OAuth 2.0 + Certificado Digital mTLS (.pem/.p12 gerado no painel)',
    webhookSetupSummary:
      'Registro via PUT /v2/webhook/{chavePix} com validação mTLS mútua usando cadeia pública da Efí.',
    sandboxAvailable: true,
    knownFeesSummary:
      'Conta digital gratuita; tarifa por Pix recebido via API varia conforme plano PJ/MEI vigente na Efí (consulte a tabela oficial antes de ativar).',
    pros: [
      'Excelente portal de desenvolvedores e emissão gratuita do certificado mTLS direto no painel.',
      'Segue rigorosamente o padrão API Pix v2 do Banco Central (cobrança imediata /v2/cob).',
      'Ambiente sandbox dedicado (pix-h.api.efipay.com.br).',
    ],
    cons: [
      'Exige conta PJ ou MEI ativa.',
      'Requer envio de certificado mTLS (o sistema alerta antes de vencer).',
    ],
    recommendedFor: 'Profissionais MEI/PJ que querem API Pix padrão Banco Central com certificado gratuito no painel.',
    officialDocsUrl: 'https://dev.efipay.com.br/docs/api-pix/credenciais',
    officialPortalUrl: 'https://app.sejaefi.com.br/',
    setupSteps: [
      'Abra sua conta PJ/MEI na Efí Bank e acesse API > Aplicações.',
      'Crie uma aplicação com escopo Pix e baixe o certificado mTLS (.pem) + Client ID e Client Secret.',
      'Informe sua chave Pix cadastrada na Efí, cole as credenciais e valide com uma cobrança de teste.',
    ],
  },
  {
    id: 'inter',
    name: 'Banco Inter Empresas (API Pix Bacen)',
    shortLabel: 'Banco Inter',
    priorityOrder: 3,
    supportsAutoConfirmation: true,
    requiresPjOrMei: true,
    acceptsCpf: false,
    authMethod: 'oauth2_mtls',
    authMethodLabel: 'OAuth 2.0 + Certificado mTLS gerado no Internet Banking PJ',
    webhookSetupSummary:
      'Cadastro via PUT /pix/v2/webhook/{chavePix} autenticado com mTLS.',
    sandboxAvailable: true,
    knownFeesSummary:
      'Consulte o pacote de tarifas da conta Inter Empresas vigente para Pix via API (algumas categorias possuem pacote gratuito ou tarifa fixa por cobrança).',
    pros: [
      'Integração nativa pelo Internet Banking PJ sem precisar comprar e-CNPJ externo.',
      'Segue o padrão oficial Bacen (/pix/v2/cob).',
    ],
    cons: [
      'Exige conta Inter Empresas (MEI/CNPJ).',
      'Exige certificado mTLS e ativação do módulo de integrações.',
    ],
    recommendedFor: 'Profissionais MEI/PJ que já operam com Banco Inter Empresas.',
    officialDocsUrl: 'https://developers.inter.co/references/pix',
    officialPortalUrl: 'https://empresas.bancointer.com.br/',
    setupSteps: [
      'Acesse o Internet Banking Inter Empresas > Soluções para sua empresa > Integrações.',
      'Crie uma nova integração Pix, gere o certificado e anote Client ID e Client Secret.',
      'Informe os dados no assistente e execute a cobrança de teste.',
    ],
  },
  {
    id: 'bb',
    name: 'Banco do Brasil (API Pix Bacen)',
    shortLabel: 'Banco do Brasil',
    priorityOrder: 4,
    supportsAutoConfirmation: true,
    requiresPjOrMei: true,
    acceptsCpf: false,
    authMethod: 'oauth2_mtls',
    authMethodLabel: 'OAuth 2.0 + Developer App Key + Certificado mTLS',
    webhookSetupSummary:
      'Registro de webhook vinculado à chave Pix via API Pix v2 + mTLS.',
    sandboxAvailable: true,
    knownFeesSummary:
      'Tarifas corporativas por Pix recebido conforme pacote PJ/convênio da agência.',
    pros: [
      'Alta robustez para empresas consolidadas e clínicas com grande volume.',
      'Sandbox gratuito no Portal Developers BB.',
    ],
    cons: [
      'Exige conta PJ, Developer Application Key e trâmites de liberação no portal corporativo.',
      'Pode exigir certificado ICP-Brasil (e-CNPJ A1) com custo anual externo.',
    ],
    recommendedFor: 'Empresas com conta PJ ativa no Banco do Brasil e certificado A1.',
    officialDocsUrl: 'https://developers.bb.com.br/home',
    officialPortalUrl: 'https://developers.bb.com.br/',
    setupSteps: [
      'Cadastre sua aplicação no Portal Developers BB e solicite liberação da API Pix para sua conta PJ.',
      'Configure o certificado mTLS exigido e obtenha Client ID, Client Secret e gw-dev-app-key.',
      'Informe os dados e teste antes de ativar.',
    ],
  },
  {
    id: 'sicoob',
    name: 'Sicoob (API Pix Bacen)',
    shortLabel: 'Sicoob',
    priorityOrder: 5,
    supportsAutoConfirmation: true,
    requiresPjOrMei: true,
    acceptsCpf: false,
    authMethod: 'oauth2_mtls',
    authMethodLabel: 'OAuth 2.0 + Certificado Digital mTLS',
    webhookSetupSummary:
      'Cadastro via endpoint padrão /webhook/{chave} após liberação da cooperativa.',
    sandboxAvailable: true,
    knownFeesSummary:
      'Tarifas definidas por cada cooperativa Sicoob para conta PJ/MEI.',
    pros: [
      'Atendimento próximo da cooperativa local.',
      'Segue o padrão API Pix do Banco Central.',
    ],
    cons: [
      'Exige solicitar liberação da API Pix junto à sua cooperativa antes de usar.',
    ],
    recommendedFor: 'Cooperados PJ/MEI do Sicoob com API liberada pela cooperativa.',
    officialDocsUrl: 'https://developers.sicoob.com.br/portal/',
    officialPortalUrl: 'https://developers.sicoob.com.br/portal/',
    setupSteps: [
      'Solicite à sua cooperativa Sicoob a habilitação da API Pix PJ.',
      'Cadastre o aplicativo no Portal de Desenvolvedores Sicoob e vincule seu certificado.',
      'Insira Client ID, chave Pix e certificado no assistente.',
    ],
  },
  {
    id: 'sicredi',
    name: 'Sicredi (API Pix Bacen)',
    shortLabel: 'Sicredi',
    priorityOrder: 6,
    supportsAutoConfirmation: true,
    requiresPjOrMei: true,
    acceptsCpf: false,
    authMethod: 'oauth2_mtls',
    authMethodLabel: 'OAuth 2.0 + Certificado via CSR no Portal do Desenvolvedor',
    webhookSetupSummary:
      'Registro de webhook padrão Bacen após assinatura do termo de adesão.',
    sandboxAvailable: true,
    knownFeesSummary:
      'Tarifas definidas conforme pacote PJ da cooperativa Sicredi.',
    pros: [
      'Forte presença regional e suporte consultivo da cooperativa.',
      'Padrão oficial Banco Central.',
    ],
    cons: [
      'Exige assinatura de termo de adesão na cooperativa e emissão de certificado via CSR.',
    ],
    recommendedFor: 'Cooperados PJ/MEI do Sicredi.',
    officialDocsUrl: 'https://developer.sicredi.com.br/',
    officialPortalUrl: 'https://developer.sicredi.com.br/',
    setupSteps: [
      'Assine o termo de adesão à API Pix junto à sua agência Sicredi.',
      'Registre o pedido de certificado (CSR) e gere suas credenciais no Portal do Desenvolvedor Sicredi.',
      'Preencha os campos no assistente e faça a cobrança de teste.',
    ],
  },
  {
    id: 'brcode_estatico',
    name: 'Chave Pix sem API (BR Code Estático Gratuito)',
    shortLabel: 'Chave Pix (Manual)',
    priorityOrder: 7,
    supportsAutoConfirmation: false,
    requiresPjOrMei: false,
    acceptsCpf: true,
    authMethod: 'none_static_brcode',
    authMethodLabel: 'Sem API e sem senhas bancárias — usa apenas sua Chave Pix pública',
    webhookSetupSummary:
      'Sem webhook: o pagamento cai direto na sua conta, e você confirma clicando em "Marcar como pago".',
    sandboxAvailable: false,
    knownFeesSummary:
      'Zero custo adicional da plataforma e gratuito para contas PF (ou conforme regra do seu banco para PJ).',
    pros: [
      'Funciona com QUALQUER banco brasileiro (Nubank, Caixa, Itaú, Bradesco, Santander, PicPay etc.).',
      'Não exige CNPJ, certificado ou criação de conta desenvolvedor.',
      'Gera QR Code válido no padrão EMV do Banco Central com CRC16 e valor preenchido.',
    ],
    cons: [
      'Confirmação NÃO é automática: o profissional confere o extrato/comprovante e marca como pago no painel.',
    ],
    recommendedFor:
      'Quem usa Nubank (PF ou PJ), bancos sem API pública ou prefere começar em 30 segundos sem burocracia.',
    officialDocsUrl: 'https://www.bcb.gov.br/estabilidadefinanceira/pix',
    officialPortalUrl: '',
    setupSteps: [
      'Informe sua Chave Pix (CPF, CNPJ, e-mail, celular ou chave aleatória).',
      'Digite exatamente o nome do titular e a cidade (sem acentos, até 25/15 letras).',
      'Gere uma cobrança de teste e escaneie no app do seu banco para conferir seu nome antes de publicar.',
    ],
  },
];

export const NUBANK_GUIDANCE_NOTE = {
  title: 'Usa Nubank (conta pessoal ou PJ)?',
  summary:
    'O Nubank não disponibiliza API Pix pública aberta para criação de cobranças dinâmicas com confirmação automática por webhook em sistemas de terceiros.',
  recommendation:
    'Você tem duas opções simples: usar o modo gratuito "Chave Pix sem API (BR Code Estático)" agora mesmo com sua chave do Nubank, ou conectar uma conta Mercado Pago / Efí / Inter caso queira confirmação automática.',
};

export const PIX_LGPD_POLICY = {
  dataMinimization:
    'Coletamos apenas o mínimo necessário para identificar o pagamento: identificador interno da cobrança, valor, status e, quando informado pelo pagador/banco, nome resumido ou referência do pedido. Credenciais bancárias e tokens OAuth são armazenados exclusivamente no servidor, criptografados em repouso (AES-256-GCM).',
  retention:
    'Registros de cobranças, logs de auditoria e eventos de webhook são mantidos pelo período necessário para conciliação financeira, suporte e cumprimento de obrigações legais/fiscais (prazo padrão de 5 anos para comprovantes financeiros e 6 meses para eventos técnicos de webhook), sendo anonimizados ou descartados após o encerramento da conta quando não houver obrigação legal.',
  rolesFluxo1:
    'No Fluxo 1 (venda do site e mensalidade de manutenção), a plataforma atua como Controladora dos dados de cobrança e assinatura do cliente.',
  rolesFluxo2:
    'No Fluxo 2 (cobranças emitidas no site do profissional para seus clientes finais), o profissional é o Controlador dos dados de seus clientes e o recebedor direto dos valores em sua conta, atuando a plataforma apenas como Operadora tecnológica que gera a cobrança e exibe o status.',
  suggestedTermsParagraph:
    'Cláusula de Pagamentos Pix (Sugestão para Termos de Uso): O módulo "Receba por Pix" permite ao Profissional conectar sua própria conta em provedor autorizado (Mercado Pago, banco compatível com API Pix do Banco Central ou chave Pix estática). Os valores pagos pelos clientes finais são liquidados diretamente na conta do Profissional, sem transitar por contas da Plataforma. Cada Profissional é integralmente responsável pelas tarifas de sua instituição financeira, emissão de eventuais recibos/notas fiscais e conferência de pagamentos no modo estático manual.',
  suggestedPrivacyParagraph:
    'Cláusula LGPD para Pagamentos Pix (Sugestão para Política de Privacidade): Para emissão e conciliação de cobranças Pix, tratamos dados mínimos da transação (valor, descrição, identificador único e status) com base na execução de contrato (art. 7º, V, LGPD). Tokens OAuth e certificados digitais dos profissionais são criptografados com chave isolada fora do banco de dados e jamais são expostos no navegador. Em cobranças emitidas pelos sites dos profissionais (Fluxo 2), o respectivo profissional figura como Controlador e a Plataforma como Operadora técnica.',
};

export function getProviderCatalogItem(id: PixProviderId): PixProviderCatalogItem {
  return (
    PIX_PROVIDER_CATALOG.find((item) => item.id === id) ||
    PIX_PROVIDER_CATALOG[PIX_PROVIDER_CATALOG.length - 1]
  );
}
