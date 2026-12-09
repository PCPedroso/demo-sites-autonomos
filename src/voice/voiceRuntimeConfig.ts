import { sanitizeText, VALID_PROFESSIONS, type ProfessionKey } from '../analytics/metrics.ts';
import type {
  BriefingStepNumber,
  VoiceAction,
  VoiceBriefingFieldKey,
  VoiceBriefingFieldPatch,
  VoiceContext,
  VoiceModalTarget,
  VoiceSectionId,
} from './voiceCommands.ts';

export type VoiceRuleContext = 'both' | 'showcase' | 'briefing';
export type VoiceMatchMode = 'contains' | 'starts_with' | 'exact';

export type VoiceCustomActionType =
  | 'navigate_section'
  | 'find_on_page'
  | 'switch_profession'
  | 'open_modal'
  | 'set_color_mode'
  | 'open_welcome_gate'
  | 'go_to_step'
  | 'next_step'
  | 'prev_step'
  | 'apply_suggestions'
  | 'save_draft'
  | 'new_request'
  | 'sign_in'
  | 'close_modal'
  | 'fill_field';

export const VALID_VOICE_RULE_CONTEXTS: readonly VoiceRuleContext[] = [
  'both',
  'showcase',
  'briefing',
] as const;

export const VALID_VOICE_MATCH_MODES: readonly VoiceMatchMode[] = [
  'contains',
  'starts_with',
  'exact',
] as const;

export const VALID_VOICE_CUSTOM_ACTION_TYPES: readonly VoiceCustomActionType[] = [
  'navigate_section',
  'find_on_page',
  'switch_profession',
  'open_modal',
  'set_color_mode',
  'open_welcome_gate',
  'go_to_step',
  'next_step',
  'prev_step',
  'apply_suggestions',
  'save_draft',
  'new_request',
  'sign_in',
  'close_modal',
  'fill_field',
] as const;

export const VOICE_SHOWCASE_ACTION_TYPES: readonly VoiceCustomActionType[] = [
  'navigate_section',
  'find_on_page',
  'switch_profession',
  'open_modal',
  'set_color_mode',
  'open_welcome_gate',
] as const;

export const VOICE_BRIEFING_ACTION_TYPES: readonly VoiceCustomActionType[] = [
  'go_to_step',
  'next_step',
  'prev_step',
  'apply_suggestions',
  'save_draft',
  'new_request',
  'sign_in',
  'close_modal',
  'fill_field',
] as const;

export interface VoiceTextReplacement {
  id: string;
  enabled: boolean;
  context: VoiceRuleContext;
  from: string;
  to: string;
}

export interface VoiceCustomRule {
  id: string;
  enabled: boolean;
  context: VoiceRuleContext;
  matchMode: VoiceMatchMode;
  trigger: string;
  actionType: VoiceCustomActionType;
  targetValue: string;
  fixedValue: string;
  feedback: string;
}

export interface VoiceRuntimeConfig {
  enabled: boolean;
  version: number;
  textReplacements: VoiceTextReplacement[];
  customRules: VoiceCustomRule[];
  aiGuideMarkdown: string;
  updatedBy: string;
  updatedAtMs: number;
}

export const DEFAULT_VOICE_AI_GUIDE_MARKDOWN = `# Documento Vivo de Treinamento da Ferramenta de Voz

Este documento é lido em tempo de execução tanto pelo interpretador local quanto pelo agente Gemini (\`/api/voice/command\`).
Sempre que você perceber um comando falado que não foi entendido ou caiu no lugar errado, adicione uma correção aqui ou nas regras acima — a mudança vale imediatamente sem precisar reiniciar ou publicar nova versão.

## Orientações gerais de interpretação
- Aceite linguagem natural e coloquial em português do Brasil (ex.: "vai lá embaixo no criador", "muda o subtítulo pra...", "coloca esse texto aqui").
- Na vitrine pública, perguntas sobre quem criou o site, desenvolvedor, autor ou Marau/RS devem ir para \`own-developer-card\`.
- Perguntas sobre o texto/funcionamento das indicações na página vão para \`own-referral-card\`; pedidos para abrir código/links de indicação vão para o modal \`referral\`.
- No briefing guiado, quando houver um campo em foco (\`activeField\`) e o usuário pedir para substituir ou editar sem citar outro campo, aplique o texto diretamente nesse campo.

## Correções aprendidas em uso
- (Adicione aqui novas instruções em tópicos sempre que quiser ajustar o comportamento da IA.)
`;

