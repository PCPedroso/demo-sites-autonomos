import {
  PACKAGE_LABELS,
  PROFESSION_LABELS,
  sanitizeText,
  VALID_PROFESSIONS,
  type PackageInterest,
  type ProfessionKey,
} from '../analytics/metrics.ts';
import {
  DOMAIN_PREFERENCES,
  FONT_STYLES,
  HERO_FX_CHOICES,
  PROJECT_PROFESSIONS,
  SERVICE_MODALITIES,
  type DomainPreference,
  type FontStyleChoice,
  type HeroFxChoice,
  type ProjectProfessionKey,
  type ServiceModality,
} from '../projects/projectBriefing.ts';

export type VoiceContext = 'showcase' | 'briefing';

export type VoiceSectionId =
  | 'inicio'
  | 'sobre'
  | 'servicos'
  | 'como-funciona'
  | 'duvidas'
  | 'contato'
  | 'quero-meu-site';

export const VOICE_SECTION_IDS: readonly VoiceSectionId[] = [
  'inicio',
  'sobre',
  'servicos',
  'como-funciona',
  'duvidas',
  'contato',
  'quero-meu-site',
] as const;

export const VOICE_SECTION_LABELS: Record<VoiceSectionId, string> = {
  inicio: 'Início',
  sobre: 'Sobre',
  servicos: 'Serviços',
  'como-funciona': 'Como funciona',
  duvidas: 'Dúvidas',
  contato: 'Contato',
  'quero-meu-site': 'Quero um site',
};

export type VoiceModalTarget =
  | 'project_request'
  | 'settings'
  | 'referral'
  | 'pix'
  | 'contact';

export const VOICE_MODAL_TARGETS: readonly VoiceModalTarget[] = [
  'project_request',
  'settings',
  'referral',
  'pix',
  'contact',
] as const;

export type BriefingStepNumber = 1 | 2 | 3 | 4 | 5 | 6;

export const BRIEFING_STEP_TITLES: Record<BriefingStepNumber, string> = {
  1: '1. Área',
  2: '2. Identidade',
  3: '3. Contato',
  4: '4. Conteúdo',
  5: '5. Visual',
  6: '6. Escopo',
};

export interface VoiceBriefingFieldPatch {
  professionKey?: ProjectProfessionKey;
  customProfessionLabel?: string;
  serviceModality?: ServiceModality;
  cityState?: string;
  displayName?: string;
  councilCode?: string;
  shortBrand?: string;
  specialtyHeadline?: string;
  heroTitle?: string;
  heroSubtitle?: string;
  aboutBio?: string;
  whatsappNumber?: string;
  phoneNumber?: string;
  contactEmail?: string;
  fullAddress?: string;
  serviceHours?: string;
  domainPreference?: DomainPreference;
  desiredDomain?: string;
  initialColorMode?: 'dark' | 'light';
  heroFxMode?: HeroFxChoice;
  fontStyle?: FontStyleChoice;
  packageInterest?: PackageInterest;
  additionalNotes?: string;
}

export type VoiceAction =
  | { type: 'navigate_section'; sectionId: VoiceSectionId }
  | { type: 'switch_profession'; profession: ProfessionKey }
  | { type: 'open_modal'; modal: VoiceModalTarget }
  | { type: 'set_color_mode'; mode: 'dark' | 'light' }
  | { type: 'open_welcome_gate' }
  | { type: 'go_to_step'; step: BriefingStepNumber }
  | { type: 'next_step' }
  | { type: 'prev_step' }
  | { type: 'apply_suggestions' }
  | { type: 'save_draft' }
  | { type: 'new_request' }
  | { type: 'sign_in' }
  | { type: 'close_modal' }
  | { type: 'fill_fields'; fields: VoiceBriefingFieldPatch };

export interface VoiceParseResult {
  matched: boolean;
  actions: VoiceAction[];
  feedback: string;
}

const VALID_PACKAGE_INTERESTS: readonly PackageInterest[] = [
  'essencial',
  'profissional',
  'completo',
  'nao_definido',
] as const;

export function normalizeVoiceText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}@._+\-:/\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanSpokenValue(raw: string, maxLen: number): string {
  const collapsed = raw.trim().replace(/^[:,\-.\s]+|[,.\s]+$/g, '');
  return sanitizeText(collapsed, maxLen);
}

