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
import {
  applyVoiceTextReplacements,
  matchVoiceCustomRules,
  type VoiceRuntimeConfig,
} from './voiceRuntimeConfig.ts';

export type VoiceContext = 'showcase' | 'briefing';

export type VoiceSectionId =
  | 'inicio'
  | 'sobre'
  | 'servicos'
  | 'agendamento'
  | 'como-funciona'
  | 'depoimentos'
  | 'duvidas'
  | 'contato'
  | 'quero-meu-site'
  | 'own-referral-card'
  | 'own-commercial-params'
  | 'own-developer-card';

export const VOICE_SECTION_IDS: readonly VoiceSectionId[] = [
  'inicio',
  'sobre',
  'servicos',
  'agendamento',
  'como-funciona',
  'depoimentos',
  'duvidas',
  'contato',
  'quero-meu-site',
  'own-referral-card',
  'own-commercial-params',
  'own-developer-card',
] as const;

export const VOICE_SECTION_LABELS: Record<VoiceSectionId, string> = {
  inicio: 'Início',
  sobre: 'Sobre',
  servicos: 'Serviços',
  agendamento: 'Agendamento',
  'como-funciona': 'Como funciona',
  depoimentos: 'Depoimentos',
  duvidas: 'Dúvidas',
  contato: 'Contato',
  'quero-meu-site': 'Quero um site',
  'own-referral-card': 'Programa de Indicação',
  'own-commercial-params': 'Prazos e manutenção',
  'own-developer-card': 'Desenvolvedor da página',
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

export type VoiceBriefingFieldKey = keyof VoiceBriefingFieldPatch;

export const BRIEFING_FIELD_LABELS: Record<VoiceBriefingFieldKey, string> = {
  professionKey: 'Área de atuação',
  customProfessionLabel: 'Profissão / especialidade',
  serviceModality: 'Modalidade de atendimento',
  cityState: 'Cidade e Estado de atuação',
  displayName: 'Nome completo ou nome do escritório',
  councilCode: 'Registro no conselho profissional',
  shortBrand: 'Nome curto para barra superior',
  specialtyHeadline: 'Especialidade principal',
  heroTitle: 'Título principal da capa',
  heroSubtitle: 'Subtítulo de apoio da capa',
  aboutBio: 'Sobre você / trajetória profissional',
  whatsappNumber: 'WhatsApp oficial',
  phoneNumber: 'Telefone fixo',
  contactEmail: 'E-mail de contato',
  fullAddress: 'Endereço completo',
  serviceHours: 'Horários de atendimento',
  domainPreference: 'Escolha do domínio',
  desiredDomain: 'Domínio pretendido',
  initialColorMode: 'Modo de cor inicial',
  heroFxMode: 'Efeito visual da capa',
  fontStyle: 'Estilo das letras',
  packageInterest: 'Pacote pretendido',
  additionalNotes: 'Observações adicionais',
};

export const VALID_BRIEFING_FIELD_KEYS: readonly VoiceBriefingFieldKey[] = Object.keys(
  BRIEFING_FIELD_LABELS,
) as VoiceBriefingFieldKey[];

export const DOM_ID_TO_BRIEFING_FIELD: Record<string, VoiceBriefingFieldKey> = {
  'cli-prof': 'professionKey',
  'cli-modality': 'serviceModality',
  'cli-custom-prof': 'customProfessionLabel',
  'cli-city': 'cityState',
  'cli-display-name': 'displayName',
  'cli-council': 'councilCode',
  'cli-short-brand': 'shortBrand',
  'cli-specialty': 'specialtyHeadline',
  'cli-hero-title': 'heroTitle',
  'cli-hero-sub': 'heroSubtitle',
  'cli-about-bio': 'aboutBio',
  'cli-wa': 'whatsappNumber',
  'cli-phone': 'phoneNumber',
  'cli-email': 'contactEmail',
  'cli-address': 'fullAddress',
  'cli-hours': 'serviceHours',
  'cli-domain-pref': 'domainPreference',
  'cli-desired-domain': 'desiredDomain',
  'cli-color-mode': 'initialColorMode',
  'cli-fx': 'heroFxMode',
  'cli-font-style': 'fontStyle',
  'cli-pkg': 'packageInterest',
  'cli-notes': 'additionalNotes',
};

export const BRIEFING_FIELD_TO_DOM_ID: Partial<Record<VoiceBriefingFieldKey, string>> = {
  professionKey: 'cli-prof',
  serviceModality: 'cli-modality',
  customProfessionLabel: 'cli-custom-prof',
  cityState: 'cli-city',
  displayName: 'cli-display-name',
  councilCode: 'cli-council',
  shortBrand: 'cli-short-brand',
  specialtyHeadline: 'cli-specialty',
  heroTitle: 'cli-hero-title',
  heroSubtitle: 'cli-hero-sub',
  aboutBio: 'cli-about-bio',
  whatsappNumber: 'cli-wa',
  phoneNumber: 'cli-phone',
  contactEmail: 'cli-email',
  fullAddress: 'cli-address',
  serviceHours: 'cli-hours',
  domainPreference: 'cli-domain-pref',
  desiredDomain: 'cli-desired-domain',
  initialColorMode: 'cli-color-mode',
  heroFxMode: 'cli-fx',
  fontStyle: 'cli-font-style',
  packageInterest: 'cli-pkg',
  additionalNotes: 'cli-notes',
};

export interface VoiceParseOptions {
  activeField?: VoiceBriefingFieldKey | null;
  runtimeConfig?: VoiceRuntimeConfig | null;
}

export type VoiceAction =
  | { type: 'navigate_section'; sectionId: VoiceSectionId }
  | { type: 'find_on_page'; query: string }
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
  source?: 'custom_rule' | 'local';
  rewrittenText?: string;
  appliedReplacementIds?: string[];
  matchedRuleId?: string;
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

function cleanSpokenValue(
  raw: string,
  maxLen: number,
  options: { keepTrailingSentencePunctuation?: boolean } = {},
): string {
  let text = raw.trim().replace(/^[:,\-.\s]+/, '');
  // Strip wrapping quotes if user or STT enclosed the new value in quotes
  for (let i = 0; i < 2; i += 1) {
    text = text.replace(/^["'“”«»`]+|["'“”«»`]+$/g, '').trim();
  }
  text = options.keepTrailingSentencePunctuation
    ? text.replace(/^[:,\-.\s]+/, '').trim()
    : text.replace(/^[:,\-.\s]+|[,.\s]+$/g, '').trim();
  // Re-strip quotes in case there was trailing punctuation after closing quote
  text = text.replace(/^["'“”«»`]+|["'“”«»`]+$/g, '').trim();
  return sanitizeText(text, maxLen);
}

function foldWithSourceIndex(rawInput: string): {
  raw: string;
  folded: string;
  toRawIdx: number[];
} {
  const raw = rawInput.normalize('NFC');
  let folded = '';
  const toRawIdx: number[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    const base = ch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

    for (let j = 0; j < base.length; j += 1) {
      const c = base[j];
      const safe = /[a-z0-9@._+\-:/]/.test(c) ? c : ' ';
      folded += safe;
      toRawIdx.push(i);
    }
  }

  return { raw, folded, toRawIdx };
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

const BRIEFING_FIELD_ALIAS_ITEMS: ReadonlyArray<{
  field: VoiceBriefingFieldKey;
  alias: string;
  requiresContextVerb?: boolean;
}> = [
  { field: 'specialtyHeadline', alias: 'especialidade principal subtitulo curto' },
  { field: 'displayName', alias: 'nome completo ou nome do escritorio' },
  { field: 'customProfessionLabel', alias: 'qual e a sua profissao especialidade' },
  { field: 'heroSubtitle', alias: 'subtitulo de apoio da capa' },
  { field: 'shortBrand', alias: 'nome curto para barra superior' },
  { field: 'shortBrand', alias: 'nome curto da barra superior' },
  { field: 'aboutBio', alias: 'sobre voce trajetoria profissional' },
  { field: 'desiredDomain', alias: 'dominio pretendido ou nome do link' },
  { field: 'councilCode', alias: 'registro no conselho profissional' },
  { field: 'professionKey', alias: 'area de atuacao modelo base' },
  { field: 'cityState', alias: 'cidade e estado de atuacao' },
  { field: 'domainPreference', alias: 'escolha do endereco dominio' },
  { field: 'whatsappNumber', alias: 'whatsapp oficial com ddd' },
  { field: 'heroTitle', alias: 'titulo principal da capa' },
  { field: 'contactEmail', alias: 'e-mail de contato no site' },
  { field: 'contactEmail', alias: 'email de contato no site' },
  { field: 'serviceModality', alias: 'modalidade de atendimento' },
  { field: 'serviceHours', alias: 'horarios de atendimento' },
  { field: 'serviceHours', alias: 'horario de atendimento' },
  { field: 'shortBrand', alias: 'nome na barra superior' },
  { field: 'heroSubtitle', alias: 'texto de apoio da capa' },
  { field: 'customProfessionLabel', alias: 'qual e a sua profissao' },
  { field: 'aboutBio', alias: 'trajetoria profissional' },
  { field: 'specialtyHeadline', alias: 'especialidade principal' },
  { field: 'phoneNumber', alias: 'telefone fixo ligacao' },
  { field: 'additionalNotes', alias: 'observacoes adicionais' },
  { field: 'heroFxMode', alias: 'efeito visual da capa' },
  { field: 'councilCode', alias: 'registro no conselho' },
  { field: 'councilCode', alias: 'conselho profissional' },
  { field: 'displayName', alias: 'meu nome profissional' },
  { field: 'whatsappNumber', alias: 'numero do whatsapp' },
  { field: 'heroSubtitle', alias: 'subtitulo de apoio' },
  { field: 'heroSubtitle', alias: 'subtitulo da capa' },
  { field: 'additionalNotes', alias: 'observacoes finais' },
  { field: 'domainPreference', alias: 'escolha do dominio' },
  { field: 'initialColorMode', alias: 'modo de cor inicial' },
  { field: 'displayName', alias: 'nome do escritorio' },
  { field: 'displayName', alias: 'nome profissional' },
  { field: 'fontStyle', alias: 'estilo tipografico' },
  { field: 'desiredDomain', alias: 'dominio pretendido' },
  { field: 'packageInterest', alias: 'pacote pretendido' },
  { field: 'additionalNotes', alias: 'notas adicionais' },
  { field: 'cityState', alias: 'cidade de atuacao' },
  { field: 'heroSubtitle', alias: 'subtitulo apoio' },
  { field: 'specialtyHeadline', alias: 'subtitulo curto' },
  { field: 'whatsappNumber', alias: 'whatsapp oficial' },
  { field: 'heroTitle', alias: 'chamada principal' },
  { field: 'heroTitle', alias: 'titulo principal' },
  { field: 'contactEmail', alias: 'e-mail de contato' },
  { field: 'contactEmail', alias: 'email de contato' },
  { field: 'fullAddress', alias: 'endereco completo' },
  { field: 'fontStyle', alias: 'estilo das letras' },
  { field: 'desiredDomain', alias: 'endereco do site' },
  { field: 'cityState', alias: 'cidade e estado' },
  { field: 'heroTitle', alias: 'frase principal' },
  { field: 'customProfessionLabel', alias: 'outra profissao' },
  { field: 'heroTitle', alias: 'titulo da capa' },
  { field: 'displayName', alias: 'nome completo' },
  { field: 'phoneNumber', alias: 'telefone fixo' },
  { field: 'professionKey', alias: 'area de atuacao' },
  { field: 'heroFxMode', alias: 'efeito de fundo' },
  { field: 'heroFxMode', alias: 'efeito da capa' },
  { field: 'aboutBio', alias: 'minha historia' },
  { field: 'desiredDomain', alias: 'nome do link' },
  { field: 'fullAddress', alias: 'endereco fisico' },
  { field: 'shortBrand', alias: 'barra superior' },
  { field: 'professionKey', alias: 'modelo base' },
  { field: 'customProfessionLabel', alias: 'outra area' },
  { field: 'initialColorMode', alias: 'tema inicial' },
  { field: 'heroSubtitle', alias: 'subtitulo', requiresContextVerb: true },
  { field: 'aboutBio', alias: 'sobre voce' },
  { field: 'aboutBio', alias: 'apresentacao', requiresContextVerb: true },
  { field: 'additionalNotes', alias: 'observacoes' },
  { field: 'additionalNotes', alias: 'observacao' },
  { field: 'shortBrand', alias: 'nome curto' },
  { field: 'displayName', alias: 'meu nome' },
  { field: 'professionKey', alias: 'minha area' },
  { field: 'aboutBio', alias: 'trajetoria' },
  { field: 'aboutBio', alias: 'sobre mim' },
  { field: 'aboutBio', alias: 'biografia' },
  { field: 'serviceModality', alias: 'modalidade' },
  { field: 'specialtyHeadline', alias: 'especialidade', requiresContextVerb: true },
  { field: 'packageInterest', alias: 'pacote', requiresContextVerb: true },
  { field: 'desiredDomain', alias: 'dominio' },
  { field: 'fullAddress', alias: 'endereco' },
  { field: 'serviceHours', alias: 'horarios' },
  { field: 'serviceHours', alias: 'horario' },
  { field: 'phoneNumber', alias: 'telefone' },
  { field: 'whatsappNumber', alias: 'whatsapp' },
  { field: 'contactEmail', alias: 'e-mail' },
  { field: 'contactEmail', alias: 'email' },
  { field: 'councilCode', alias: 'registro' },
  { field: 'councilCode', alias: 'conselho' },
  { field: 'heroTitle', alias: 'titulo', requiresContextVerb: true },
  { field: 'cityState', alias: 'cidade' },
  { field: 'whatsappNumber', alias: 'whats' },
  { field: 'whatsappNumber', alias: 'celular' },
  { field: 'shortBrand', alias: 'marca' },
  { field: 'fontStyle', alias: 'tipografia', requiresContextVerb: true },
  { field: 'fontStyle', alias: 'fonte', requiresContextVerb: true },
  { field: 'heroFxMode', alias: 'efeito', requiresContextVerb: true },
  { field: 'whatsappNumber', alias: 'zap' },
  { field: 'aboutBio', alias: 'sobre', requiresContextVerb: true },
];

const BRIEFING_FIELD_ALIASES = [...BRIEFING_FIELD_ALIAS_ITEMS].sort(
  (a, b) => b.alias.length - a.alias.length,
);

const EDIT_VERB_PATTERN =
  '(?:substitu[ae]|substituir|troque|trocar|atualize|atualizar|altere|alterar|mude|mudar|edite|editar|modifique|modificar|corrija|corrigir|ajuste|ajustar|preencha|preencher|coloque|colocar|escreva|escrever|digite|digitar|defina|definir|insira|inserir|informe|informar|ponha|reponha)';

const EXPLICIT_EDIT_PREFIX_RE = new RegExp(
  `^\\s*(?:por favor\\s+)?(?:(?<verb>${EDIT_VERB_PATTERN})\\s+)?(?:(?:o|a|os|as)\\s+(?:conteudo|texto|valor|informacao|dados|frase|descricao|nome|numero)\\s+)?(?:(?:do|da|dos|das|no|na|nos|nas|em|de|o|a)\\s+)?(?:(?:campo|caixa|bloco|item)\\s+)?(?:de\\s+|do\\s+|da\\s+|o\\s+|a\\s+)?`,
);

const ACTIVE_FIELD_EDIT_RE = new RegExp(
  `^\\s*(?:por favor\\s+)?${EDIT_VERB_PATTERN}\\s+(?:(?:(?:o|a|este|esse|deste|desse|neste|nesse)\\s+)?(?:conteudo|texto|valor|informacao|frase|descricao|campo(?:\\s+(?:atual|selecionado))?)\\s+)?(?:(?:d[eo]s?t[ea]|ness[ea]|nest[ea])\\s+(?:campo|caixa|area)\\s+|aqui\\s+|isso\\s+)?(?:(?:para|por|como|com|em)\\s*[:=\\-]?|[:=])?\\s*(.+)$`,
);

const PROSE_FIELDS = new Set<VoiceBriefingFieldKey>([
  'heroTitle',
  'heroSubtitle',
  'aboutBio',
  'additionalNotes',
  'fullAddress',
]);

const FIELD_MAX_LENGTHS: Record<VoiceBriefingFieldKey, number> = {
  professionKey: 40,
  customProfessionLabel: 80,
  serviceModality: 40,
  cityState: 80,
  displayName: 120,
  councilCode: 80,
  shortBrand: 60,
  specialtyHeadline: 140,
  heroTitle: 180,
  heroSubtitle: 360,
  aboutBio: 1000,
  whatsappNumber: 40,
  phoneNumber: 40,
  contactEmail: 140,
  fullAddress: 200,
  serviceHours: 120,
  domainPreference: 40,
  desiredDomain: 140,
  initialColorMode: 20,
  heroFxMode: 30,
  fontStyle: 40,
  packageInterest: 40,
  additionalNotes: 1000,
};

function applyValueToBriefingField(
  field: VoiceBriefingFieldKey,
  rawValue: string,
): VoiceBriefingFieldPatch | null {
  const maxLen = FIELD_MAX_LENGTHS[field] ?? 180;
  const cleaned = cleanSpokenValue(rawValue, maxLen, {
    keepTrailingSentencePunctuation: PROSE_FIELDS.has(field),
  });
  if (!cleaned) return null;

  const normVal = normalizeVoiceText(cleaned);
  if (!normVal) return null;

  if (field === 'professionKey') {
    const prof = matchProfessionAlias(normVal);
    if (prof) {
      return { professionKey: prof };
    }
    if (cleaned.length >= 3) {
      return { professionKey: 'outro', customProfessionLabel: cleaned };
    }
    return null;
  }

  if (field === 'serviceModality') {
    if (/\b(hibrido|presencial e online|online e presencial)\b/.test(normVal)) {
      return { serviceModality: 'hibrido' };
    }
    if (/\bonline\b/.test(normVal)) {
      return { serviceModality: 'online' };
    }
    if (/\bpresencial\b/.test(normVal)) {
      return { serviceModality: 'presencial' };
    }
    return null;
  }

  if (field === 'initialColorMode') {
    if (/\b(claro|light|branco)\b/.test(normVal)) {
      return { initialColorMode: 'light' };
    }
    if (/\b(escuro|dark|noturno)\b/.test(normVal)) {
      return { initialColorMode: 'dark' };
    }
    return null;
  }

  if (field === 'heroFxMode') {
    if (/\bconstelacao\b/.test(normVal)) return { heroFxMode: 'constelacao' };
    if (/\bgrade\b/.test(normVal)) return { heroFxMode: 'grade3d' };
    if (/\baurora\b/.test(normVal)) return { heroFxMode: 'aurora' };
    if (/\b(estatico|sem efeito)\b/.test(normVal)) return { heroFxMode: 'estatico' };
    if (/\bhibrido\b/.test(normVal)) return { heroFxMode: 'hibrido' };
    return null;
  }

  if (field === 'fontStyle') {
    if (/\b(serif|editorial|classica|elegante)\b/.test(normVal)) {
      return { fontStyle: 'editorial_serif' };
    }
    if (/\b(sans|tecnica|moderna|geometrica|limpa|padrao)\b/.test(normVal)) {
      return { fontStyle: 'tecnica_sans' };
    }
    return null;
  }

  if (field === 'packageInterest') {
    if (/\bessencial\b/.test(normVal)) return { packageInterest: 'essencial' };
    if (/\bprofissional\b/.test(normVal)) return { packageInterest: 'profissional' };
    if (/\bcompleto\b/.test(normVal)) return { packageInterest: 'completo' };
    if (/\b(nao definido|decidir depois|sem preferencia)\b/.test(normVal)) {
      return { packageInterest: 'nao_definido' };
    }
    return null;
  }

  if (field === 'domainPreference') {
    if (/\b(proprio|com br|meu dominio)\b/.test(normVal)) {
      return { domainPreference: 'dominio_proprio' };
    }
    if (/\b(subdominio|gratuito|ai studio)\b/.test(normVal)) {
      return { domainPreference: 'ai_studio_gratuito' };
    }
    return null;
  }

  if (field === 'whatsappNumber' || field === 'phoneNumber') {
    if (cleaned.replace(/\D/g, '').length < 8) return null;
  }

  if (field === 'contactEmail') {
    const emailMatch = cleaned.match(/\b([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})\b/i);
    if (!emailMatch?.[1]) return null;
    return { contactEmail: emailMatch[1].toLowerCase() };
  }

  if (field === 'desiredDomain') {
    const domain = cleaned.toLowerCase().replace(/\s+/g, '');
    return {
      desiredDomain: domain,
      domainPreference: 'dominio_proprio',
    };
  }

  if (cleaned.length < 2) return null;
  return { [field]: cleaned } as VoiceBriefingFieldPatch;
}

function buildAliasPattern(alias: string): string {
  return alias
    .split(' ')
    .map((tok) => tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[\\s/().,-]+');
}

function extractExplicitFieldEdit(rawText: string): VoiceBriefingFieldPatch | null {
  const { raw, folded, toRawIdx } = foldWithSourceIndex(rawText);
  const prefixMatch = EXPLICIT_EDIT_PREFIX_RE.exec(folded);
  if (!prefixMatch) return null;

  const hasVerb = Boolean(prefixMatch.groups?.verb);
  const afterPrefixIdx = prefixMatch[0].length;
  const remainderFolded = folded.slice(afterPrefixIdx);

  for (const spec of BRIEFING_FIELD_ALIASES) {
    if (spec.requiresContextVerb && !hasVerb) {
      continue;
    }

    const aliasEndLookahead = hasVerb
      ? '(?:\\s+(?:para|por|como|com|em|e)\\s*[:=\\-]?\\s*|\\s*[:=]\\s*)'
      : '(?:\\s*[:=]\\s*|\\s+(?:para|por|como|e)\\s*[:=\\-]?\\s*)';

    const aliasRe = new RegExp(
      `^\\s*${buildAliasPattern(spec.alias)}${aliasEndLookahead}(.+)$`,
    );
    const match = aliasRe.exec(remainderFolded);
    if (!match) continue;

    // Locate where capture group 1 starts in remainderFolded
    const valueFoldedOffset =
      afterPrefixIdx + match[0].length - match[1].length;
    const rawStart = toRawIdx[valueFoldedOffset];
    if (rawStart === undefined) continue;

    const rawValue = raw.slice(rawStart);
    const patch = applyValueToBriefingField(spec.field, rawValue);
    if (patch) return patch;
  }

  return null;
}

function extractActiveFieldEdit(
  rawText: string,
  activeField: VoiceBriefingFieldKey,
): VoiceBriefingFieldPatch | null {
  const { raw, folded, toRawIdx } = foldWithSourceIndex(rawText);
  const match = ACTIVE_FIELD_EDIT_RE.exec(folded);
  if (!match?.[1]) return null;

  const valueFoldedOffset = match[0].length - match[1].length;
  const rawStart = toRawIdx[valueFoldedOffset];
  if (rawStart === undefined) return null;

  const rawValue = raw.slice(rawStart);
  const normVal = normalizeVoiceText(rawValue);
  if (
    !normVal ||
    /^(?:a\s+)?(?:etapa|passo|bloco|aba|menu)\s*[1-6]?\b/.test(normVal) ||
    /^(?:area|identidade|contato|conteudo|visual|escopo)$/.test(normVal)
  ) {
    return null;
  }

  return applyValueToBriefingField(activeField, rawValue);
}

function extractBriefingFieldsLocally(
  originalText: string,
  norm: string,
): VoiceBriefingFieldPatch {
  const explicitPatch = extractExplicitFieldEdit(originalText);
  if (explicitPatch) {
    return explicitPatch;
  }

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
    /(?:especialidade(?:\s+principal)?(?:\s+[eé])?|subt[ií]tulo\s+curto(?:\s+[eé])?)\s+(.+)$/i,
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
  } else if (fields.customProfessionLabel) {
    parts.push(`profissão "${fields.customProfessionLabel}"`);
  }
  if (fields.serviceModality) parts.push(`modalidade ${fields.serviceModality}`);
  if (fields.cityState) parts.push(`cidade "${fields.cityState}"`);
  if (fields.displayName) parts.push(`nome "${fields.displayName}"`);
  if (fields.shortBrand) parts.push(`marca "${fields.shortBrand}"`);
  if (fields.specialtyHeadline) parts.push(`especialidade "${fields.specialtyHeadline}"`);
  if (fields.heroTitle) parts.push(`título da capa "${fields.heroTitle}"`);
  if (fields.heroSubtitle) parts.push(`subtítulo da capa "${fields.heroSubtitle}"`);
  if (fields.aboutBio) parts.push('texto sobre você');
  if (fields.councilCode) parts.push(`registro "${fields.councilCode}"`);
  if (fields.whatsappNumber) parts.push(`WhatsApp ${fields.whatsappNumber}`);
  if (fields.phoneNumber) parts.push(`telefone ${fields.phoneNumber}`);
  if (fields.contactEmail) parts.push(`e-mail ${fields.contactEmail}`);
  if (fields.desiredDomain) parts.push(`domínio ${fields.desiredDomain}`);
  else if (fields.domainPreference) parts.push('preferência de domínio');
  if (fields.fullAddress) parts.push('endereço');
  if (fields.serviceHours) parts.push('horários');
  if (fields.initialColorMode) {
    parts.push(fields.initialColorMode === 'light' ? 'tema claro' : 'tema escuro');
  }
  if (fields.heroFxMode) parts.push(`efeito ${fields.heroFxMode}`);
  if (fields.fontStyle) parts.push(`fonte ${fields.fontStyle}`);
  if (fields.packageInterest) {
    parts.push(`pacote ${PACKAGE_LABELS[fields.packageInterest]}`);
  }
  if (fields.additionalNotes) parts.push('observações adicionais');
  return parts.length > 0 ? `Preenchido: ${parts.join(', ')}.` : 'Campos atualizados.';
}

function parseBriefingCommandLocally(
  rawText: string,
  norm: string,
  options?: VoiceParseOptions,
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

  // 2. Explicit field extraction before ambiguous keyword step jumps
  const fields = extractBriefingFieldsLocally(rawText, norm);
  if (Object.keys(fields).length > 0) {
    return {
      matched: true,
      actions: [{ type: 'fill_fields', fields }],
      feedback: summarizeFieldsPatch(fields),
    };
  }

  // 2b. Edit command referencing the currently focused/active field
  if (options?.activeField) {
    const activePatch = extractActiveFieldEdit(rawText, options.activeField);
    if (activePatch && Object.keys(activePatch).length > 0) {
      return {
        matched: true,
        actions: [{ type: 'fill_fields', fields: activePatch }],
        feedback: summarizeFieldsPatch(activePatch),
      };
    }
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

const SEARCH_STOP_WORDS = new Set([
  'encontre',
  'encontrar',
  'procure',
  'procurar',
  'localizar',
  'localize',
  'busque',
  'buscar',
  'mostre',
  'mostrar',
  'ver',
  'ir',
  'va',
  'para',
  'a',
  'o',
  'as',
  'os',
  'um',
  'uma',
  'uns',
  'umas',
  'de',
  'da',
  'do',
  'das',
  'dos',
  'na',
  'no',
  'nas',
  'nos',
  'em',
  'por',
  'com',
  'que',
  'onde',
  'fica',
  'esta',
  'estao',
  'fala',
  'falam',
  'falando',
  'diz',
  'sobre',
  'parte',
  'secao',
  'bloco',
  'area',
  'trecho',
  'texto',
  'pagina',
  'site',
]);

function extractPageSearchQuery(norm: string): string {
  const tokens = norm
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !SEARCH_STOP_WORDS.has(t));
  return sanitizeText(tokens.join(' '), 80);
}

function parseShowcaseCommandLocally(norm: string): VoiceParseResult {
  // 0. Developer / page creator card (before generic "sobre"/"contato"/"desenvolvimento")
  if (
    /\b(desenvolvedor|programador|criador|autor|nexuslabs|nexus labs|nexus|paulo cesar|pedroso|marau|quem fez|quem criou|quem desenvolveu|responsavel pela pagina|dono da pagina|dono do site)\b/.test(
      norm,
    ) &&
    !/\b(briefing|solicitar|montar|pedir)\b/.test(norm)
  ) {
    return {
      matched: true,
      actions: [{ type: 'navigate_section', sectionId: 'own-developer-card' }],
      feedback: 'Mostrando o desenvolvedor da página.',
    };
  }

  // 1. Referral: either scroll to the on-page section or open the referral modal
  if (
    /\b(indicac(?:ao|oes)?|indique|programa de indicacao|meses gratis|comissao|meu codigo|compartilhar codigo)\b/.test(
      norm,
    )
  ) {
    const wantsPageSection =
      /\b(encontr[ae]|procur[ae]|localiz[ae]|busque|onde|parte|secao|bloco|texto|ler|fala|explica|regras)\b/.test(
        norm,
      ) && !/\b(abrir|meu codigo|meus links|compartilhar)\b/.test(norm);

    if (wantsPageSection) {
      return {
        matched: true,
        actions: [{ type: 'navigate_section', sectionId: 'own-referral-card' }],
        feedback: 'Mostrando a parte sobre Indicação na página.',
      };
    }

    return {
      matched: true,
      actions: [{ type: 'open_modal', modal: 'referral' }],
      feedback: 'Abrindo Indicações.',
    };
  }

  // 2. Commercial parameters (delivery estimate & maintenance)
  if (
    /\b(prazo(?:s)? de entrega|prazo|manutencao|acompanhamento mensal|suporte mensal)\b/.test(
      norm,
    )
  ) {
    return {
      matched: true,
      actions: [{ type: 'navigate_section', sectionId: 'own-commercial-params' }],
      feedback: 'Mostrando prazos e manutenção na página.',
    };
  }

  // 3. Modals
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
    /\b(atendimento direto|falar direto|abrir chat|mandar mensagem|conversar|protocolo|agendar conversa)\b/.test(
      norm,
    )
  ) {
    return {
      matched: true,
      actions: [{ type: 'open_modal', modal: 'contact' }],
      feedback: 'Abrindo atendimento direto.',
    };
  }

  // 4. Welcome gate
  if (/\b(tela inicial|escolher area|escolher profissao|modelos iniciais|lista de profissoes)\b/.test(norm)) {
    return {
      matched: true,
      actions: [{ type: 'open_welcome_gate' }],
      feedback: 'Abrindo escolha de profissões.',
    };
  }

  // 5. Color mode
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

  // 6. Profession switching
  const prof = matchProfessionAlias(norm);
  if (prof) {
    return {
      matched: true,
      actions: [{ type: 'switch_profession', profession: prof }],
      feedback: `Exibindo modelo de ${PROFESSION_LABELS[prof]}.`,
    };
  }

  // 7. Showcase menu / section navigation
  const isSearchQuery =
    /\b(encontr[ae]|procur[ae]|localiz[ae]|busque|onde fala|onde fica|onde esta|parte que fala|parte onde)\b/.test(
      norm,
    );

  const sectionRules: Array<{ id: VoiceSectionId; re: RegExp }> = [
    {
      id: 'agendamento',
      re: /\b(agendamento|simular agenda|agenda online|marcar horario|horarios disponiveis|agendar consulta|agendar avaliacao|agendar aula|agendar visita|agendar reuniao|ir para agenda|abrir agenda|agendar)\b/,
    },
    { id: 'servicos', re: /\b(servicos|areas de atuacao|especialidades)\b/ },
    { id: 'como-funciona', re: /\b(como funciona|passo a passo|etapas)\b/ },
    { id: 'depoimentos', re: /\b(depoimentos|relatos|avaliacoes)\b/ },
    { id: 'duvidas', re: /\b(duvidas|perguntas|faq)\b/ },
    { id: 'contato', re: /\b(contato|endereco|telefone|localizacao|fale)\b/ },
    { id: 'quero-meu-site', re: /\b(quero meu site|quero um site|meu site|pacotes|precos|valores)\b/ },
    { id: 'inicio', re: /\b(inicio|topo|comeco|capa|voltar ao inicio)\b/ },
  ];

  // Only match "sobre" when it is NOT just the preposition in "fala sobre X" / "encontre ... sobre X"
  const explicitSobre =
    /\b(quem e|biografia|perfil)\b/.test(norm) ||
    (/\bsobre\b/.test(norm) && !isSearchQuery && !/\bfala sobre\b/.test(norm));
  if (explicitSobre) {
    return {
      matched: true,
      actions: [{ type: 'navigate_section', sectionId: 'sobre' }],
      feedback: `Indo para ${VOICE_SECTION_LABELS.sobre}.`,
    };
  }

  for (const rule of sectionRules) {
    if (rule.re.test(norm)) {
      return {
        matched: true,
        actions: [{ type: 'navigate_section', sectionId: rule.id }],
        feedback: `Indo para ${VOICE_SECTION_LABELS[rule.id]}.`,
      };
    }
  }

  // 8. Generic on-page discovery ("encontre ...", "onde fala sobre ...")
  if (isSearchQuery) {
    const query = extractPageSearchQuery(norm);
    if (query.length >= 2) {
      return {
        matched: true,
        actions: [{ type: 'find_on_page', query }],
        feedback: `Localizando "${query}" na página.`,
      };
    }
  }

  return { matched: false, actions: [], feedback: '' };
}

export function parseVoiceCommandLocally(
  rawText: string,
  context: VoiceContext,
  options?: VoiceParseOptions,
): VoiceParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { matched: false, actions: [], feedback: '' };
  }

  const runtimeCfg = options?.runtimeConfig;
  const runtimeEnabled = runtimeCfg ? runtimeCfg.enabled : false;
  const replaced = runtimeEnabled && runtimeCfg && runtimeCfg.textReplacements.length > 0
    ? applyVoiceTextReplacements(trimmed, context, runtimeCfg.textReplacements)
    : { text: trimmed, appliedIds: [] as string[] };

  const effectiveText = replaced.text || trimmed;
  const norm = normalizeVoiceText(effectiveText);
  if (!norm) {
    return {
      matched: false,
      actions: [],
      feedback: '',
      rewrittenText: effectiveText,
      appliedReplacementIds: replaced.appliedIds,
    };
  }

  if (runtimeEnabled && runtimeCfg && runtimeCfg.customRules.length > 0) {
    const customMatch = matchVoiceCustomRules(
      effectiveText,
      norm,
      context,
      runtimeCfg.customRules,
      options?.activeField,
      applyValueToBriefingField,
    );
    if (customMatch) {
      const safeActions = sanitizeVoiceActions(customMatch.actions, context);
      if (safeActions.length > 0) {
        return {
          matched: true,
          actions: safeActions,
          feedback: customMatch.feedback,
          source: 'custom_rule',
          rewrittenText: effectiveText,
          appliedReplacementIds: replaced.appliedIds,
          matchedRuleId: customMatch.ruleId,
        };
      }
    }
  }

  const baseResult =
    context === 'briefing'
      ? parseBriefingCommandLocally(effectiveText, norm, options)
      : parseShowcaseCommandLocally(norm);

  return {
    ...baseResult,
    source: baseResult.matched ? 'local' : undefined,
    rewrittenText: effectiveText,
    appliedReplacementIds: replaced.appliedIds,
  };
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
        type === 'find_on_page' &&
        typeof obj.query === 'string' &&
        obj.query.trim().length >= 2
      ) {
        safe.push({ type: 'find_on_page', query: sanitizeText(obj.query, 80) });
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