export const DEFAULT_VOICE_RUNTIME_CONFIG: VoiceRuntimeConfig = {
  enabled: true,
  version: 1,
  textReplacements: [],
  customRules: [],
  aiGuideMarkdown: DEFAULT_VOICE_AI_GUIDE_MARKDOWN,
  updatedBy: 'sistema',
  updatedAtMs: 0,
};

const MAX_REPLACEMENTS = 60;
const MAX_CUSTOM_RULES = 60;
const MAX_AI_GUIDE_LEN = 6000;

const VALID_SECTION_SET = new Set<string>([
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
]);

const VALID_MODAL_SET = new Set<string>([
  'project_request',
  'settings',
  'referral',
  'pix',
  'contact',
]);

const VALID_PROFESSION_SET = new Set<string>(VALID_PROFESSIONS);

const VALID_BRIEFING_FIELDS_SET = new Set<string>([
  'professionKey',
  'customProfessionLabel',
  'serviceModality',
  'cityState',
  'displayName',
  'councilCode',
  'shortBrand',
  'specialtyHeadline',
  'heroTitle',
  'heroSubtitle',
  'aboutBio',
  'whatsappNumber',
  'phoneNumber',
  'contactEmail',
  'fullAddress',
  'serviceHours',
  'domainPreference',
  'desiredDomain',
  'initialColorMode',
  'heroFxMode',
  'fontStyle',
  'packageInterest',
  'additionalNotes',
]);

function normalizeId(raw: unknown, prefix: string, index: number): string {
  if (typeof raw === 'string') {
    const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    if (clean.length >= 2) return clean;
  }
  return `${prefix}_${index + 1}`;
}

export function sanitizeMultilineGuide(raw: unknown, maxLen = MAX_AI_GUIDE_LEN): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\r/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function foldTextBasic(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}@._+\-:/\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeText(raw: unknown, maxLen: number): string {
  return typeof raw === 'string' ? sanitizeText(raw, maxLen) : '';
}

export function sanitizeVoiceTextReplacement(
  raw: unknown,
  index = 0,
): VoiceTextReplacement | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const from = safeText(obj.from, 120);
  const to = safeText(obj.to, 120);
  if (from.length < 2 || !to) return null;
  const context: VoiceRuleContext =
    obj.context === 'showcase' || obj.context === 'briefing' ? obj.context : 'both';
  return {
    id: normalizeId(obj.id, 'rep', index),
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
    context,
    from,
    to,
  };
}

export function sanitizeVoiceCustomRule(
  raw: unknown,
  index = 0,
): VoiceCustomRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const trigger = safeText(obj.trigger, 180);
  if (trigger.length < 2) return null;

  const actionTypeRaw = typeof obj.actionType === 'string' ? obj.actionType : '';
  if (!(VALID_VOICE_CUSTOM_ACTION_TYPES as readonly string[]).includes(actionTypeRaw)) {
    return null;
  }
  const actionType = actionTypeRaw as VoiceCustomActionType;

  const context: VoiceRuleContext =
    obj.context === 'showcase' || obj.context === 'briefing'
      ? obj.context
      : (VOICE_BRIEFING_ACTION_TYPES as readonly string[]).includes(actionType)
        ? 'briefing'
        : 'showcase';

  const matchMode: VoiceMatchMode =
    obj.matchMode === 'exact' || obj.matchMode === 'starts_with'
      ? obj.matchMode
      : 'contains';

  const targetValue = safeText(obj.targetValue, 120);
  const fixedValue = safeText(obj.fixedValue, 300);
  const feedback = safeText(obj.feedback, 200);

  return {
    id: normalizeId(obj.id, 'rule', index),
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
    context,
    matchMode,
    trigger,
    actionType,
    targetValue,
    fixedValue,
    feedback,
  };
}