function matchProfessionAlias(norm: string): ProfessionKey | null {
  if (/\b(advogad[oa]|advocacia|direito|juridic[oa])\b/.test(norm)) return 'advogado';
  if (/\b(engenheir[oa]|engenharia)\b/.test(norm)) return 'engenheiro';
  if (/\b(fisioterapeuta|fisioterapia|fisio)\b/.test(norm)) return 'fisioterapeuta';
  if (/\b(personal|personal trainer|educacao fisica)\b/.test(norm)) return 'personal';
  if (/\b(nutricionista|nutricao|nutri)\b/.test(norm)) return 'nutricionista';
  if (/\b(psicolog[oa]|psicologia|terapia)\b/.test(norm)) return 'psicologo';
  if (/\b(arquitet[oa]|arquitetura)\b/.test(norm)) return 'arquiteto';
  if (/\b(contador[a]?|contabilidade|contabil)\b/.test(norm)) return 'contador';
  return null;
}

function extractBriefingFieldsLocally(
  originalText: string,
  norm: string,
): VoiceBriefingFieldPatch {
  const fields: VoiceBriefingFieldPatch = {};

  // Profession assignment inside briefing
  if (
    /\b(area|profissao|trabalho|atuo|sou|atuacao|modelo)\b/.test(norm) &&
    !/\b(etapa|passo|bloco|aba|menu|sugest)\b/.test(norm)
  ) {
    const prof = matchProfessionAlias(norm);
    if (prof) {
      fields.professionKey = prof;
    } else if (/\b(outra profissao|outra area|especialidade|sou)\b/.test(norm)) {
      const m = originalText.match(
        /(?:outra profiss[aã]o|outra [aá]rea|especialidade(?:\s+[eé])?|sou)\s+(.+)$/i,
      );
      const custom = cleanSpokenValue(m?.[1] || '', 80);
      if (custom.length >= 3) {
        fields.professionKey = 'outro';
        fields.customProfessionLabel = custom;
      }
    }
  }

  // Modality
  if (/\b(hibrido|presencial e online|online e presencial)\b/.test(norm)) {
    fields.serviceModality = 'hibrido';
  } else if (/\b(atendimento online|somente online|so online|modalidade online)\b/.test(norm)) {
    fields.serviceModality = 'online';
  } else if (/\b(atendimento presencial|somente presencial|so presencial|modalidade presencial)\b/.test(norm)) {
    fields.serviceModality = 'presencial';
  }

  // City / State
  const cityMatch = originalText.match(
    /(?:cidade(?:\s+e\s+estado)?(?:\s+[eé]|\s+de)?|moro em|atendo em|fico em)\s+(.+)$/i,
  );
  if (cityMatch?.[1]) {
    const val = cleanSpokenValue(cityMatch[1], 80);
    if (val.length >= 2) {
      fields.cityState = val;
    }
  }

  // Display name / brand
  const nameMatch = originalText.match(
    /(?:meu nome(?:\s+profissional)?(?:\s+[eé])?|nome profissional(?:\s+[eé])?|nome do escrit[oó]rio(?:\s+[eé])?|nome completo(?:\s+[eé])?)\s+(.+)$/i,
  );
  if (nameMatch?.[1]) {
    const val = cleanSpokenValue(nameMatch[1], 120);
    if (val.length >= 2) {
      fields.displayName = val;
    }
  }

  // Short brand
  const shortBrandMatch = originalText.match(
    /(?:nome curto(?:\s+[eé]|\s+para)?|marca(?:\s+[eé])?)\s+(.+)$/i,
  );
  if (shortBrandMatch?.[1]) {
    const val = cleanSpokenValue(shortBrandMatch[1], 60);
    if (val.length >= 2) {
      fields.shortBrand = val;
    }
  }

  // Specialty headline
  const specMatch = originalText.match(
    /(?:especialidade(?:\s+principal)?(?:\s+[eé])?|subt[ií]tulo(?:\s+[eé])?)\s+(.+)$/i,
  );
  if (specMatch?.[1] && !fields.professionKey) {
    const val = cleanSpokenValue(specMatch[1], 140);
    if (val.length >= 3) {
      fields.specialtyHeadline = val;
    }
  }

  // Council code
  const councilMatch = originalText.match(
    /(?:conselho(?:\s+profissional)?(?:\s+[eé])?|registro(?:\s+no\s+conselho)?(?:\s+[eé])?)\s+(.+)$/i,
  );
  if (councilMatch?.[1]) {
    const val = cleanSpokenValue(councilMatch[1], 80);
    if (val.length >= 2) {
      fields.councilCode = val;
    }
  } else {
    const directCouncil = originalText.match(
      /\b((?:OAB|CREA|CRP|CRN|CREFITO|CREF|CAU|CRC|CRM|CRO)[/\-\s]?[A-Z]{2}\s*[0-9A-Za-z./-]{2,20})\b/i,
    );
    if (directCouncil?.[1]) {
      fields.councilCode = cleanSpokenValue(directCouncil[1].toUpperCase(), 80);
    }
  }

  // WhatsApp / phone
  const waMatch = originalText.match(
    /(?:meu\s+)?(?:whatsapp|whats|zap|celular)(?:\s+oficial)?(?:\s+[eé]|\s+para)?\s+([+\d\s().-]{8,30})/i,
  );
  if (waMatch?.[1]) {
    const val = cleanSpokenValue(waMatch[1], 40);
    if (val.replace(/\D/g, '').length >= 8) {
      fields.whatsappNumber = val;
    }
  }

  const phoneMatch = originalText.match(
    /(?:telefone(?:\s+fixo)?(?:\s+[eé])?)\s+([+\d\s().-]{8,30})/i,
  );
  if (phoneMatch?.[1]) {
    const val = cleanSpokenValue(phoneMatch[1], 40);
    if (val.replace(/\D/g, '').length >= 8) {
      fields.phoneNumber = val;
    }
  }

  // Email
  const emailMatch = originalText.match(
    /\b([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})\b/i,
  );
  if (emailMatch?.[1] && /\b(email|e-mail|correio)\b/.test(norm)) {
    fields.contactEmail = cleanSpokenValue(emailMatch[1].toLowerCase(), 140);
  }

  // Domain
  const domainMatch = originalText.match(
    /(?:dom[ií]nio(?:\s+pretendido)?(?:\s+[eé])?|endere[cç]o do site(?:\s+[eé])?)\s+([a-z0-9.-]+\.[a-z]{2,}(?:\.[a-z]{2})?)/i,
  );
  if (domainMatch?.[1]) {
    fields.desiredDomain = cleanSpokenValue(domainMatch[1].toLowerCase(), 140);
    fields.domainPreference = 'dominio_proprio';
  }

  // Hours & address
  const hoursMatch = originalText.match(
    /(?:hor[aá]rio(?:\s+de\s+atendimento)?(?:\s+[eé])?)\s+(.+)$/i,
  );
  if (hoursMatch?.[1]) {
    const val = cleanSpokenValue(hoursMatch[1], 120);
    if (val.length >= 3) {
      fields.serviceHours = val;
    }
  }

  const addrMatch = originalText.match(
    /(?:endere[cç]o(?:\s+completo)?(?:\s+[eé])?)\s+(.+)$/i,
  );
  if (addrMatch?.[1] && !/do site/.test(norm)) {
    const val = cleanSpokenValue(addrMatch[1], 200);
    if (val.length >= 4) {
      fields.fullAddress = val;
    }
  }

  // Visual theme / FX
  if (/\b(tema claro|modo claro|fundo claro)\b/.test(norm)) {
    fields.initialColorMode = 'light';
  } else if (/\b(tema escuro|modo escuro|fundo escuro)\b/.test(norm)) {
    fields.initialColorMode = 'dark';
  }

  if (/\b(efeito|fundo)\b/.test(norm)) {
    if (/\bconstelacao\b/.test(norm)) fields.heroFxMode = 'constelacao';
    else if (/\bgrade\b/.test(norm)) fields.heroFxMode = 'grade3d';
    else if (/\baurora\b/.test(norm)) fields.heroFxMode = 'aurora';
    else if (/\bestatico|sem efeito\b/.test(norm)) fields.heroFxMode = 'estatico';
    else if (/\bhibrido\b/.test(norm)) fields.heroFxMode = 'hibrido';
  }

  // Package
  if (/\bpacote\b|\bestrutura\b/.test(norm)) {
    if (/\bessencial\b/.test(norm)) fields.packageInterest = 'essencial';
    else if (/\bprofissional\b/.test(norm)) fields.packageInterest = 'profissional';
    else if (/\bcompleto\b/.test(norm)) fields.packageInterest = 'completo';
  }

  return fields;
}

