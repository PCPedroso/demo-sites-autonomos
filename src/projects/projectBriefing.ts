import {
  PACKAGE_LABELS,
  PROFESSION_LABELS,
  sanitizeText,
  type PackageInterest,
  type ProfessionKey,
} from '../analytics/metrics.ts';

export const PROJECT_STATUSES = [
  'rascunho',
  'enviado',
  'em_analise',
  'aguardando_aprovacao',
  'aprovado',
  'em_producao',
  'entregue',
  'arquivado',
] as const;

export const PROJECT_ORIGIN_MODES = [
  'solicitacao_cliente',
  'manual_admin',
  'simulacao_admin',
] as const;

export const PROJECT_PROFESSIONS = [
  'advogado',
  'engenheiro',
  'fisioterapeuta',
  'personal',
  'nutricionista',
  'psicologo',
  'arquiteto',
  'contador',
  'outro',
] as const;

export const SERVICE_MODALITIES = ['presencial', 'online', 'hibrido'] as const;
export const PROOF_SECTION_MODES = ['depoimentos', 'bloco_etico'] as const;
export const FONT_STYLES = ['editorial_serif', 'tecnica_sans'] as const;
export const HERO_FX_CHOICES = ['hibrido', 'constelacao', 'grade3d', 'aurora', 'estatico'] as const;
export const DOMAIN_PREFERENCES = ['ai_studio_gratuito', 'dominio_proprio'] as const;
export const FORM_BEHAVIORS = ['whatsapp_formatado', 'email_gratuito', 'outro'] as const;
export const PHOTO_STATUSES = [
  'tenho_pronta',
  'enviar_no_atendimento',
  'preciso_orientacao',
] as const;