export function sanitizeVoiceRuntimeConfig(
  raw: unknown,
  options: { updatedAtMs?: number; fallbackToDefaultGuide?: boolean } = {},
): VoiceRuntimeConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_VOICE_RUNTIME_CONFIG,
      updatedAtMs: options.updatedAtMs ?? 0,
    };
  }
  const obj = raw as Record<string, unknown>;
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
  const rawVer = Number(obj.version);
  const version =
    Number.isFinite(rawVer) && rawVer >= 1
      ? Math.min(1_000_000, Math.round(rawVer))
      : 1;

  const textReplacements: VoiceTextReplacement[] = [];
  if (Array.isArray(obj.textReplacements)) {
    for (let i = 0; i < obj.textReplacements.length && textReplacements.length < MAX_REPLACEMENTS; i += 1) {
      const item = sanitizeVoiceTextReplacement(obj.textReplacements[i], i);
      if (item) textReplacements.push(item);
    }
  }

  const customRules: VoiceCustomRule[] = [];
  if (Array.isArray(obj.customRules)) {
    for (let i = 0; i < obj.customRules.length && customRules.length < MAX_CUSTOM_RULES; i += 1) {
      const item = sanitizeVoiceCustomRule(obj.customRules[i], i);
      if (item) customRules.push(item);
    }
  }

  const rawGuide = sanitizeMultilineGuide(obj.aiGuideMarkdown, MAX_AI_GUIDE_LEN);
  const aiGuideMarkdown =
    rawGuide ||
    (options.fallbackToDefaultGuide !== false ? DEFAULT_VOICE_AI_GUIDE_MARKDOWN : '');

  const updatedBy = safeText(obj.updatedBy, 128) || 'admin';
  const updatedAtMs =
    typeof options.updatedAtMs === 'number'
      ? options.updatedAtMs
      : typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? obj.updatedAtMs
        : 0;

  return {
    enabled,
    version,
    textReplacements,
    customRules,
    aiGuideMarkdown,
    updatedBy,
    updatedAtMs,
  };
}