function summarizeFieldsPatch(fields: VoiceBriefingFieldPatch): string {
  const parts: string[] = [];
  if (fields.professionKey) {
    parts.push(
      fields.professionKey === 'outro' && fields.customProfessionLabel
        ? `área ${fields.customProfessionLabel}`
        : `área ${PROFESSION_LABELS[fields.professionKey as ProfessionKey] || fields.professionKey}`,
    );
  }
  if (fields.serviceModality) parts.push(`modalidade ${fields.serviceModality}`);
  if (fields.cityState) parts.push(`cidade "${fields.cityState}"`);
  if (fields.displayName) parts.push(`nome "${fields.displayName}"`);
  if (fields.shortBrand) parts.push(`marca "${fields.shortBrand}"`);
  if (fields.specialtyHeadline) parts.push(`especialidade "${fields.specialtyHeadline}"`);
  if (fields.councilCode) parts.push(`registro "${fields.councilCode}"`);
  if (fields.whatsappNumber) parts.push(`WhatsApp ${fields.whatsappNumber}`);
  if (fields.phoneNumber) parts.push(`telefone ${fields.phoneNumber}`);
  if (fields.contactEmail) parts.push(`e-mail ${fields.contactEmail}`);
  if (fields.desiredDomain) parts.push(`domínio ${fields.desiredDomain}`);
  if (fields.fullAddress) parts.push('endereço');
  if (fields.serviceHours) parts.push('horários');
  if (fields.initialColorMode) {
    parts.push(fields.initialColorMode === 'light' ? 'tema claro' : 'tema escuro');
  }
  if (fields.heroFxMode) parts.push(`efeito ${fields.heroFxMode}`);
  if (fields.packageInterest) {
    parts.push(`pacote ${PACKAGE_LABELS[fields.packageInterest]}`);
  }
  return parts.length > 0 ? `Preenchido: ${parts.join(', ')}.` : 'Campos atualizados.';
}