export const EXTRA_FEATURE_KEYS = [
  'paginas_extras',
  'blog_artigos',
  'agendamento_online',
  'integracoes_crm',
  'recursos_interativos',
  'analytics_pixel',
  'identidade_copy',
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type ProjectOriginMode = (typeof PROJECT_ORIGIN_MODES)[number];
export type ProjectProfessionKey = (typeof PROJECT_PROFESSIONS)[number];
export type ServiceModality = (typeof SERVICE_MODALITIES)[number];
export type ProofSectionMode = (typeof PROOF_SECTION_MODES)[number];
export type FontStyleChoice = (typeof FONT_STYLES)[number];
export type HeroFxChoice = (typeof HERO_FX_CHOICES)[number];
export type DomainPreference = (typeof DOMAIN_PREFERENCES)[number];
export type FormBehavior = (typeof FORM_BEHAVIORS)[number];
export type PhotoStatus = (typeof PHOTO_STATUSES)[number];
export type ExtraFeatureKey = (typeof EXTRA_FEATURE_KEYS)[number];

export interface ProjectStatItem {
  value: string;
  label: string;
}

export interface ProjectServiceItem {
  icon: string;
  title: string;
  description: string;
}

export interface ProjectStepItem {
  title: string;
  description: string;
}

export interface ProjectTestimonialItem {
  initials: string;
  author: string;
  context: string;
  quote: string;
}

export interface ProjectFaqItem {
  question: string;
  answer: string;
}

export interface NeedsCopyHelpMap {
  about: boolean;
  services: boolean;
  steps: boolean;
  faq: boolean;
}

export interface ProjectBriefingInput {
  requestCode: string;
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  originMode: ProjectOriginMode;
  status: ProjectStatus;
  submittedAtIso: string;
  approvedAtIso: string;
  deliveredUrl: string;
  stagingSlug: string;
  stagingShareToken: string;
  adminReviewNote: string;
  clientRevisionNote: string;

  // Bloco 1 — Área e Posicionamento
  professionKey: ProjectProfessionKey;
  customProfessionLabel: string;
  serviceModality: ServiceModality;
  cityState: string;

  // Bloco 2 — Identidade e Autoridade
  displayName: string;
  shortBrand: string;
  specialtyHeadline: string;
  councilCode: string;
  heroTitle: string;
  heroSubtitle: string;
  statIndicators: ProjectStatItem[];
  aboutTitle: string;
  aboutBio: string;
  aboutHighlights: string[];

  // Bloco 3 — Contato, Domínio e Redes
  whatsappNumber: string;
  whatsappPrefill: string;
  phoneNumber: string;
  contactEmail: string;
  fullAddress: string;
  hideExactAddress: boolean;
  serviceHours: string;
  instagramUrl: string;
  linkedinUrl: string;
  otherSocialUrl: string;
  domainPreference: DomainPreference;
  desiredDomain: string;
  formBehavior: FormBehavior;

  // Bloco 4 — Conteúdo da Página
  servicesIntro: string;
  services: ProjectServiceItem[];
  steps: ProjectStepItem[];
  proofSectionMode: ProofSectionMode;
  testimonials: ProjectTestimonialItem[];
  ethicalBlockTitle: string;
  ethicalItems: string[];
  faqs: ProjectFaqItem[];
  needsCopyHelp: NeedsCopyHelpMap;

  // Bloco 5 — Aparência e Mídia
  initialColorMode: 'dark' | 'light';
  allowThemeToggle: boolean;
  accentColorHex: string;
  fontStyle: FontStyleChoice;
  heroFxMode: HeroFxChoice;
  showHeroEmblem: boolean;
  emblemOpacity: number;
  photoStatus: PhotoStatus;
  photoUrl: string;

  // Bloco 6 — Escopo Contratado
  packageInterest: PackageInterest;
  extraFeatures: string[];
  acceptFooterCredit: boolean;
  additionalNotes: string;
}

export interface ProjectBriefing extends ProjectBriefingInput {
  id: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StagingShareLinkRecord {
  token: string;
  requestId: string;
  ownerUid: string;
  stagingSlug: string;
  active: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export const PILOT_STAGING_SLUGS = [
  {
    slug: 'eng-marcelo-tavares',
    label: 'Eng. Marcelo Tavares (Piloto Engenheiro)',
    professionKey: 'engenheiro' as const,
  },
] as const;

export function sanitizeStagingSlug(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  if (cleaned.length < 2) return '';
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleaned) ? cleaned : '';
}

export function suggestStagingSlugFromName(
  displayName: unknown,
  fallbackCode?: unknown,
): string {
  if (typeof displayName === 'string' && displayName.trim()) {
    const ascii = displayName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const fromName = sanitizeStagingSlug(ascii);
    if (fromName) return fromName;
  }
  const fromCode = sanitizeStagingSlug(fallbackCode);
  return fromCode || 'projeto-homologacao';
}

export function sanitizeShareToken(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length >= 24 && cleaned.length <= 64 ? cleaned : '';
}

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  rascunho: 'Rascunho',
  enviado: 'Enviado',
  em_analise: 'Em análise',
  aguardando_aprovacao: 'Aguardando sua aprovação',
  aprovado: 'Conteúdo aprovado',
  em_producao: 'Em produção',
  entregue: 'Entregue',
  arquivado: 'Arquivado',
};

export const PROJECT_ORIGIN_LABELS: Record<ProjectOriginMode, string> = {
  solicitacao_cliente: 'Solicitação de cliente',
  manual_admin: 'Preenchimento manual (Admin)',
  simulacao_admin: 'Simulação de modelo',
};

export const PROJECT_PROFESSION_LABELS: Record<ProjectProfessionKey, string> = {
  advogado: PROFESSION_LABELS.advogado,
  engenheiro: PROFESSION_LABELS.engenheiro,
  fisioterapeuta: PROFESSION_LABELS.fisioterapeuta,
  personal: PROFESSION_LABELS.personal,
  nutricionista: PROFESSION_LABELS.nutricionista,
  psicologo: PROFESSION_LABELS.psicologo,
  arquiteto: PROFESSION_LABELS.arquiteto,
  contador: PROFESSION_LABELS.contador,
  outro: 'Outra profissão',
};

export const SERVICE_MODALITY_LABELS: Record<ServiceModality, string> = {
  presencial: 'Presencial',
  online: 'Online',
  hibrido: 'Presencial e Online',
};

export const DOMAIN_PREFERENCE_LABELS: Record<DomainPreference, string> = {
  ai_studio_gratuito: 'Endereço gratuito (.ai.studio)',
  dominio_proprio: 'Domínio próprio (.com.br / .com)',
};

export const FORM_BEHAVIOR_LABELS: Record<FormBehavior, string> = {
  whatsapp_formatado: 'Redirecionar para WhatsApp formatado',
  email_gratuito: 'Envio gratuito para e-mail (Web3Forms / Formspree)',
  outro: 'Integração personalizada sob orçamento',
};

export const PHOTO_STATUS_LABELS: Record<PhotoStatus, string> = {
  tenho_pronta: 'Já tenho foto / link pronto',
  enviar_no_atendimento: 'Vou enviar pelo atendimento após solicitar',
  preciso_orientacao: 'Preparar espaço reservado para foto',
};

export const EXTRA_FEATURE_LABELS: Record<ExtraFeatureKey, string> = {
  paginas_extras: 'Páginas extras por serviço ou portfólio',
  blog_artigos: 'Blog ou área de artigos educativos',
  agendamento_online: 'Agendamento online (Calendly / Agenda)',
  integracoes_crm: 'Integração com CRM, planilhas ou e-mail dedicado',
  recursos_interativos: 'Calculadoras, questionários ou mapas',
  analytics_pixel: 'Google Analytics (GA4), Tag Manager e Meta Pixel',
  identidade_copy: 'Criação de logotipo ou copywriting completo do zero',
};

export const RESTRICTED_ETHICAL_PROFESSIONS: ReadonlySet<ProjectProfessionKey> = new Set([
  'advogado',
  'psicologo',
]);

export function generateProjectRequestCode(prefix = 'PRJ'): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${num}`;
}

interface ProfessionPresetSeed {
  accentColorHex: string;
  fontStyle: FontStyleChoice;
  defaultDisplayName: string;
  defaultShortBrand: string;
  specialtyHeadline: string;
  councilCode: string;
  cityState: string;
  heroTitle: string;
  heroSubtitle: string;
  statIndicators: ProjectStatItem[];
  aboutTitle: string;
  aboutBio: string;
  aboutHighlights: string[];
  servicesIntro: string;
  services: ProjectServiceItem[];
  steps: ProjectStepItem[];
  proofSectionMode: ProofSectionMode;
  testimonials: ProjectTestimonialItem[];
  ethicalBlockTitle: string;
  ethicalItems: string[];
  faqs: ProjectFaqItem[];
  serviceHours: string;
  fullAddress: string;
}

const PROFESSION_PRESETS: Record<ProfessionKey, ProfessionPresetSeed> = {
  engenheiro: {
    accentColorHex: '#0369A1',
    fontStyle: 'tecnica_sans',
    defaultDisplayName: 'Eng. Marcelo Tavares',
    defaultShortBrand: 'Eng. Marcelo Tavares',
    specialtyHeadline: 'Engenharia Civil, Projetos Estruturais e Laudos Técnicos',
    councilCode: 'CREA-PR 148.920/D',
    cityState: 'Curitiba/PR',
    heroTitle: 'Eng. Marcelo Tavares — Segurança técnica e precisão para sua obra',
    heroSubtitle:
      'Projetos estruturais, laudos com ART e regularização de imóveis seguindo rigorosamente as normas da ABNT.',
    statIndicators: [
      { value: '11+ anos', label: 'de engenharia civil' },
      { value: '230+', label: 'laudos e projetos entregues' },
      { value: '48h', label: 'prazo médio para vistoria' },
    ],
    aboutTitle: 'Rigor técnico com comunicação simples para o cliente',
    aboutBio:
      'Engenheiro Civil com foco em projetos residenciais, inspeção predial e regularização. Traduzo exigências técnicas em decisões práticas para evitar retrabalhos e gastos desnecessários na sua obra.',
    aboutHighlights: [
      'Emissão regular de ART registrada junto ao CREA',
      'Projetos compatibilizados conforme NBR 6118 e normas vigentes',
      'Relatórios fotográficos claros, objetivos e documentados',
    ],
    servicesIntro:
      'Soluções técnicas para quem vai construir, reformar, regularizar um imóvel ou precisa de parecer oficial.',
    services: [
      {
        icon: 'doc',
        title: 'Laudos Técnicos e Vistorias',
        description:
          'Vistoria cautelar de vizinhança, diagnóstico de patologias e pareceres documentados.',
      },
      {
        icon: 'compass',
        title: 'Projetos Estruturais',
        description:
          'Dimensionamento racional em concreto armado e alvenaria para residências e comércios.',
      },
      {
        icon: 'shield',
        title: 'ART para Reforma',
        description:
          'Plano técnico e emissão de ART conforme NBR 16280 exigida por condomínios.',
      },
      {
        icon: 'brief',
        title: 'Regularização de Imóveis',
        description:
          'Levantamento cadastral, plantas e documentação técnica para prefeitura e cartório.',
      },
      {
        icon: 'activity',
        title: 'Inspeção Predial',
        description:
          'Avaliação preventiva de fachadas, impermeabilização e instalações para síndicos.',
      },
      {
        icon: 'users',
        title: 'Acompanhamento de Obra',
        description:
          'Visitas técnicas programadas para conferir execução e fidelidade ao projeto.',
      },
    ],
    steps: [
      {
        title: 'Briefing do imóvel',
        description: 'Você informa a necessidade, localização e documentos já disponíveis.',
      },
      {
        title: 'Visita ou análise',
        description: 'Realizamos vistoria no local ou estudo técnico dos arquivos.',
      },
      {
        title: 'Proposta com prazo',
        description: 'Apresentamos escopo, valor fechado e data de entrega com ART.',
      },
      {
        title: 'Entrega documentada',
        description: 'Arquivos digitais, memoriais e documentos assinados prontos para uso.',
      },
    ],
    proofSectionMode: 'depoimentos',
    testimonials: [
      {
        initials: 'F.L.',
        author: 'Fernando L.',
        context: 'ART de reforma',
        quote:
          'Precisava liberar a reforma do apartamento com o síndico e o documento saiu dentro do prazo.',
      },
      {
        initials: 'P.R.',
        author: 'Patrícia R.',
        context: 'Projeto estrutural',
        quote:
          'O detalhamento das ferragens facilitou muito o trabalho na obra e evitou desperdício.',
      },
      {
        initials: 'J.C.',
        author: 'João C.',
        context: 'Vistoria de imóvel',
        quote:
          'A inspeção antes da compra apontou pontos importantes que ajudaram na negociação.',
      },
    ],
    ethicalBlockTitle: 'Critérios Técnicos e Normas Atendidas',
    ethicalItems: [
      'Atuação registrada no CREA com emissão obrigatória de ART para serviços técnicos.',
      'Observância integral das normas ABNT aplicáveis (NBR 6118, NBR 16280 e NBR 16747).',
      'Transparência em escopo, prazos de vistoria e entregáveis assinados.',
    ],
    faqs: [
      {
        question: 'Preciso de engenheiro para reformar apartamento?',
        answer:
          'Sim, sempre que houver alteração de parede, piso, elétrica ou hidráulica, a NBR 16280 exige plano técnico com ART.',
      },
      {
        question: 'Quanto tempo leva um laudo técnico?',
        answer:
          'Após a vistoria no local, laudos objetivos costumam ser entregues em poucos dias úteis.',
      },
      {
        question: 'Atende projetos em outras cidades?',
        answer:
          'Vistorias presenciais na região metropolitana e projetos estruturais digitais para todo o país.',
      },
    ],
    serviceHours: 'Segunda a sexta, das 08h00 às 18h00',
    fullAddress: 'Rua Sete de Setembro, 4210 — Batel · Curitiba/PR',
  },
  advogado: {
    accentColorHex: '#0F2744',
    fontStyle: 'editorial_serif',
    defaultDisplayName: 'Dr. Henrique Valença',
    defaultShortBrand: 'Valença Advocacia',
    specialtyHeadline: 'Advocacia Cível, Empresarial e Planejamento Patrimonial',
    councilCode: 'OAB/SP 312.480',
    cityState: 'Campinas/SP',
    heroTitle: 'Defesa técnica e orientação jurídica clara para decisões seguras',
    heroSubtitle:
      'Atuação consultiva e contenciosa pautada pela ética profissional, clareza contratual e acompanhamento direto.',
    statIndicators: [
      { value: '12+ anos', label: 'de prática jurídica' },
      { value: '100%', label: 'atendimento direto com o titular' },
      { value: '24h úteis', label: 'retorno inicial de triagem' },
    ],
    aboutTitle: 'Compromisso técnico com atendimento direto e transparente',
    aboutBio:
      'Advogado dedicado à prevenção de litígios e condução estratégica de demandas cíveis e empresariais, com linguagem acessível e respeito estrito ao Código de Ética da OAB.',
    aboutHighlights: [
      'Análise documental detalhada antes de qualquer medida judicial',
      'Comunicação objetiva sobre riscos, prazos e etapas processuais',
      'Sigilo profissional e atendimento presencial ou por videoconferência',
    ],
    servicesIntro: 'Áreas de atuação jurídica com foco em prevenção, contratos e resolução de conflitos.',
    services: [
      {
        icon: 'shield',
        title: 'Contratos e Consultoria',
        description: 'Elaboração, revisão e negociação de contratos civis e empresariais.',
      },
      {
        icon: 'doc',
        title: 'Direito Imobiliário',
        description: 'Due diligence documental, locações, regularizações e distrato.',
      },
      {
        icon: 'brief',
        title: 'Responsabilidade Civil',
        description: 'Orientação e atuação técnica em demandas indenizatórias e obrigacionais.',
      },
      {
        icon: 'users',
        title: 'Sucessões e Inventários',
        description: 'Condução judicial e extrajudicial com planejamento patrimonial.',
      },
    ],
    steps: [
      {
        title: 'Triagem inicial',
        description: 'Você relata o cenário pelos canais oficiais com total confidencialidade.',
      },
      {
        title: 'Análise documental',
        description: 'Conferência técnica dos documentos e alternativas jurídicas cabíveis.',
      },
      {
        title: 'Proposta e condução',
        description: 'Alinhamento transparente de honorários e acompanhamento contínuo.',
      },
    ],
    proofSectionMode: 'bloco_etico',
    testimonials: [],
    ethicalBlockTitle: 'Pilares Éticos e Atendimento Conforme a OAB',
    ethicalItems: [
      'Comunicação estritamente informativa, sem promessas de resultado ou mercantilização.',
      'Sigilo absoluto desde a consulta inicial e preservação integral de documentos.',
      'Honorários formalizados por contrato claro conforme tabela e complexidade do caso.',
    ],
    faqs: [
      {
        question: 'O primeiro atendimento pode ser online?',
        answer: 'Sim, atendemos presencialmente no escritório e por videoconferência em todo o país.',
      },
      {
        question: 'Quais documentos devo separar para a reunião?',
        answer: 'Contratos, notificações, comprovantes e um breve resumo cronológico dos fatos.',
      },
      {
        question: 'Como funciona a cobrança de consulta e honorários?',
        answer: 'Tudo é informado previamente com clareza antes da contratação formal.',
      },
    ],
    serviceHours: 'Segunda a sexta, das 09h00 às 18h00',
    fullAddress: 'Av. José de Souza Campos, 900 — Cambuí · Campinas/SP',
  },
  fisioterapeuta: {
    accentColorHex: '#0F766E',
    fontStyle: 'tecnica_sans',
    defaultDisplayName: 'Dra. Camila Nogueira',
    defaultShortBrand: 'Dra. Camila Nogueira',
    specialtyHeadline: 'Fisioterapia Ortopédica, Reabilitação e Pilates Clínico',
    councilCode: 'CREFITO-3 218.490-F',
    cityState: 'Ribeirão Preto/SP',
    heroTitle: 'Reabilitação individualizada para recuperar movimento e autonomia',
    heroSubtitle:
      'Avaliação funcional detalhada e plano terapêutico baseado em evidências para dor lombar, joelho, ombro e pós-operatório.',
    statIndicators: [
      { value: '9+ anos', label: 'em reabilitação ortopédica' },
      { value: '1:1', label: 'sessões individuais acompanhadas' },
      { value: '50 min', label: 'duração média por atendimento' },
    ],
    aboutTitle: 'Cuidado centrado no paciente e evolução mensurável',
    aboutBio:
      'Fisioterapeuta com atuação clínica voltada à reabilitação musculoesquelética e prevenção de recidivas, unindo terapia manual e exercício terapêutico guiado.',
    aboutHighlights: [
      'Avaliação biomecânica completa na primeira consulta',
      'Plano de reabilitação adaptado à sua rotina e objetivos',
      'Reavaliações periódicas com foco em retorno seguro às atividades',
    ],
    servicesIntro: 'Atendimentos clínicos estruturados para alívio da dor, recuperação funcional e prevenção.',
    services: [
      {
        icon: 'activity',
        title: 'Fisioterapia Ortopédica',
        description: 'Tratamento para coluna, ombro, quadril, joelho e lesões esportivas.',
      },
      {
        icon: 'shield',
        title: 'Reabilitação Pós-Operatória',
        description: 'Protocolos progressivos de mobilidade, força e retorno funcional.',
      },
      {
        icon: 'users',
        title: 'Pilates Clínico',
        description: 'Exercícios supervisionados com foco em estabilidade e postura.',
      },
      {
        icon: 'heart',
        title: 'Prevenção e Ergonomia',
        description: 'Orientações práticas para rotina de trabalho e prática esportiva.',
      },
    ],
    steps: [
      {
        title: 'Agendamento',
        description: 'Escolha do melhor horário via contato direto com triagem breve.',
      },
      {
        title: 'Avaliação funcional',
        description: 'Testes físicos e levantamento do histórico para traçar o plano.',
      },
      {
        title: 'Sessões e evolução',
        description: 'Acompanhamento individual com ajustes progressivos de carga.',
      },
    ],
    proofSectionMode: 'bloco_etico',
    testimonials: [],
    ethicalBlockTitle: 'Abordagem Clínica e Diretrizes Éticas (CREFITO)',
    ethicalItems: [
      'Condutas baseadas em avaliação individualizada e evidência científica atual.',
      'Sem promessas padronizadas de cura ou imagens comparativas sensacionalistas.',
      'Atendimento com privacidade, higiene rigorosa e registro em prontuário.',
    ],
    faqs: [
      {
        question: 'Preciso de encaminhamento médico para agendar?',
        answer: 'Não, você pode agendar avaliação fisioterapêutica diretamente.',
      },
      {
        question: 'O que devo levar na primeira consulta?',
        answer: 'Roupas confortáveis e exames de imagem recentes, caso possua.',
      },
      {
        question: 'Atende planos de saúde ou reembolso?',
        answer: 'Atendimento particular com emissão de recibo/nota para solicitação de reembolso.',
      },
    ],
    serviceHours: 'Segunda a sexta, das 07h30 às 19h30',
    fullAddress: 'Rua Marechal Deodoro, 1420 — Centro · Ribeirão Preto/SP',
  },
  personal: {
    accentColorHex: '#C2410C',
    fontStyle: 'tecnica_sans',
    defaultDisplayName: 'Lucas Mendonça',
    defaultShortBrand: 'Lucas Mendonça',
    specialtyHeadline: 'Personal Trainer, Hipertrofia e Condicionamento Físico',
    councilCode: 'CREF 041.890-G/MG',
    cityState: 'Belo Horizonte/MG',
    heroTitle: 'Treinos sob medida para sua rotina, com técnica e consistência',
    heroSubtitle:
      'Prescrição presencial e consultoria online com acompanhamento de cargas, execução segura e evolução semanal.',
    statIndicators: [
      { value: '8+ anos', label: 'de treinamento personalizado' },
      { value: 'Presencial', label: 'e consultoria por aplicativo' },
      { value: 'Semanal', label: 'acompanhamento e ajustes' },
    ],
    aboutTitle: 'Método estruturado para resultados sustentáveis sem lesões',
    aboutBio:
      'Profissional de Educação Física focado em treinamento de força, emagrecimento saudável e qualidade de vida, com periodização real adaptada ao seu tempo disponível.',
    aboutHighlights: [
      'Avaliação física e de mobilidade antes de iniciar a planilha',
      'Correção postural e controle de progressão de cargas',
      'Suporte direto para dúvidas de execução entre os treinos',
    ],
    servicesIntro: 'Formatos de acompanhamento para quem busca evolução real na academia ou em casa.',
    services: [
      {
        icon: 'activity',
        title: 'Personal Presencial',
        description: 'Acompanhamento individual em tempo real com foco em técnica e intensidade.',
      },
      {
        icon: 'compass',
        title: 'Consultoria Online',
        description: 'Planilha personalizada com vídeos de execução e feedback semanal.',
      },
      {
        icon: 'shield',
        title: 'Treino para Iniciantes',
        description: 'Adaptação gradual para ganhar segurança, força e constância.',
      },
      {
        icon: 'users',
        title: 'Condicionamento e Corrida',
        description: 'Fortalecimento complementar para melhorar fôlego e prevenir sobrecargas.',
      },
    ],
    steps: [
      {
        title: 'Conversa inicial',
        description: 'Definimos objetivos, histórico de lesões e dias disponíveis.',
      },
      {
        title: 'Avaliação e plano',
        description: 'Montagem do ciclo de treino ajustado ao local onde você treina.',
      },
      {
        title: 'Check-ins e ajustes',
        description: 'Revisão periódica de cargas e evolução ao longo das semanas.',
      },
    ],
    proofSectionMode: 'depoimentos',
    testimonials: [
      {
        initials: 'R.S.',
        author: 'Rafael S.',
        context: 'Consultoria online',
        quote:
          'Consegui manter 4 treinos por semana mesmo viajando a trabalho, com ajustes rápidos no plano.',
      },
      {
        initials: 'M.A.',
        author: 'Mariana A.',
        context: 'Personal presencial',
        quote:
          'Aprendi a executar os exercícios sem dor no joelho e ganhei disposição na rotina.',
      },
    ],
    ethicalBlockTitle: 'Compromisso Técnico (CREF)',
    ethicalItems: [
      'Prescrição individual respeitando limites articulares e histórico de saúde.',
      'Orientação baseada em progressão gradual sem promessas irreais.',
      'Acompanhamento contínuo de técnica, volume e recuperação.',
    ],
    faqs: [
      {
        question: 'Funciona para quem nunca treinou musculação?',
        answer: 'Sim, o início é totalmente adaptado com foco em aprendizado dos movimentos.',
      },
      {
        question: 'Como funciona a consultoria online?',
        answer: 'Você recebe os treinos organizados por semana e envia feedbacks para ajustes.',
      },
      {
        question: 'Preciso treinar todos os dias?',
        answer: 'Não. Estruturamos treinos eficientes de 3 a 5 vezes na semana conforme sua agenda.',
      },
    ],
    serviceHours: 'Segunda a sábado, das 06h00 às 21h00',
    fullAddress: 'Rua da Bahia, 1840 — Lourdes · Belo Horizonte/MG',
  },
  nutricionista: {
    accentColorHex: '#15803D',
    fontStyle: 'editorial_serif',
    defaultDisplayName: 'Marina Duarte',
    defaultShortBrand: 'Marina Duarte',
    specialtyHeadline: 'Nutrição Clínica, Reeducação Alimentar e Esportiva',
    councilCode: 'CRN-8 12.640',
    cityState: 'Londrina/PR',
    heroTitle: 'Alimentação possível, leve e planejada para a sua rotina real',
    heroSubtitle:
      'Plano alimentar individualizado sem extremismos, respeitando preferências, exames e horários do seu dia a dia.',
    statIndicators: [
      { value: '7+ anos', label: 'de atendimento clínico' },
      { value: '100%', label: 'cardápio adaptado à sua rotina' },
      { value: '30 dias', label: 'suporte de dúvidas pós-consulta' },
    ],
    aboutTitle: 'Nutrição baseada em ciência e construída com você',
    aboutBio:
      'Nutricionista dedicada à construção de hábitos sustentáveis para saúde metabólica, composição corporal e bem-estar digestivo, unindo escuta ativa e planejamento prático.',
    aboutHighlights: [
      'Plano alimentar entregue com lista de compras e substituições',
      'Leitura e solicitação criteriosa de exames laboratoriais',
      'Atendimento presencial acolhedor ou consulta online completa',
    ],
    servicesIntro: 'Consultas e acompanhamentos nutricionais pensados para resultados duradouros.',
    services: [
      {
        icon: 'heart',
        title: 'Reeducação Alimentar',
        description: 'Organização de refeições reais sem terrorismo nutricional.',
      },
      {
        icon: 'activity',
        title: 'Nutrição Esportiva',
        description: 'Estratégias de energia, recuperação e composição corporal.',
      },
      {
        icon: 'doc',
        title: 'Saúde Metabólica',
        description: 'Suporte nutricional para exames alterados e qualidade do sono.',
      },
      {
        icon: 'users',
        title: 'Acompanhamento Contínuo',
        description: 'Retornos estratégicos para ajustar metas conforme sua evolução.',
      },
    ],
    steps: [
      {
        title: 'Pré-consulta',
        description: 'Questionário breve de rotina alimentar e preferências.',
      },
      {
        title: 'Consulta completa',
        description: 'Análise de histórico, exames e montagem conjunta do plano.',
      },
      {
        title: 'Acompanhamento',
        description: 'Suporte de dúvidas e ajustes conforme o dia a dia.',
      },
    ],
    proofSectionMode: 'bloco_etico',
    testimonials: [],
    ethicalBlockTitle: 'Diretrizes Éticas e Cuidado Nutricional (CRN)',
    ethicalItems: [
      'Condutas individualizadas sem dietas genéricas ou promessas rápidas.',
      'Respeito à autonomia alimentar, cultura e condições clínicas de cada pessoa.',
      'Comunicação responsável conforme o Código de Ética do Nutricionista.',
    ],
    faqs: [
      {
        question: 'A consulta online funciona igual à presencial?',
        answer: 'Sim, tem a mesma duração, análise de exames e entrega completa do plano.',
      },
      {
        question: 'Vou precisar comprar suplementos caros?',
        answer: 'A base é sempre comida de verdade; suplementação só entra se houver necessidade real.',
      },
      {
        question: 'Em quanto tempo recebo meu plano?',
        answer: 'Em até 48 horas após a consulta, já com opções de substituição.',
      },
    ],
    serviceHours: 'Segunda a sexta, das 08h30 às 18h30',
    fullAddress: 'Av. Higienópolis, 1100 — Centro · Londrina/PR',
  },
  psicologo: {
    accentColorHex: '#475569',
    fontStyle: 'editorial_serif',
    defaultDisplayName: 'Dra. Beatriz Vasconcelos',
    defaultShortBrand: 'Dra. Beatriz Vasconcelos',
    specialtyHeadline: 'Psicologia Clínica · Psicoterapia para Adultos',
    councilCode: 'CRP 06/149.320',
    cityState: 'São José dos Campos/SP',
    heroTitle: 'Um espaço ético e acolhedor para escuta e cuidado emocional',
    heroSubtitle:
      'Psicoterapia presencial e online pautada pelo sigilo profissional, escuta qualificada e ritmo respeitoso.',
    statIndicators: [
      { value: '10+ anos', label: 'de clínica psicológica' },
      { value: '50 min', label: 'sessões individuais regulares' },
      { value: 'Online', label: 'e atendimento presencial' },
    ],
    aboutTitle: 'Escuta qualificada e compromisso integral com o sigilo',
    aboutBio:
      'Psicóloga clínica com foco no atendimento a adultos que enfrentam ansiedade, transições de carreira, sobrecarga emocional e questões relacionais.',
    aboutHighlights: [
      'Atendimento ético rigorosamente alinhado ao Código de Ética do CRP',
      'Ambiente reservado presencial ou sala virtual protegida para sessões online',
      'Frequência e horários combinados de forma clara desde a primeira sessão',
    ],
    servicesIntro: 'Modalidades de psicoterapia para apoiar seu momento de vida com seriedade.',
    services: [
      {
        icon: 'heart',
        title: 'Psicoterapia Individual',
        description: 'Sessões semanais voltadas ao autoconhecimento e manejo emocional.',
      },
      {
        icon: 'compass',
        title: 'Atendimento Online',
        description: 'Sessões por videochamada segura para brasileiros no país e exterior.',
      },
      {
        icon: 'shield',
        title: 'Ansiedade e Estresse',
        description: 'Acolhimento clínico para sobrecarga profissional e rotina intensa.',
      },
      {
        icon: 'users',
        title: 'Transições e Luto',
        description: 'Suporte terapêutico em mudanças importantes de ciclo pessoal.',
      },
    ],
    steps: [
      {
        title: 'Primeiro contato',
        description: 'Mensagem simples para verificar disponibilidade de horários.',
      },
      {
        title: 'Sessão inicial',
        description: 'Escuta acolhedora para compreender demandas e alinhar o contrato terapêutico.',
      },
      {
        title: 'Continuidade',
        description: 'Encontros regulares em horário fixo presencial ou online.',
      },
    ],
    proofSectionMode: 'bloco_etico',
    testimonials: [],
    ethicalBlockTitle: 'Formação, Sigilo e Código de Ética (CRP)',
    ethicalItems: [
      'Respeito absoluto ao sigilo profissional em todas as etapas do atendimento.',
      'Não utilizamos depoimentos de pacientes nem promessas de cura, seguindo normas do CRP.',
      'Psicoterapia conduzida de forma ética, humana e fundamentada clinicamente.',
    ],
    faqs: [
      {
        question: 'Como funciona a psicoterapia online?',
        answer: 'Por chamada de vídeo em plataforma privada, com a mesma ética e sigilo do consultório.',
      },
      {
        question: 'Qual a duração e frequência das sessões?',
        answer: 'As sessões duram cerca de 50 minutos e costumam ser semanais.',
      },
      {
        question: 'Qual é a faixa etária atendida?',
        answer: 'Atendimento focado em jovens adultos e adultos.',
      },
    ],
    serviceHours: 'Segunda a sexta, das 09h00 às 19h00',
    fullAddress: 'Av. Nove de Julho, 740 — Vila Adyana · São José dos Campos/SP',
  },
  arquiteto: {
    accentColorHex: '#292524',
    fontStyle: 'editorial_serif',
    defaultDisplayName: 'Arq. Sofia Almeida',
    defaultShortBrand: 'Sofia Almeida Arquitetura',
    specialtyHeadline: 'Arquitetura Residencial, Interiores e Projetos Executivos',
    councilCode: 'CAU/SC A184.210-4',
    cityState: 'Florianópolis/SC',
    heroTitle: 'Arquitetura autoral, funcional e pensada para a vida real',
    heroSubtitle:
      'Projetos residenciais e de interiores com detalhamento executivo claro para transformar ambientes com tranquilidade.',
    statIndicators: [
      { value: '9+ anos', label: 'de projetos entregues' },
      { value: '3D + Exec.', label: 'detalhamento completo para obra' },
      { value: 'CAU ativo', label: 'registro com RRT em dia' },
    ],
    aboutTitle: 'Estética atemporal aliada à funcionalidade e orçamento previsível',
    aboutBio:
      'Arquiteta especializada em projetos residenciais e reformas de interiores, cuidando desde o estudo preliminar até a compatibilização de marcenaria, iluminação e materiais.',
    aboutHighlights: [
      'Apresentação em 3D realista para visualizar cada ambiente antes da obra',
      'Caderno técnico completo para execução fiel por marceneiros e empreiteiros',
      'Curadoria de acabamentos alinhada ao orçamento definido pelo cliente',
    ],
    servicesIntro: 'Do conceito inicial ao detalhamento executivo para construir ou reformar com segurança.',
    services: [
      {
        icon: 'compass',
        title: 'Projeto Arquitetônico',
        description: 'Concepção completa de casas e espaços comerciais do estudo à aprovação.',
      },
      {
        icon: 'brief',
        title: 'Arquitetura de Interiores',
        description: 'Layout, iluminação, marcenaria sob medida e especificação de materiais.',
      },
      {
        icon: 'doc',
        title: 'Reforma Residencial',
        description: 'Soluções técnicas para otimizar plantas existentes com RRT.',
      },
      {
        icon: 'users',
        title: 'Consultoria de Ambientes',
        description: 'Orientação objetiva para transformar espaços sem quebra-quebra.',
      },
    ],
    steps: [
      {
        title: 'Briefing e levantamento',
        description: 'Entendimento dos desejos da família e medição detalhada do imóvel.',
      },
      {
        title: 'Estudo e 3D',
        description: 'Apresentação da proposta visual com ajustes até sua aprovação.',
      },
      {
        title: 'Projeto executivo',
        description: 'Pranchas técnicas, detalhamentos e RRT prontos para execução.',
      },
    ],
    proofSectionMode: 'depoimentos',
    testimonials: [
      {
        initials: 'C.M.',
        author: 'Camila M.',
        context: 'Interiores completo',
        quote:
          'O detalhamento da marcenaria e da iluminação deixou a execução rápida e sem dúvidas na obra.',
      },
      {
        initials: 'D.B.',
        author: 'Daniel B.',
        context: 'Projeto residencial',
        quote:
          'Conseguimos aproveitar a luz natural e organizar a planta melhor do que imaginávamos.',
      },
    ],
    ethicalBlockTitle: 'Padrão de Entrega e Registro CAU',
    ethicalItems: [
      'Emissão regular de RRT para todas as etapas técnicas assumidas.',
      'Compatibilização clara para reduzir imprevistos de execução.',
      'Escopo e cronograma detalhados em proposta prévia.',
    ],
    faqs: [
      {
        question: 'Vocês fazem projetos à distância?',
        answer: 'Sim, atendemos presencialmente na região e realizamos projetos online com plantas.',
      },
      {
        question: 'O projeto inclui indicação de materiais e lojas?',
        answer: 'Sim, entregamos lista completa de especificações com opções de fornecedores.',
      },
      {
        question: 'Qual o prazo médio de um projeto de interiores?',
        answer: 'Varia conforme a metragem, em média de 4 a 6 semanas após o levantamento.',
      },
    ],
    serviceHours: 'Segunda a sexta, das 09h00 às 18h00',
    fullAddress: 'Rua Bocaiúva, 2125 — Centro · Florianópolis/SC',
  },
  contador: {
    accentColorHex: '#0F4C5C',
    fontStyle: 'tecnica_sans',
    defaultDisplayName: 'Roberto Silveira',
    defaultShortBrand: 'Silveira Contabilidade',
    specialtyHeadline: 'Contabilidade Consultiva, MEI, Simples Nacional e Imposto de Renda',
    councilCode: 'CRC-RS 098.412/O-5',
    cityState: 'Caxias do Sul/RS',
    heroTitle: 'Contabilidade clara para você pagar o imposto justo e crescer tranquilo',
    heroSubtitle:
      'Abertura de empresas, planejamento tributário e rotina fiscal sem burocracia para autônomos, clínicas e prestadores de serviço.',
    statIndicators: [
      { value: '14+ anos', label: 'de contabilidade empresarial' },
      { value: '100%', label: 'digital e com atendimento humano' },
      { value: 'Zero', label: 'burocracia na abertura de CNPJ' },
    ],
    aboutTitle: 'Previsibilidade fiscal com linguagem simples e suporte próximo',
    aboutBio:
      'Contador focado em profissionais liberais, prestadores de serviços e pequenas empresas que precisam manter obrigações em dia sem surpresas tributárias.',
    aboutHighlights: [
      'Estudo comparativo entre CPF, Carnê-Leão e abertura de CNPJ',
      'Lembretes organizados e envio digital de guias com antecedência',
      'Atendimento consultivo direto, sem robôs ou chamados perdidos',
    ],
    servicesIntro: 'Serviços contábeis e fiscais sob medida para quem empreende ou atua como autônomo.',
    services: [
      {
        icon: 'brief',
        title: 'Abertura e Regularização',
        description: 'Constituição de CNPJ, enquadramento no Simples Nacional e alvarás.',
      },
      {
        icon: 'doc',
        title: 'Contabilidade Mensal',
        description: 'Apuração fiscal, pró-labore, folha e obrigações acessórias em dia.',
      },
      {
        icon: 'shield',
        title: 'Planejamento Tributário',
        description: 'Análise de Fator R e regimes para reduzir carga tributária dentro da lei.',
      },
      {
        icon: 'users',
        title: 'IRPF e Carnê-Leão',
        description: 'Organização mensal para autônomos e entrega segura do Imposto de Renda.',
      },
    ],
    steps: [
      {
        title: 'Diagnóstico gratuito',
        description: 'Avaliamos seu faturamento atual e regime mais vantajoso.',
      },
      {
        title: 'Migração ou abertura',
        description: 'Cuidamos de toda a documentação junto aos órgãos competentes.',
      },
      {
        title: 'Rotina tranquila',
        description: 'Você recebe orientações claras e guias mensais organizadas.',
      },
    ],
    proofSectionMode: 'depoimentos',
    testimonials: [
      {
        initials: 'A.K.',
        author: 'André K.',
        context: 'Abertura de CNPJ',
        quote:
          'Migrei do CPF para empresa usando o Fator R e economizei muito já nos primeiros meses.',
      },
      {
        initials: 'L.P.',
        author: 'Luciana P.',
        context: 'Contabilidade mensal',
        quote:
          'Sempre recebo as guias com antecedência e consigo tirar dúvidas direto com a equipe.',
      },
    ],
    ethicalBlockTitle: 'Responsabilidade Técnica (CRC)',
    ethicalItems: [
      'Escrituração assinada por profissional habilitado com CRC ativo.',
      'Orientação fiscal lícita focada em conformidade e economia tributária real.',
      'Sigilo total sobre faturamento, movimentações e dados dos sócios.',
    ],
    faqs: [
      {
        question: 'Vale a pena abrir CNPJ ou continuar no CPF?',
        answer: 'Depende do seu faturamento mensal e despesas dedutíveis; fazemos essa conta para você.',
      },
      {
        question: 'Quanto tempo demora para abrir uma empresa?',
        answer: 'Em média poucos dias úteis conforme a agilidade da junta comercial e prefeitura.',
      },
      {
        question: 'Vocês atendem clientes de outras cidades?',
        answer: 'Sim, nossa contabilidade é 100% digital com atendimento próximo para todo o Brasil.',
      },
    ],
    serviceHours: 'Segunda a sexta, das 08h00 às 17h45',
    fullAddress: 'Rua Sinimbu, 1980 — Centro · Caxias do Sul/RS',
  },
};

export function sanitizeHexColor(raw: unknown, fallback = '#0369A1'): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) {
      return trimmed.toUpperCase();
    }
  }
  return fallback;
}

export function buildBriefingPreset(
  professionKey: ProjectProfessionKey = 'engenheiro',
  overrides: Partial<ProjectBriefingInput> = {},
): ProjectBriefingInput {
  const effectiveSeedKey: ProfessionKey =
    professionKey === 'outro' ? 'engenheiro' : professionKey;
  const seed = PROFESSION_PRESETS[effectiveSeedKey];
  const isCustomOther = professionKey === 'outro';

  const base: ProjectBriefingInput = {
    requestCode: overrides.requestCode || generateProjectRequestCode(overrides.originMode === 'simulacao_admin' ? 'SIM' : 'PRJ'),
    ownerUid: overrides.ownerUid || '',
    ownerEmail: overrides.ownerEmail || '',
    ownerName: overrides.ownerName || '',
    originMode: overrides.originMode || 'solicitacao_cliente',
    status: overrides.status || 'rascunho',
    submittedAtIso: overrides.submittedAtIso || '',
    approvedAtIso: overrides.approvedAtIso || '',
    deliveredUrl: overrides.deliveredUrl || '',
    stagingSlug: overrides.stagingSlug || '',
    stagingShareToken: overrides.stagingShareToken || '',
    adminReviewNote: overrides.adminReviewNote || '',
    clientRevisionNote: overrides.clientRevisionNote || '',

    professionKey,
    customProfessionLabel: isCustomOther ? 'Consultoria Especializada' : '',
    serviceModality: 'hibrido',
    cityState: seed.cityState,

    displayName: isCustomOther ? 'Seu Nome Profissional' : seed.defaultDisplayName,
    shortBrand: isCustomOther ? 'Sua Marca' : seed.defaultShortBrand,
    specialtyHeadline: seed.specialtyHeadline,
    councilCode: isCustomOther ? 'Registro profissional (se aplicável)' : seed.councilCode,
    heroTitle: seed.heroTitle,
    heroSubtitle: seed.heroSubtitle,
    statIndicators: seed.statIndicators.map((item) => ({ ...item })),
    aboutTitle: seed.aboutTitle,
    aboutBio: seed.aboutBio,
    aboutHighlights: [...seed.aboutHighlights],

    whatsappNumber: '(41) 99999-0000',
    whatsappPrefill: 'Olá! Vim pelo seu site e gostaria de mais informações.',
    phoneNumber: '(41) 3000-0000',
    contactEmail: 'contato@exemplo.com.br',
    fullAddress: seed.fullAddress,
    hideExactAddress: false,
    serviceHours: seed.serviceHours,
    instagramUrl: '',
    linkedinUrl: '',
    otherSocialUrl: '',
    domainPreference: 'ai_studio_gratuito',
    desiredDomain: '',
    formBehavior: 'whatsapp_formatado',

    servicesIntro: seed.servicesIntro,
    services: seed.services.map((s) => ({ ...s })),
    steps: seed.steps.map((st) => ({ ...st })),
    proofSectionMode: seed.proofSectionMode,
    testimonials: seed.testimonials.map((t) => ({ ...t })),
    ethicalBlockTitle: seed.ethicalBlockTitle,
    ethicalItems: [...seed.ethicalItems],
    faqs: seed.faqs.map((f) => ({ ...f })),
    needsCopyHelp: {
      about: false,
      services: false,
      steps: false,
      faq: false,
    },

    initialColorMode: 'dark',
    allowThemeToggle: true,
    accentColorHex: seed.accentColorHex,
    fontStyle: seed.fontStyle,
    heroFxMode: 'hibrido',
    showHeroEmblem: true,
    emblemOpacity: 50,
    photoStatus: 'enviar_no_atendimento',
    photoUrl: '',

    packageInterest: 'profissional',
    extraFeatures: [],
    acceptFooterCredit: true,
    additionalNotes: '',
  };

  return sanitizeProjectBriefing({ ...base, ...overrides });
}

export function createBlankBriefing(params: {
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  originMode: ProjectOriginMode;
  professionKey?: ProjectProfessionKey;
}): ProjectBriefingInput {
  const prof = params.professionKey || 'engenheiro';
  const preset = buildBriefingPreset(prof, {
    ownerUid: params.ownerUid,
    ownerEmail: params.ownerEmail,
    ownerName: params.ownerName,
    originMode: params.originMode,
    status: 'rascunho',
  });

  if (params.originMode === 'simulacao_admin') {
    return preset;
  }

  return sanitizeProjectBriefing({
    ...preset,
    requestCode: generateProjectRequestCode(params.originMode === 'manual_admin' ? 'ADM' : 'PRJ'),
    displayName: params.ownerName || '',
    shortBrand: params.ownerName ? params.ownerName.split(' ').slice(0, 2).join(' ') : '',
    specialtyHeadline: '',
    councilCode: '',
    cityState: '',
    heroTitle: '',
    heroSubtitle: '',
    aboutTitle: '',
    aboutBio: '',
    whatsappNumber: '',
    phoneNumber: '',
    contactEmail: params.ownerEmail || '',
    fullAddress: '',
    servicesIntro: '',
    additionalNotes: '',
  });
}

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function asEnum<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  if (typeof raw === 'string' && (allowed as readonly string[]).includes(raw)) {
    return raw as T;
  }
  return fallback;
}

export function sanitizeProjectBriefing(
  raw: Partial<ProjectBriefingInput>,
): ProjectBriefingInput {
  const prof = asEnum(raw.professionKey, PROJECT_PROFESSIONS, 'engenheiro');
  const fallbackColor =
    prof === 'outro' ? '#0369A1' : PROFESSION_PRESETS[prof].accentColorHex;

  const statIndicators: ProjectStatItem[] = Array.isArray(raw.statIndicators)
    ? raw.statIndicators
        .slice(0, 3)
        .map((item) => ({
          value: sanitizeText(String(item?.value || ''), 16),
          label: sanitizeText(String(item?.label || ''), 64),
        }))
        .filter((item) => item.value || item.label)
    : [];

  const aboutHighlights: string[] = Array.isArray(raw.aboutHighlights)
    ? raw.aboutHighlights
        .slice(0, 3)
        .map((item) => sanitizeText(String(item || ''), 180))
        .filter(Boolean)
    : [];

  const services: ProjectServiceItem[] = Array.isArray(raw.services)
    ? raw.services
        .slice(0, 6)
        .map((item) => ({
          icon: sanitizeText(String(item?.icon || 'doc'), 24) || 'doc',
          title: sanitizeText(String(item?.title || ''), 80),
          description: sanitizeText(String(item?.description || ''), 260),
        }))
        .filter((item) => item.title || item.description)
    : [];

  const steps: ProjectStepItem[] = Array.isArray(raw.steps)
    ? raw.steps
        .slice(0, 4)
        .map((item) => ({
          title: sanitizeText(String(item?.title || ''), 80),
          description: sanitizeText(String(item?.description || ''), 240),
        }))
        .filter((item) => item.title || item.description)
    : [];

  const testimonials: ProjectTestimonialItem[] = Array.isArray(raw.testimonials)
    ? raw.testimonials
        .slice(0, 3)
        .map((item) => ({
          initials: sanitizeText(String(item?.initials || ''), 8),
          author: sanitizeText(String(item?.author || ''), 60),
          context: sanitizeText(String(item?.context || ''), 80),
          quote: sanitizeText(String(item?.quote || ''), 360),
        }))
        .filter((item) => item.author || item.quote)
    : [];

  const ethicalItems: string[] = Array.isArray(raw.ethicalItems)
    ? raw.ethicalItems
        .slice(0, 3)
        .map((item) => sanitizeText(String(item || ''), 240))
        .filter(Boolean)
    : [];

  const faqs: ProjectFaqItem[] = Array.isArray(raw.faqs)
    ? raw.faqs
        .slice(0, 5)
        .map((item) => ({
          question: sanitizeText(String(item?.question || ''), 160),
          answer: sanitizeText(String(item?.answer || ''), 420),
        }))
        .filter((item) => item.question || item.answer)
    : [];

  const extraFeatures: string[] = Array.isArray(raw.extraFeatures)
    ? raw.extraFeatures
        .slice(0, 8)
        .map((item) => sanitizeText(String(item || ''), 40))
        .filter((item) => (EXTRA_FEATURE_KEYS as readonly string[]).includes(item))
    : [];

  const needsHelpSrc = raw.needsCopyHelp || {
    about: false,
    services: false,
    steps: false,
    faq: false,
  };

  const requestCodeRaw = sanitizeText(String(raw.requestCode || ''), 20).replace(
    /[^a-zA-Z0-9_-]/g,
    '',
  );

  return {
    requestCode: requestCodeRaw.length >= 4 ? requestCodeRaw : generateProjectRequestCode('PRJ'),
    ownerUid: sanitizeText(String(raw.ownerUid || ''), 128),
    ownerEmail: sanitizeText(String(raw.ownerEmail || ''), 140),
    ownerName: sanitizeText(String(raw.ownerName || ''), 120),
    originMode: asEnum(raw.originMode, PROJECT_ORIGIN_MODES, 'solicitacao_cliente'),
    status: asEnum(raw.status, PROJECT_STATUSES, 'rascunho'),
    submittedAtIso: sanitizeText(String(raw.submittedAtIso || ''), 40),
    approvedAtIso: sanitizeText(String(raw.approvedAtIso || ''), 40),
    deliveredUrl: sanitizeText(String(raw.deliveredUrl || ''), 240),
    stagingSlug: sanitizeStagingSlug(raw.stagingSlug),
    stagingShareToken: sanitizeShareToken(raw.stagingShareToken),
    adminReviewNote: sanitizeText(String(raw.adminReviewNote || ''), 600),
    clientRevisionNote: sanitizeText(String(raw.clientRevisionNote || ''), 600),

    professionKey: prof,
    customProfessionLabel: sanitizeText(String(raw.customProfessionLabel || ''), 80),
    serviceModality: asEnum(raw.serviceModality, SERVICE_MODALITIES, 'hibrido'),
    cityState: sanitizeText(String(raw.cityState || ''), 80),

    displayName: sanitizeText(String(raw.displayName || ''), 120),
    shortBrand: sanitizeText(String(raw.shortBrand || ''), 60),
    specialtyHeadline: sanitizeText(String(raw.specialtyHeadline || ''), 140),
    councilCode: sanitizeText(String(raw.councilCode || ''), 80),
    heroTitle: sanitizeText(String(raw.heroTitle || ''), 180),
    heroSubtitle: sanitizeText(String(raw.heroSubtitle || ''), 360),
    statIndicators,
    aboutTitle: sanitizeText(String(raw.aboutTitle || ''), 140),
    aboutBio: sanitizeText(String(raw.aboutBio || ''), 1000),
    aboutHighlights,

    whatsappNumber: sanitizeText(String(raw.whatsappNumber || ''), 40),
    whatsappPrefill: sanitizeText(String(raw.whatsappPrefill || ''), 200),
    phoneNumber: sanitizeText(String(raw.phoneNumber || ''), 40),
    contactEmail: sanitizeText(String(raw.contactEmail || ''), 140),
    fullAddress: sanitizeText(String(raw.fullAddress || ''), 200),
    hideExactAddress: Boolean(raw.hideExactAddress),
    serviceHours: sanitizeText(String(raw.serviceHours || ''), 120),
    instagramUrl: sanitizeText(String(raw.instagramUrl || ''), 200),
    linkedinUrl: sanitizeText(String(raw.linkedinUrl || ''), 200),
    otherSocialUrl: sanitizeText(String(raw.otherSocialUrl || ''), 200),
    domainPreference: asEnum(raw.domainPreference, DOMAIN_PREFERENCES, 'ai_studio_gratuito'),
    desiredDomain: sanitizeText(String(raw.desiredDomain || ''), 140),
    formBehavior: asEnum(raw.formBehavior, FORM_BEHAVIORS, 'whatsapp_formatado'),

    servicesIntro: sanitizeText(String(raw.servicesIntro || ''), 260),
    services,
    steps,
    proofSectionMode: asEnum(raw.proofSectionMode, PROOF_SECTION_MODES, 'depoimentos'),
    testimonials,
    ethicalBlockTitle: sanitizeText(String(raw.ethicalBlockTitle || ''), 120),
    ethicalItems,
    faqs,
    needsCopyHelp: {
      about: Boolean(needsHelpSrc.about),
      services: Boolean(needsHelpSrc.services),
      steps: Boolean(needsHelpSrc.steps),
      faq: Boolean(needsHelpSrc.faq),
    },

    initialColorMode: raw.initialColorMode === 'light' ? 'light' : 'dark',
    allowThemeToggle: raw.allowThemeToggle !== false,
    accentColorHex: sanitizeHexColor(raw.accentColorHex, fallbackColor),
    fontStyle: asEnum(raw.fontStyle, FONT_STYLES, 'tecnica_sans'),
    heroFxMode: asEnum(raw.heroFxMode, HERO_FX_CHOICES, 'hibrido'),
    showHeroEmblem: raw.showHeroEmblem !== false,
    emblemOpacity: clampInt(raw.emblemOpacity, 0, 100, 50),
    photoStatus: asEnum(raw.photoStatus, PHOTO_STATUSES, 'enviar_no_atendimento'),
    photoUrl: sanitizeText(String(raw.photoUrl || ''), 300),

    packageInterest:
      raw.packageInterest === 'essencial' ||
      raw.packageInterest === 'profissional' ||
      raw.packageInterest === 'completo'
        ? raw.packageInterest
        : 'nao_definido',
    extraFeatures,
    acceptFooterCredit: raw.acceptFooterCredit !== false,
    additionalNotes: sanitizeText(String(raw.additionalNotes || ''), 1000),
  };
}

export function getEffectiveProfessionLabel(b: Pick<ProjectBriefingInput, 'professionKey' | 'customProfessionLabel'>): string {
  if (b.professionKey === 'outro') {
    return b.customProfessionLabel.trim() || 'Profissional Autônomo';
  }
  return PROJECT_PROFESSION_LABELS[b.professionKey] || 'Profissional Autônomo';
}

export function isEthicalRestrictedProfession(professionKey: ProjectProfessionKey): boolean {
  return RESTRICTED_ETHICAL_PROFESSIONS.has(professionKey);
}

export function buildProductionPromptText(rawBriefing: ProjectBriefingInput): string {
  const b = sanitizeProjectBriefing(rawBriefing);
  const profLabel = getEffectiveProfessionLabel(b);
  const pkgLabel = PACKAGE_LABELS[b.packageInterest] || b.packageInterest;
  const extras =
    b.extraFeatures.length > 0
      ? b.extraFeatures
          .map((k) => EXTRA_FEATURE_LABELS[k as ExtraFeatureKey] || k)
          .join('; ')
      : 'Nenhum recurso extra solicitado (escopo base).';

  const statsLines =
    b.statIndicators.length > 0
      ? b.statIndicators.map((s, idx) => `   ${idx + 1}. ${s.value} — ${s.label}`).join('\n')
      : '   (Usar 3 indicadores compatíveis com a área)';

  const servicesLines =
    b.services.length > 0
      ? b.services.map((s, idx) => `   ${idx + 1}. ${s.title}: ${s.description}`).join('\n')
      : '   (Solicitou ajuda na redação dos serviços)';

  const stepsLines =
    b.steps.length > 0
      ? b.steps.map((s, idx) => `   ${idx + 1}. ${s.title}: ${s.description}`).join('\n')
      : '   (Solicitou ajuda nas etapas de atendimento)';

  const proofSection =
    b.proofSectionMode === 'depoimentos' && b.testimonials.length > 0
      ? `Depoimentos reais autorizados:\n${b.testimonials
          .map((t, idx) => `   ${idx + 1}. ${t.author} (${t.context}): "${t.quote}"`)
          .join('\n')}`
      : `Bloco Ético Informativo ("${b.ethicalBlockTitle || 'Pilares do Atendimento'}"):\n${(b.ethicalItems.length > 0
          ? b.ethicalItems
          : ['Atendimento ético, transparente e alinhado às normas do conselho profissional.']
        )
          .map((item, idx) => `   ${idx + 1}. ${item}`)
          .join('\n')}`;

  const faqLines =
    b.faqs.length > 0
      ? b.faqs.map((f, idx) => `   ${idx + 1}. P: ${f.question}\n      R: ${f.answer}`).join('\n')
      : '   (Sugerir 3 a 4 perguntas frequentes alinhadas à área)';

  const copyHelpFlags = Object.entries(b.needsCopyHelp)
    .filter(([, v]) => v)
    .map(([k]) => k)
    .join(', ');

  return `# Ordem de Produção de Site Profissional — Código ${b.requestCode}

Atue como Engenheiro(a) Front-End Sênior e Especialista em Conversão Mobile-First.
Construa o site definitivo e pronto para produção do cliente abaixo, usando como referência arquitetônica e visual o modelo base da Aplicação Mestre (\`index.html\`), já aplicando TODAS as remoções de elementos de demonstração.

## 1. Área, Identidade e Posicionamento
- **Área / Modelo Base:** ${profLabel} (\`${b.professionKey}\`)
- **Modalidade de atendimento:** ${SERVICE_MODALITIES.includes(b.serviceModality) ? SERVICE_MODALITY_LABELS[b.serviceModality] : b.serviceModality}
- **Cidade / UF:** ${b.cityState || 'A definir'}
- **Nome de exibição / Marca:** ${b.displayName || 'A definir'} (barra superior: ${b.shortBrand || b.displayName || 'A definir'})
- **Especialidade:** ${b.specialtyHeadline || 'A definir'}
- **Registro profissional:** ${b.councilCode || 'Não se aplica'}
- **Título principal da capa (Hero):** ${b.heroTitle || 'A definir'}
- **Subtítulo da capa:** ${b.heroSubtitle || 'A definir'}
- **Indicadores da capa:**
${statsLines}

## 2. Sobre e Diferenciais
- **Título do bloco Sobre:** ${b.aboutTitle || 'Sobre o atendimento'}
- **Texto de apresentação:** ${b.aboutBio || 'Redigir apresentação profissional objetiva com base na especialidade.'}
- **Diferenciais:**
${(b.aboutHighlights.length > 0 ? b.aboutHighlights : ['Atendimento humanizado e transparente']).map((h, i) => `   ${i + 1}. ${h}`).join('\n')}

## 3. Contato Real, Domínio e Redes Sociais
- **WhatsApp oficial:** ${b.whatsappNumber || 'A confirmar'} | **Mensagem inicial:** "${b.whatsappPrefill || 'Olá! Vim pelo site.'}"
- **Telefone:** ${b.phoneNumber || 'Não informado'}
- **E-mail:** ${b.contactEmail || b.ownerEmail || 'Não informado'}
- **Endereço:** ${b.hideExactAddress ? `Exibir apenas cidade/região (${b.cityState})` : b.fullAddress || b.cityState}
- **Horários de atendimento:** ${b.serviceHours || 'Horário comercial'}
- **Redes sociais:** Instagram: ${b.instagramUrl || '—'} | LinkedIn: ${b.linkedinUrl || '—'} | Outra: ${b.otherSocialUrl || '—'}
- **Domínio / Endereço Web:** ${DOMAIN_PREFERENCE_LABELS[b.domainPreference]}${b.desiredDomain ? ` — ${b.desiredDomain}` : ''}
- **Comportamento do formulário:** ${FORM_BEHAVIOR_LABELS[b.formBehavior]}

## 4. Conteúdo das Seções
- **Introdução de serviços:** ${b.servicesIntro || 'Soluções principais'}
- **Serviços:**
${servicesLines}
- **Como funciona o atendimento:**
${stepsLines}
- **Prova Social / Bloco Ético (${b.proofSectionMode}):**
${proofSection}
- **Dúvidas Frequentes (FAQ):**
${faqLines}
- **Blocos marcados pelo cliente com pedido de apoio na redação:** ${copyHelpFlags || 'Nenhum'}

## 5. Preferências Visuais, Mídia e Escopo
- **Tema inicial:** ${b.initialColorMode === 'light' ? 'Claro' : 'Escuro'} (${b.allowThemeToggle ? 'com botão de alternância para visitante' : 'tema fixo'})
- **Cor de destaque (\`--ac\`):** ${b.accentColorHex}
- **Estilo tipográfico:** ${b.fontStyle === 'editorial_serif' ? 'Editorial Serifada (Fraunces + Plus Jakarta Sans)' : 'Técnica Geométrica (Plus Jakarta Sans)'}
- **Fundo animado (Canvas FX):** ${b.heroFxMode}
- **Emblema na capa:** ${b.showHeroEmblem ? `Ativo com ${b.emblemOpacity}% de opacidade (adaptar ao cliente)` : 'Removido (capa limpa)'}
- **Foto profissional:** ${PHOTO_STATUS_LABELS[b.photoStatus]}${b.photoUrl ? ` (${b.photoUrl})` : ''}
- **Pacote de referência:** ${pkgLabel}
- **Recursos extras:** ${extras}
- **Crédito discreto no rodapé:** ${b.acceptFooterCredit ? 'Incluir linha discreta "Desenvolvido por Paulo Cesar Pedroso" apontando para https://seusiteprofissional.ai.studio/' : 'Omitir crédito conforme solicitado'}
- **Observações adicionais do cliente:** ${b.additionalNotes || 'Nenhuma'}

## 6. Diretrizes Obrigatórias de Limpeza e Entrega
1. **Remover 100% dos módulos da Aplicação Mestre:** \`#welcome-gate\`, \`is-gated\`, \`#brand-prof-menu\`, modal \`#dmb\` (\`.js-demo-wa\`), seção \`#quero-meu-site\`, \`DirectContactWidget\`, \`VisitorSettingsModal\`, \`AdminPortal\`, \`AdminDashboard\`, telemetria/Firebase (\`src/firebase/\`, \`src/analytics/\`, \`src/preferences/\`, \`src/projects/\`, \`firestore.rules\`) e rotas \`/api/alerts/*\`.
2. **Apontar todos os CTAs exclusivamente para os canais reais do cliente** (\`https://wa.me/...\` quando informado e \`${b.formBehavior}\`).
3. **Preservar o widget embarcado do Programa de Indicação** no rodapé (\`#am-partner-footer-bar\`), apontando exclusivamente para a Aplicação Mestre (\`?ref=\` e \`/parceiro?siteCode=\`) sem acesso direto ao Firestore.
4. **Respeitar restrições éticas da área (${profLabel})**, nunca inventar depoimentos nem promessas de resultado garantido.
5. **Atualizar SEO completo:** \`<title>\`, \`meta description\`, \`canonical\`, Open Graph, Twitter Card e Schema.org JSON-LD.
6. **Validar responsividade mobile-first (\`360×640\`) e build sem erros antes de entregar.**
`;
}