function accentTolerantCharClass(ch: string): string {
  switch (ch) {
    case 'a':
      return '[aáàâãä]';
    case 'e':
      return '[eéèêë]';
    case 'i':
      return '[iíìîï]';
    case 'o':
      return '[oóòôõö]';
    case 'u':
      return '[uúùûü]';
    case 'c':
      return '[cç]';
    case 'n':
      return '[nñ]';
    default:
      return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}

function buildReplacementRegex(fromPhrase: string): RegExp | null {
  const folded = foldTextBasic(fromPhrase);
  if (folded.length < 2) return null;
  const tokens = folded.split(' ').filter(Boolean);
  if (tokens.length === 0) return null;

  const body = tokens
    .map((tok) =>
      tok
        .split('')
        .map((c) => accentTolerantCharClass(c))
        .join(''),
    )
    .join('\\s+');

  const startsWithWord = /[a-z0-9]/.test(folded[0]);
  const endsWithWord = /[a-z0-9]/.test(folded[folded.length - 1]);
  const prefix = startsWithWord ? '(?<![\\p{L}\\p{N}])' : '';
  const suffix = endsWithWord ? '(?![\\p{L}\\p{N}])' : '';

  try {
    return new RegExp(`${prefix}${body}${suffix}`, 'giu');
  } catch {
    return null;
  }
}

export function applyVoiceTextReplacements(
  rawText: string,
  context: VoiceContext,
  replacements: readonly VoiceTextReplacement[],
): { text: string; appliedIds: string[] } {
  let nextText = rawText;
  const appliedIds: string[] = [];

  for (const rep of replacements) {
    if (!rep.enabled) continue;
    if (rep.context !== 'both' && rep.context !== context) continue;
    const re = buildReplacementRegex(rep.from);
    if (!re) continue;
    const replaced = nextText.replace(re, () => {
      if (!appliedIds.includes(rep.id)) {
        appliedIds.push(rep.id);
      }
      return rep.to;
    });
    nextText = replaced;
  }

  return {
    text: nextText.replace(/\s+/g, ' ').trim(),
    appliedIds,
  };
}

function buildActionForCustomRule(
  rule: VoiceCustomRule,
  context: VoiceContext,
  matchedPhrase: string,
  rawText: string,
  activeField?: VoiceBriefingFieldKey | null,
  buildFieldPatch?: (field: VoiceBriefingFieldKey, value: string) => VoiceBriefingFieldPatch | null,
): { action: VoiceAction; defaultFeedback: string } | null {
  if (context === 'showcase') {
    if (rule.actionType === 'navigate_section') {
      const sectionId = VALID_SECTION_SET.has(rule.targetValue)
        ? (rule.targetValue as VoiceSectionId)
        : null;
      if (!sectionId) return null;
      return {
        action: { type: 'navigate_section', sectionId },
        defaultFeedback: `Navegando para ${sectionId}.`,
      };
    }
    if (rule.actionType === 'find_on_page') {
      const q = sanitizeText(rule.fixedValue || rule.targetValue || matchedPhrase, 80);
      if (q.length < 2) return null;
      return {
        action: { type: 'find_on_page', query: q },
        defaultFeedback: `Localizando "${q}" na página.`,
      };
    }
    if (rule.actionType === 'switch_profession') {
      const prof = VALID_PROFESSION_SET.has(rule.targetValue)
        ? (rule.targetValue as ProfessionKey)
        : null;
      if (!prof) return null;
      return {
        action: { type: 'switch_profession', profession: prof },
        defaultFeedback: `Alternando para o modelo ${prof}.`,
      };
    }
    if (rule.actionType === 'open_modal') {
      const modal = VALID_MODAL_SET.has(rule.targetValue)
        ? (rule.targetValue as VoiceModalTarget)
        : null;
      if (!modal) return null;
      return {
        action: { type: 'open_modal', modal },
        defaultFeedback: 'Abrindo janela solicitada.',
      };
    }
    if (rule.actionType === 'set_color_mode') {
      const mode = rule.targetValue === 'light' ? 'light' : 'dark';
      return {
        action: { type: 'set_color_mode', mode },
        defaultFeedback: mode === 'light' ? 'Ativando modo claro.' : 'Ativando modo escuro.',
      };
    }
    if (rule.actionType === 'open_welcome_gate') {
      return {
        action: { type: 'open_welcome_gate' },
        defaultFeedback: 'Abrindo escolha de profissões.',
      };
    }
    return null;
  }

  // Briefing context
  if (rule.actionType === 'go_to_step') {
    const stepNum = Number(rule.targetValue);
    if (!Number.isInteger(stepNum) || stepNum < 1 || stepNum > 6) return null;
    return {
      action: { type: 'go_to_step', step: stepNum as BriefingStepNumber },
      defaultFeedback: `Indo para a etapa ${stepNum}.`,
    };
  }
  if (
    rule.actionType === 'next_step' ||
    rule.actionType === 'prev_step' ||
    rule.actionType === 'apply_suggestions' ||
    rule.actionType === 'save_draft' ||
    rule.actionType === 'new_request' ||
    rule.actionType === 'sign_in' ||
    rule.actionType === 'close_modal'
  ) {
    return {
      action: { type: rule.actionType },
      defaultFeedback: 'Ação executada no briefing.',
    };
  }
  if (rule.actionType === 'fill_field') {
    const resolvedField =
      rule.targetValue === '__active_field__'
        ? activeField || null
        : VALID_BRIEFING_FIELDS_SET.has(rule.targetValue)
          ? (rule.targetValue as VoiceBriefingFieldKey)
          : null;
    if (!resolvedField) return null;

    let spokenValue = rule.fixedValue.trim();
    if (!spokenValue) {
      const triggerRe = buildReplacementRegex(matchedPhrase);
      if (triggerRe) {
        const match = triggerRe.exec(rawText);
        if (match) {
          spokenValue = rawText
            .slice(match.index + match[0].length)
            .replace(/^[\s:,\-]+/, '')
            .replace(/^["'“”«»`]+|["'“”«»`]+$/g, '')
            .trim();
        }
      }
    }

    const safeValue = sanitizeText(spokenValue, 1000);
    if (!safeValue) return null;

    if (buildFieldPatch) {
      const normalizedPatch = buildFieldPatch(resolvedField, safeValue);
      if (!normalizedPatch || Object.keys(normalizedPatch).length === 0) return null;
      return {
        action: { type: 'fill_fields', fields: normalizedPatch },
        defaultFeedback: 'Campo atualizado por regra personalizada.',
      };
    }

    const patch: VoiceBriefingFieldPatch = {};
    if (resolvedField === 'initialColorMode') {
      patch.initialColorMode = foldTextBasic(safeValue).includes('claro') || foldTextBasic(safeValue).includes('light') ? 'light' : 'dark';
    } else if (resolvedField === 'serviceModality') {
      const normV = foldTextBasic(safeValue);
      patch.serviceModality = normV.includes('hibrid')
        ? 'hibrido'
        : normV.includes('online')
          ? 'online'
          : 'presencial';
    } else {
      (patch as Record<string, string>)[resolvedField] = safeValue;
    }

    return {
      action: { type: 'fill_fields', fields: patch },
      defaultFeedback: 'Campo atualizado por regra personalizada.',
    };
  }

  return null;
}

export function matchVoiceCustomRules(
  rawText: string,
  normText: string,
  context: VoiceContext,
  rules: readonly VoiceCustomRule[],
  activeField?: VoiceBriefingFieldKey | null,
  buildFieldPatch?: (field: VoiceBriefingFieldKey, value: string) => VoiceBriefingFieldPatch | null,
): { matched: true; ruleId: string; actions: VoiceAction[]; feedback: string } | null {
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.context !== 'both' && rule.context !== context) continue;

    const variants = rule.trigger
      .split(/[|;]+/)
      .map((v) => foldTextBasic(v))
      .filter((v) => v.length >= 2);

    for (const variant of variants) {
      let matched = false;
      if (rule.matchMode === 'exact') {
        matched = normText === variant;
      } else if (rule.matchMode === 'starts_with') {
        matched = normText === variant || normText.startsWith(`${variant} `) || normText.startsWith(`${variant}:`);
      } else {
        matched = normText.includes(variant);
      }

      if (!matched) continue;

      const built = buildActionForCustomRule(
        rule,
        context,
        variant,
        rawText,
        activeField,
        buildFieldPatch,
      );
      if (!built) continue;

      return {
        matched: true,
        ruleId: rule.id,
        actions: [built.action],
        feedback: rule.feedback.trim() || built.defaultFeedback,
      };
    }
  }
  return null;
}

export interface VoiceTrainingLogEntry {
  id: string;
  atMs: number;
  context: VoiceContext;
  currentStep?: number;
  activeField?: VoiceBriefingFieldKey | null;
  transcript: string;
  normalizedTranscript: string;
  source: 'custom_rule' | 'local' | 'gemini' | 'unrecognized';
  feedback: string;
  actionsSummary: string;
}

const VOICE_LOG_STORAGE_KEY = 'voice_training_recent_log_v1';
const MAX_VOICE_LOG_ENTRIES = 25;

export function readVoiceTrainingLog(): VoiceTrainingLogEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(VOICE_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is VoiceTrainingLogEntry =>
        Boolean(item && typeof item === 'object' && typeof item.transcript === 'string'),
      )
      .slice(0, MAX_VOICE_LOG_ENTRIES);
  } catch {
    return [];
  }
}

export function recordVoiceTrainingLog(
  entry: Omit<VoiceTrainingLogEntry, 'id' | 'atMs'>,
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const cleanTranscript = sanitizeText(entry.transcript, 300);
  if (!cleanTranscript) return;
  try {
    const current = readVoiceTrainingLog();
    const nextItem: VoiceTrainingLogEntry = {
      ...entry,
      id: `vlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      atMs: Date.now(),
      transcript: cleanTranscript,
      normalizedTranscript: foldTextBasic(cleanTranscript),
      feedback: sanitizeText(entry.feedback, 220),
      actionsSummary: sanitizeText(entry.actionsSummary, 160),
    };
    const next = [nextItem, ...current].slice(0, MAX_VOICE_LOG_ENTRIES);
    window.localStorage.setItem(VOICE_LOG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore localStorage quota/privacy errors
  }
}

export function clearVoiceTrainingLog(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(VOICE_LOG_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