function parseBriefingCommandLocally(
  rawText: string,
  norm: string,
): VoiceParseResult {
  // 1. Explicit actions
  if (/\b(fechar|sair|cancelar)\b/.test(norm) && !/\b(salvar|enviar)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'close_modal' }],
      feedback: 'Fechando o briefing guiado.',
    };
  }

  if (/\b(entrar com google|fazer login|conectar google|entrar na conta|login)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'sign_in' }],
      feedback: 'Iniciando conexão com sua conta Google.',
    };
  }

  if (/\b(preencher sugestoes|aplicar sugestoes|usar sugestoes|sugestoes da area|completar automatico|preencher automatico)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'apply_suggestions' }],
      feedback: 'Aplicando sugestões iniciais da sua área.',
    };
  }

  if (/\b(salvar rascunho|guardar rascunho|salvar projeto|salvar)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'save_draft' }],
      feedback: 'Salvando rascunho na sua conta Google.',
    };
  }

  if (/\b(nova solicitacao|novo briefing|novo pedido|comecar novo|criar novo)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'new_request' }],
      feedback: 'Iniciando uma nova solicitação.',
    };
  }

  // 2. Field extraction before ambiguous keyword step jumps (e.g. "meu whatsapp e ...")
  const fields = extractBriefingFieldsLocally(rawText, norm);
  const hasFields = Object.keys(fields).length > 0;
  if (hasFields) {
    return {
      matched: true,
      actions: [{ type: 'fill_fields', fields }],
      feedback: summarizeFieldsPatch(fields),
    };
  }

  // 3. Relative step navigation
  if (/\b(proxima etapa|proximo passo|proxima|proximo|avancar|continuar)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'next_step' }],
      feedback: 'Avançando para a próxima etapa.',
    };
  }

  if (/\b(etapa anterior|passo anterior|anterior|voltar)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'prev_step' }],
      feedback: 'Voltando para a etapa anterior.',
    };
  }

  // 4. Direct step navigation (menus 1..6)
  const stepRules: Array<{ step: BriefingStepNumber; re: RegExp }> = [
    {
      step: 1,
      re: /\b((?:etapa|passo|bloco|aba|menu)\s*(?:1|um)|primeira etapa|primeiro passo|area|posicionamento)\b/,
    },
    {
      step: 2,
      re: /\b((?:etapa|passo|bloco|aba|menu)\s*(?:2|dois)|segunda etapa|segundo passo|identidade|autoridade|biografia|sobre)\b/,
    },
    {
      step: 3,
      re: /\b((?:etapa|passo|bloco|aba|menu)\s*(?:3|tres)|terceira etapa|terceiro passo|contato|whatsapp|dominio|redes|endereco)\b/,
    },
    {
      step: 4,
      re: /\b((?:etapa|passo|bloco|aba|menu)\s*(?:4|quatro)|quarta etapa|quarto passo|conteudo|servicos|duvidas|faq|depoimentos|etico)\b/,
    },
    {
      step: 5,
      re: /\b((?:etapa|passo|bloco|aba|menu)\s*(?:5|cinco)|quinta etapa|quinto passo|visual|midia|foto|cores|aparencia|tipografia|efeito)\b/,
    },
    {
      step: 6,
      re: /\b((?:etapa|passo|bloco|aba|menu)\s*(?:6|seis)|sexta etapa|sexto passo|escopo|pacote|orcamento|finalizar|envio)\b/,
    },
  ];

  for (const rule of stepRules) {
    if (rule.re.test(norm)) {
      return {
        matched: true,
        actions: [{ type: 'go_to_step', step: rule.step }],
        feedback: `Indo para ${BRIEFING_STEP_TITLES[rule.step]}.`,
      };
    }
  }

  return { matched: false, actions: [], feedback: '' };
}

function parseShowcaseCommandLocally(norm: string): VoiceParseResult {
  // 1. Modals
  if (
    /\b(abrir|montar|solicitar|criar|pedir|iniciar|fazer|ir para)\b.*\b(briefing|meu site|site novo|solicitacao)\b/.test(
      norm,
    ) ||
    /^(briefing|solicitar site|montar briefing|criar site)$/.test(norm)
  ) {
    return {
      matched: true,
      actions: [{ type: 'open_modal', modal: 'project_request' }],
      feedback: 'Abrindo o briefing guiado do seu site.',
    };
  }

  if (/\b(indicac|indique|programa de indicacao|meu codigo|compartilhar codigo)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'open_modal', modal: 'referral' }],
      feedback: 'Abrindo Indicações.',
    };
  }

  if (/\b(pix|receba por pix|receber por pix|chave pix|cobranca pix)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'open_modal', modal: 'pix' }],
      feedback: 'Abrindo Receba por Pix.',
    };
  }

  if (/\b(preferencias|configuracoes|ajustes|minha conta)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'open_modal', modal: 'settings' }],
      feedback: 'Abrindo Preferências e conta Google.',
    };
  }

  if (
    /\b(atendimento direto|falar direto|abrir chat|mandar mensagem|conversar|protocolo|agendar)\b/.test(
      norm,
    )
  ) {
    return {
      matched: true,
      actions: [{ type: 'open_modal', modal: 'contact' }],
      feedback: 'Abrindo atendimento direto.',
    };
  }

  // 2. Welcome gate
  if (/\b(tela inicial|escolher area|escolher profissao|modelos iniciais|lista de profissoes)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'open_welcome_gate' }],
      feedback: 'Abrindo escolha de profissões.',
    };
  }

  // 3. Color mode
  if (/\b(modo escuro|tema escuro|escuro)\b/.test(norm) && /\b(modo|tema|cor|ativar|mudar|trocar)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'set_color_mode', mode: 'dark' }],
      feedback: 'Ativando modo escuro.',
    };
  }
  if (/\b(modo claro|tema claro|claro)\b/.test(norm) && /\b(modo|tema|cor|ativar|mudar|trocar)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'set_color_mode', mode: 'light' }],
      feedback: 'Ativando modo claro.',
    };
  }

  // 4. Profession switching
  const prof = matchProfessionAlias(norm);
  if (prof) {
    return {
      matched: true,
      actions: [{ type: 'switch_profession', profession: prof }],
      feedback: `Exibindo modelo de ${PROFESSION_LABELS[prof]}.`,
    };
  }

  // 5. Showcase menu / section navigation
  const sectionRules: Array<{ id: VoiceSectionId; re: RegExp }> = [
    { id: 'sobre', re: /\b(sobre|quem e|biografia|perfil)\b/ },
    { id: 'servicos', re: /\b(servicos|areas de atuacao|especialidades)\b/ },
    { id: 'como-funciona', re: /\b(como funciona|passo a passo|etapas)\b/ },
    { id: 'duvidas', re: /\b(duvidas|perguntas|faq)\b/ },
    { id: 'contato', re: /\b(contato|endereco|telefone|localizacao|fale)\b/ },
    { id: 'quero-meu-site', re: /\b(quero meu site|quero um site|meu site|pacotes|precos|valores)\b/ },
    { id: 'inicio', re: /\b(inicio|topo|comeco|capa|voltar ao inicio)\b/ },
  ];

  for (const rule of sectionRules) {
    if (rule.re.test(norm)) {
      return {
        matched: true,
        actions: [{ type: 'navigate_section', sectionId: rule.id }],
        feedback: `Indo para ${VOICE_SECTION_LABELS[rule.id]}.`,
      };
    }
  }

  return { matched: false, actions: [], feedback: '' };
}

export function parseVoiceCommandLocally(
  rawText: string,
  context: VoiceContext,
): VoiceParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { matched: false, actions: [], feedback: '' };
  }
  const norm = normalizeVoiceText(trimmed);
  if (!norm) {
    return { matched: false, actions: [], feedback: '' };
  }
  return context === 'briefing'
    ? parseBriefingCommandLocally(trimmed, norm)
    : parseShowcaseCommandLocally(norm);
}

function sanitizeFieldPatch(raw: unknown): VoiceBriefingFieldPatch {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const patch: VoiceBriefingFieldPatch = {};

  if (
    typeof obj.professionKey === 'string' &&
    (PROJECT_PROFESSIONS as readonly string[]).includes(obj.professionKey)
  ) {
    patch.professionKey = obj.professionKey as ProjectProfessionKey;
  }
  if (typeof obj.customProfessionLabel === 'string' && obj.customProfessionLabel.trim()) {
    patch.customProfessionLabel = sanitizeText(obj.customProfessionLabel, 80);
  }
  if (
    typeof obj.serviceModality === 'string' &&
    (SERVICE_MODALITIES as readonly string[]).includes(obj.serviceModality)
  ) {
    patch.serviceModality = obj.serviceModality as ServiceModality;
  }
  if (typeof obj.cityState === 'string' && obj.cityState.trim()) {
    patch.cityState = sanitizeText(obj.cityState, 80);
  }
  if (typeof obj.displayName === 'string' && obj.displayName.trim()) {
    patch.displayName = sanitizeText(obj.displayName, 120);
  }
  if (typeof obj.councilCode === 'string' && obj.councilCode.trim()) {
    patch.councilCode = sanitizeText(obj.councilCode, 80);
  }
  if (typeof obj.shortBrand === 'string' && obj.shortBrand.trim()) {
    patch.shortBrand = sanitizeText(obj.shortBrand, 60);
  }
  if (typeof obj.specialtyHeadline === 'string' && obj.specialtyHeadline.trim()) {
    patch.specialtyHeadline = sanitizeText(obj.specialtyHeadline, 140);
  }
  if (typeof obj.heroTitle === 'string' && obj.heroTitle.trim()) {
    patch.heroTitle = sanitizeText(obj.heroTitle, 180);
  }
  if (typeof obj.heroSubtitle === 'string' && obj.heroSubtitle.trim()) {
    patch.heroSubtitle = sanitizeText(obj.heroSubtitle, 360);
  }
  if (typeof obj.aboutBio === 'string' && obj.aboutBio.trim()) {
    patch.aboutBio = sanitizeText(obj.aboutBio, 1000);
  }
  if (typeof obj.whatsappNumber === 'string' && obj.whatsappNumber.trim()) {
    patch.whatsappNumber = sanitizeText(obj.whatsappNumber, 40);
  }
  if (typeof obj.phoneNumber === 'string' && obj.phoneNumber.trim()) {
    patch.phoneNumber = sanitizeText(obj.phoneNumber, 40);
  }
  if (typeof obj.contactEmail === 'string' && obj.contactEmail.trim()) {
    patch.contactEmail = sanitizeText(obj.contactEmail, 140);
  }
  if (typeof obj.fullAddress === 'string' && obj.fullAddress.trim()) {
    patch.fullAddress = sanitizeText(obj.fullAddress, 200);
  }
  if (typeof obj.serviceHours === 'string' && obj.serviceHours.trim()) {
    patch.serviceHours = sanitizeText(obj.serviceHours, 120);
  }
  if (
    typeof obj.domainPreference === 'string' &&
    (DOMAIN_PREFERENCES as readonly string[]).includes(obj.domainPreference)
  ) {
    patch.domainPreference = obj.domainPreference as DomainPreference;
  }
  if (typeof obj.desiredDomain === 'string' && obj.desiredDomain.trim()) {
    patch.desiredDomain = sanitizeText(obj.desiredDomain, 140);
  }
  if (obj.initialColorMode === 'dark' || obj.initialColorMode === 'light') {
    patch.initialColorMode = obj.initialColorMode;
  }
  if (
    typeof obj.heroFxMode === 'string' &&
    (HERO_FX_CHOICES as readonly string[]).includes(obj.heroFxMode)
  ) {
    patch.heroFxMode = obj.heroFxMode as HeroFxChoice;
  }
  if (
    typeof obj.fontStyle === 'string' &&
    (FONT_STYLES as readonly string[]).includes(obj.fontStyle)
  ) {
    patch.fontStyle = obj.fontStyle as FontStyleChoice;
  }
  if (
    typeof obj.packageInterest === 'string' &&
    (VALID_PACKAGE_INTERESTS as readonly string[]).includes(obj.packageInterest)
  ) {
    patch.packageInterest = obj.packageInterest as PackageInterest;
  }
  if (typeof obj.additionalNotes === 'string' && obj.additionalNotes.trim()) {
    patch.additionalNotes = sanitizeText(obj.additionalNotes, 1000);
  }

  return patch;
}

export function sanitizeVoiceActions(
  rawActions: unknown,
  context: VoiceContext,
): VoiceAction[] {
  if (!Array.isArray(rawActions)) return [];
  const safe: VoiceAction[] = [];

  for (const item of rawActions.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const type = typeof obj.type === 'string' ? obj.type : '';

    if (context === 'showcase') {
      if (
        type === 'navigate_section' &&
        typeof obj.sectionId === 'string' &&
        (VOICE_SECTION_IDS as readonly string[]).includes(obj.sectionId)
      ) {
        safe.push({ type: 'navigate_section', sectionId: obj.sectionId as VoiceSectionId });
      } else if (
        type === 'switch_profession' &&
        typeof obj.profession === 'string' &&
        (VALID_PROFESSIONS as readonly string[]).includes(obj.profession)
      ) {
        safe.push({ type: 'switch_profession', profession: obj.profession as ProfessionKey });
      } else if (
        type === 'open_modal' &&
        typeof obj.modal === 'string' &&
        (VOICE_MODAL_TARGETS as readonly string[]).includes(obj.modal)
      ) {
        safe.push({ type: 'open_modal', modal: obj.modal as VoiceModalTarget });
      } else if (
        type === 'set_color_mode' &&
        (obj.mode === 'dark' || obj.mode === 'light')
      ) {
        safe.push({ type: 'set_color_mode', mode: obj.mode });
      } else if (type === 'open_welcome_gate') {
        safe.push({ type: 'open_welcome_gate' });
      }
    } else {
      if (
        type === 'go_to_step' &&
        typeof obj.step === 'number' &&
        Number.isInteger(obj.step) &&
        obj.step >= 1 &&
        obj.step <= 6
      ) {
        safe.push({ type: 'go_to_step', step: obj.step as BriefingStepNumber });
      } else if (
        type === 'next_step' ||
        type === 'prev_step' ||
        type === 'apply_suggestions' ||
        type === 'save_draft' ||
        type === 'new_request' ||
        type === 'sign_in' ||
        type === 'close_modal'
      ) {
        safe.push({ type });
      } else if (type === 'fill_fields') {
        const fields = sanitizeFieldPatch(obj.fields);
        if (Object.keys(fields).length > 0) {
          safe.push({ type: 'fill_fields', fields });
        }
      }
    }
  }

  return safe;
}
