import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  Eye,
  FileCode2,
  History,
  Mic,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { PROFESSION_LABELS, VALID_PROFESSIONS } from '../../analytics/metrics';
import { saveVoiceRuntimeConfig } from '../../firebase/client';
import { formatFirestoreActionError } from '../../firebase/errors';
import {
  BRIEFING_FIELD_LABELS,
  BRIEFING_STEP_TITLES,
  parseVoiceCommandLocally,
  VALID_BRIEFING_FIELD_KEYS,
  VOICE_MODAL_TARGETS,
  VOICE_SECTION_IDS,
  VOICE_SECTION_LABELS,
  type BriefingStepNumber,
  type VoiceBriefingFieldKey,
  type VoiceContext,
  type VoiceModalTarget,
  type VoiceSectionId,
} from '../../voice/voiceCommands';
import {
  clearVoiceTrainingLog,
  DEFAULT_VOICE_AI_GUIDE_MARKDOWN,
  readVoiceTrainingLog,
  sanitizeVoiceRuntimeConfig,
  VOICE_BRIEFING_ACTION_TYPES,
  VOICE_SHOWCASE_ACTION_TYPES,
  type VoiceCustomActionType,
  type VoiceCustomRule,
  type VoiceMatchMode,
  type VoiceRuleContext,
  type VoiceRuntimeConfig,
  type VoiceTextReplacement,
  type VoiceTrainingLogEntry,
} from '../../voice/voiceRuntimeConfig';
import { MarkdownViewer } from '../common/MarkdownViewer';

interface VoiceTrainingTabProps {
  runtimeConfig: VoiceRuntimeConfig;
  onConfigSaved?: (next: VoiceRuntimeConfig) => void;
}

const MODAL_LABELS: Record<VoiceModalTarget, string> = {
  project_request: 'Briefing Guiado (Solicitar Site)',
  settings: 'Preferências e Conta Google',
  referral: 'Indicações (Meus links)',
  pix: 'Receba por Pix',
  contact: 'Atendimento Direto / Chat',
};

const ACTION_TYPE_LABELS: Record<VoiceCustomActionType, string> = {
  navigate_section: 'Ir para seção da página',
  find_on_page: 'Buscar trecho na página',
  switch_profession: 'Trocar profissão modelo',
  open_modal: 'Abrir modal',
  set_color_mode: 'Mudar tema claro/escuro',
  open_welcome_gate: 'Abrir tela inicial (profissões)',
  go_to_step: 'Ir para etapa do briefing (1-6)',
  next_step: 'Próxima etapa',
  prev_step: 'Etapa anterior',
  apply_suggestions: 'Aplicar sugestões da área',
  save_draft: 'Salvar rascunho',
  new_request: 'Nova solicitação',
  sign_in: 'Entrar com Google',
  close_modal: 'Fechar modal',
  fill_field: 'Preencher/substituir campo',
};

const MATCH_MODE_LABELS: Record<VoiceMatchMode, string> = {
  contains: 'Contém frase',
  starts_with: 'Começa com',
  exact: 'Frase exata',
};

const CONTEXT_LABELS: Record<VoiceRuleContext, string> = {
  both: 'Ambos',
  showcase: 'Vitrine',
  briefing: 'Briefing',
};

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function getDefaultTargetForAction(actionType: VoiceCustomActionType): string {
  switch (actionType) {
    case 'navigate_section':
      return 'own-developer-card';
    case 'switch_profession':
      return 'engenheiro';
    case 'open_modal':
      return 'project_request';
    case 'set_color_mode':
      return 'light';
    case 'go_to_step':
      return '2';
    case 'fill_field':
      return '__active_field__';
    default:
      return '';
  }
}

export function VoiceTrainingTab({
  runtimeConfig,
  onConfigSaved,
}: VoiceTrainingTabProps) {
  const [draft, setDraft] = useState<VoiceRuntimeConfig>(runtimeConfig);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Sync incoming Firestore updates only when user hasn't edited locally
  React.useEffect(() => {
    if (!dirty) {
      setDraft(runtimeConfig);
    }
  }, [runtimeConfig, dirty]);

  // Simulator state
  const [simPhrase, setSimPhrase] = useState('');
  const [simContext, setSimContext] = useState<VoiceContext>('showcase');
  const [simActiveField, setSimActiveField] = useState<VoiceBriefingFieldKey | ''>('');

  // Recent log capture
  const [recentLogs, setRecentLogs] = useState<VoiceTrainingLogEntry[]>(() =>
    readVoiceTrainingLog(),
  );

  // Guide view mode
  const [guideMode, setGuideMode] = useState<'edit' | 'preview'>('edit');

  // New replacement form
  const [repFrom, setRepFrom] = useState('');
  const [repTo, setRepTo] = useState('');
  const [repContext, setRepContext] = useState<VoiceRuleContext>('both');

  // New custom rule form
  const [ruleContext, setRuleContext] = useState<VoiceRuleContext>('showcase');
  const [ruleMatchMode, setRuleMatchMode] = useState<VoiceMatchMode>('contains');
  const [ruleTrigger, setRuleTrigger] = useState('');
  const [ruleActionType, setRuleActionType] =
    useState<VoiceCustomActionType>('navigate_section');
  const [ruleTargetValue, setRuleTargetValue] = useState('own-developer-card');
  const [ruleFixedValue, setRuleFixedValue] = useState('');
  const [ruleFeedback, setRuleFeedback] = useState('');

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const newRuleSectionRef = useRef<HTMLDivElement | null>(null);
  const newRepSectionRef = useRef<HTMLDivElement | null>(null);

  const updateDraft = (updater: (prev: VoiceRuntimeConfig) => VoiceRuntimeConfig) => {
    setDraft((prev) => updater(prev));
    setDirty(true);
    setSaveMessage(null);
    setSaveError(null);
  };

  const simulation = useMemo(() => {
    const clean = simPhrase.trim();
    if (!clean) return null;
    return parseVoiceCommandLocally(clean, simContext, {
      activeField:
        simContext === 'briefing' && simActiveField
          ? (simActiveField as VoiceBriefingFieldKey)
          : null,
      runtimeConfig: draft,
    });
  }, [draft, simActiveField, simContext, simPhrase]);

  const handleSave = async () => {
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      const saved = await saveVoiceRuntimeConfig({
        enabled: draft.enabled,
        version: draft.version + 1,
        textReplacements: draft.textReplacements,
        customRules: draft.customRules,
        aiGuideMarkdown: draft.aiGuideMarkdown,
      });
      setDraft(saved);
      setDirty(false);
      onConfigSaved?.(saved);
      setSaveMessage(
        `Documento salvo (v${saved.version}) e aplicado em tempo real para todos os visitantes e servidor IA.`,
      );
    } catch (err) {
      setSaveError(
        formatFirestoreActionError(
          err,
          'Não foi possível salvar o documento de voz agora.',
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddReplacement = (e: React.FormEvent) => {
    e.preventDefault();
    const from = repFrom.trim();
    const to = repTo.trim();
    if (from.length < 2 || !to) return;
    if (draft.textReplacements.length >= 60) {
      setSaveError('Limite máximo de 60 correções de fala atingido.');
      return;
    }
    const item: VoiceTextReplacement = {
      id: createId('rep'),
      enabled: true,
      context: repContext,
      from,
      to,
    };
    updateDraft((prev) => ({
      ...prev,
      textReplacements: [item, ...prev.textReplacements],
    }));
    setRepFrom('');
    setRepTo('');
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const trigger = ruleTrigger.trim();
    if (trigger.length < 2) return;
    if (draft.customRules.length >= 60) {
      setSaveError('Limite máximo de 60 regras diretas atingido.');
      return;
    }
    const effectiveContext: VoiceRuleContext =
      ruleContext === 'both'
        ? (VOICE_BRIEFING_ACTION_TYPES as readonly string[]).includes(ruleActionType)
          ? 'briefing'
          : 'showcase'
        : ruleContext;

    const item: VoiceCustomRule = {
      id: createId('rule'),
      enabled: true,
      context: effectiveContext,
      matchMode: ruleMatchMode,
      trigger,
      actionType: ruleActionType,
      targetValue: ruleTargetValue.trim(),
      fixedValue: ruleFixedValue.trim(),
      feedback: ruleFeedback.trim(),
    };
    updateDraft((prev) => ({
      ...prev,
      customRules: [item, ...prev.customRules],
    }));
    setRuleTrigger('');
    setRuleFixedValue('');
    setRuleFeedback('');
  };

  const handlePromotePhraseToRule = (
    phrase: string,
    ctx: VoiceContext,
    activeField?: VoiceBriefingFieldKey | null,
  ) => {
    setRuleContext(ctx);
    const defaultAction: VoiceCustomActionType =
      ctx === 'briefing'
        ? activeField
          ? 'fill_field'
          : 'go_to_step'
        : 'navigate_section';
    setRuleActionType(defaultAction);
    setRuleTargetValue(
      defaultAction === 'fill_field' && activeField
        ? activeField
        : getDefaultTargetForAction(defaultAction),
    );
    setRuleTrigger(phrase.trim());
    setRuleMatchMode('contains');
    newRuleSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handlePromotePhraseToReplacement = (phrase: string, ctx: VoiceContext) => {
    setRepContext(ctx);
    setRepFrom(phrase.trim());
    newRepSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleAppendNoteToMarkdown = (phrase: string, ctx: VoiceContext) => {
    const scopeLabel = ctx === 'briefing' ? 'Briefing' : 'Vitrine';
    const noteLine = `- [${scopeLabel}] Quando o usuário disser "${phrase.trim()}", interpretar como: (descreva aqui a intenção esperada).`;
    updateDraft((prev) => ({
      ...prev,
      aiGuideMarkdown: `${prev.aiGuideMarkdown.trimEnd()}\n${noteLine}\n`.slice(0, 6000),
    }));
    setGuideMode('edit');
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      {
        enabled: draft.enabled,
        textReplacements: draft.textReplacements,
        customRules: draft.customRules,
        aiGuideMarkdown: draft.aiGuideMarkdown,
      },
      null,
      2,
    );
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `documento-voz-v${draft.version}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const sanitized = sanitizeVoiceRuntimeConfig(parsed, {
        fallbackToDefaultGuide: false,
      });
      updateDraft((prev) => ({
        ...prev,
        enabled: sanitized.enabled,
        textReplacements: sanitized.textReplacements,
        customRules: sanitized.customRules,
        aiGuideMarkdown: sanitized.aiGuideMarkdown || prev.aiGuideMarkdown,
      }));
      setSaveMessage('Arquivo carregado no rascunho. Clique em "Salvar e aplicar agora" para publicar.');
    } catch {
      setSaveError('Arquivo JSON inválido para importação do documento de voz.');
    }
  };

  const availableActionsForContext =
    ruleContext === 'briefing' ? VOICE_BRIEFING_ACTION_TYPES : VOICE_SHOWCASE_ACTION_TYPES;

  const handleChangeRuleContext = (nextCtx: VoiceRuleContext) => {
    const resolvedCtx: VoiceRuleContext = nextCtx === 'both' ? 'showcase' : nextCtx;
    setRuleContext(resolvedCtx);
    const allowed =
      resolvedCtx === 'briefing'
        ? VOICE_BRIEFING_ACTION_TYPES
        : VOICE_SHOWCASE_ACTION_TYPES;
    if (!(allowed as readonly string[]).includes(ruleActionType)) {
      const firstAction = allowed[0];
      setRuleActionType(firstAction);
      setRuleTargetValue(getDefaultTargetForAction(firstAction));
    }
  };

  const handleChangeRuleActionType = (nextType: VoiceCustomActionType) => {
    setRuleActionType(nextType);
    setRuleTargetValue(getDefaultTargetForAction(nextType));
  };

  return (
    <div className="space-y-5">
      {/* Header & Live Persistence Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Mic
                className="w-5 h-5 text-emerald-700 dark:text-[#10B981]"
                aria-hidden="true"
              />
              <h2 className="text-base sm:text-lg font-bold tracking-tight">
                Treinamento & Documento Editável de Voz
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-slate-100 dark:bg-[#1A2540] text-slate-700 dark:text-slate-300 tabular-nums">
                v{draft.version}
              </span>
              {dirty && (
                <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#FFDDB8]">
                  Alterações não salvas
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Edite correções de transcrição, regras diretas e orientações para a IA em tempo de execução. Ao salvar, todos os navegadores e o servidor passam a obedecer às novas regras na hora.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] cursor-pointer">
              <input
                id="voice-training-enabled-toggle"
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) =>
                  updateDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="rounded border-slate-300"
              />
              <span>{draft.enabled ? 'Regras ativas' : 'Regras pausadas'}</span>
            </label>

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exportar JSON</span>
            </button>

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Importar</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json"
              onChange={(e) => void handleImportJson(e)}
              className="hidden"
            />

            <button
              type="button"
              id="voice-training-save-btn"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saving ? 'Salvando...' : 'Salvar e aplicar agora'}</span>
            </button>
          </div>
        </div>

        {saveMessage && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{saveMessage}</span>
          </div>
        )}

        {saveError && (
          <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
            {saveError}
          </div>
        )}
      </section>

      {/* Live Simulator + Recent Captured Commands */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Play
              className="w-4 h-4 text-sky-600 dark:text-[#38BDF8]"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-sm font-bold">Simulador Instantâneo</h3>
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Teste qualquer frase antes de salvar e corrija na hora se não caiu onde você queria.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="voice-sim-context" className="block text-[11px] font-semibold mb-1">
                Contexto de teste
              </label>
              <select
                id="voice-sim-context"
                value={simContext}
                onChange={(e) => setSimContext(e.target.value as VoiceContext)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
              >
                <option value="showcase">Vitrine Pública (site)</option>
                <option value="briefing">Briefing Guiado (modal)</option>
              </select>
            </div>

            {simContext === 'briefing' && (
              <div>
                <label htmlFor="voice-sim-active-field" className="block text-[11px] font-semibold mb-1">
                  Campo em foco simulado
                </label>
                <select
                  id="voice-sim-active-field"
                  value={simActiveField}
                  onChange={(e) =>
                    setSimActiveField(e.target.value as VoiceBriefingFieldKey | '')
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
                >
                  <option value="">Nenhum campo focado</option>
                  {VALID_BRIEFING_FIELD_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {BRIEFING_FIELD_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="voice-sim-input" className="block text-[11px] font-semibold mb-1">
              Frase falada para testar
            </label>
            <input
              id="voice-sim-input"
              type="text"
              value={simPhrase}
              onChange={(e) => setSimPhrase(e.target.value)}
              placeholder={
                simContext === 'showcase'
                  ? 'Ex.: encontre quem criou a pagina'
                  : 'Ex.: substitua o conteúdo deste campo para: Novo texto'
              }
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120]"
            />
          </div>

          {simulation && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  Origem:{' '}
                  {simulation.matched ? (
                    simulation.source === 'custom_rule' ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Regra personalizada ({simulation.matchedRuleId})
                      </span>
                    ) : (
                      <span className="text-sky-700 dark:text-sky-400">
                        Parser local padrão
                      </span>
                    )
                  ) : (
                    <span className="text-amber-700 dark:text-amber-400">
                      Será enviado à IA Gemini (com seu Documento Markdown)
                    </span>
                  )}
                </span>
              </div>

              {simulation.rewrittenText &&
                simulation.rewrittenText.toLowerCase() !== simPhrase.trim().toLowerCase() && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Após correções de fala:{' '}
                    <strong className="font-mono">{simulation.rewrittenText}</strong>
                  </p>
                )}

              {simulation.matched ? (
                <>
                  <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                    Feedback: {simulation.feedback}
                  </p>
                  <pre className="p-2 rounded bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 text-[11px] overflow-x-auto font-mono">
                    {JSON.stringify(simulation.actions, null, 2)}
                  </pre>
                </>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Nenhuma regra direta ou padrão local capturou esta frase. Você pode transformá-la em regra instantânea ou documentar abaixo para a IA.
                </p>
              )}

              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    handlePromotePhraseToRule(
                      simPhrase,
                      simContext,
                      simActiveField || null,
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Wand2 className="w-3 h-3" aria-hidden="true" />
                  <span>Criar regra direta</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePromotePhraseToReplacement(simPhrase, simContext)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  <span>Substituição de fala</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAppendNoteToMarkdown(simPhrase, simContext)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  <span>Anotar para IA</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Recent Captured Commands */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History
                className="w-4 h-4 text-emerald-700 dark:text-[#10B981]"
                aria-hidden="true"
              />
              <div>
                <h3 className="text-sm font-bold">Últimos comandos falados neste navegador</h3>
                <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  Clique em qualquer comando que falhou ou foi impreciso para criar uma correção em 1 clique.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setRecentLogs(readVoiceTrainingLog())}
                className="px-2 py-1 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Atualizar
              </button>
              {recentLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    clearVoiceTrainingLog();
                    setRecentLogs([]);
                  }}
                  className="px-2 py-1 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>

          {recentLogs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400">
              Nenhum comando gravado neste navegador ainda. Use o botão de microfone no site ou no briefing e volte aqui para revisar ou treinar variações.
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 max-h-72 overflow-y-auto">
              {recentLogs.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                      &ldquo;{item.transcript}&rdquo;
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.context === 'briefing' ? 'Briefing' : 'Vitrine'}
                      {' · '}
                      <span
                        className={
                          item.source === 'unrecognized'
                            ? 'text-red-600 dark:text-red-400 font-semibold'
                            : item.source === 'custom_rule'
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : ''
                        }
                      >
                        {item.source === 'unrecognized'
                          ? 'Não reconhecido'
                          : item.source === 'custom_rule'
                            ? 'Regra personalizada'
                            : item.source === 'gemini'
                              ? 'Gemini IA'
                              : 'Parser local'}
                      </span>
                      {item.actionsSummary ? ` · ${item.actionsSummary}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSimContext(item.context);
                        setSimActiveField(item.activeField || '');
                        setSimPhrase(item.transcript);
                      }}
                      className="px-2 py-1 text-[11px] font-semibold rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Testar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handlePromotePhraseToRule(
                          item.transcript,
                          item.context,
                          item.activeField || null,
                        )
                      }
                      className="px-2 py-1 text-[11px] font-semibold rounded bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 cursor-pointer"
                    >
                      Corrigir
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Custom Phrase Rules & Text Replacements */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Custom Direct Rules */}
        <section
          ref={newRuleSectionRef}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-4"
        >
          <div>
            <h3 className="text-sm font-bold">
              Regras Diretas (Frase → Ação Prioritária)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
              Executadas antes do parser padrão e da IA. Separe sinônimos com <code className="font-mono">|</code> (ex.: <code className="font-mono">quem fez|criador|autor</code>).
            </p>
          </div>

          <form onSubmit={handleAddRule} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3.5 space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label htmlFor="voice-rule-context" className="block text-[11px] font-semibold mb-1">
                  Onde aplicar
                </label>
                <select
                  id="voice-rule-context"
                  value={ruleContext}
                  onChange={(e) => handleChangeRuleContext(e.target.value as VoiceRuleContext)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                >
                  <option value="showcase">Vitrine Pública</option>
                  <option value="briefing">Briefing Guiado</option>
                </select>
              </div>
              <div>
                <label htmlFor="voice-rule-match" className="block text-[11px] font-semibold mb-1">
                  Critério
                </label>
                <select
                  id="voice-rule-match"
                  value={ruleMatchMode}
                  onChange={(e) => setRuleMatchMode(e.target.value as VoiceMatchMode)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                >
                  <option value="contains">Contém frase</option>
                  <option value="starts_with">Começa com</option>
                  <option value="exact">Frase exata</option>
                </select>
              </div>
              <div>
                <label htmlFor="voice-rule-action" className="block text-[11px] font-semibold mb-1">
                  Ação a executar
                </label>
                <select
                  id="voice-rule-action"
                  value={ruleActionType}
                  onChange={(e) =>
                    handleChangeRuleActionType(e.target.value as VoiceCustomActionType)
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                >
                  {availableActionsForContext.map((act) => (
                    <option key={act} value={act}>
                      {ACTION_TYPE_LABELS[act]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="voice-rule-trigger" className="block text-[11px] font-semibold mb-1">
                Frase-gatilho ou variações (use | entre variações)
              </label>
              <input
                id="voice-rule-trigger"
                type="text"
                required
                maxLength={180}
                value={ruleTrigger}
                onChange={(e) => setRuleTrigger(e.target.value)}
                placeholder="Ex.: mostrar quem programou|quem fez a pagina"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
              />
            </div>

            {/* Dynamic target selector */}
            {ruleActionType === 'navigate_section' && (
              <div>
                <label htmlFor="voice-rule-target" className="block text-[11px] font-semibold mb-1">
                  Seção destino
                </label>
                <select
                  id="voice-rule-target"
                  value={ruleTargetValue}
                  onChange={(e) => setRuleTargetValue(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                >
                  {VOICE_SECTION_IDS.map((sec) => (
                    <option key={sec} value={sec}>
                      {VOICE_SECTION_LABELS[sec]} ({sec})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {ruleActionType === 'switch_profession' && (
              <div>
                <label htmlFor="voice-rule-target" className="block text-[11px] font-semibold mb-1">
                  Profissão destino
                </label>
                <select
                  id="voice-rule-target"
                  value={ruleTargetValue}
                  onChange={(e) => setRuleTargetValue(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                >
                  {VALID_PROFESSIONS.map((prof) => (
                    <option key={prof} value={prof}>
                      {PROFESSION_LABELS[prof]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {ruleActionType === 'open_modal' && (
              <div>
                <label htmlFor="voice-rule-target" className="block text-[11px] font-semibold mb-1">
                  Modal destino
                </label>
                <select
                  id="voice-rule-target"
                  value={ruleTargetValue}
                  onChange={(e) => setRuleTargetValue(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                >
                  {VOICE_MODAL_TARGETS.map((m) => (
                    <option key={m} value={m}>
                      {MODAL_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {ruleActionType === 'set_color_mode' && (
              <div>
                <label htmlFor="voice-rule-target" className="block text-[11px] font-semibold mb-1">
                  Tema
                </label>
                <select
                  id="voice-rule-target"
                  value={ruleTargetValue}
                  onChange={(e) => setRuleTargetValue(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                >
                  <option value="light">Claro (light)</option>
                  <option value="dark">Escuro (dark)</option>
                </select>
              </div>
            )}

            {ruleActionType === 'go_to_step' && (
              <div>
                <label htmlFor="voice-rule-target" className="block text-[11px] font-semibold mb-1">
                  Etapa do briefing
                </label>
                <select
                  id="voice-rule-target"
                  value={ruleTargetValue}
                  onChange={(e) => setRuleTargetValue(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                >
                  {([1, 2, 3, 4, 5, 6] as BriefingStepNumber[]).map((num) => (
                    <option key={num} value={String(num)}>
                      {BRIEFING_STEP_TITLES[num]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {ruleActionType === 'fill_field' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label htmlFor="voice-rule-target" className="block text-[11px] font-semibold mb-1">
                    Campo alvo
                  </label>
                  <select
                    id="voice-rule-target"
                    value={ruleTargetValue}
                    onChange={(e) => setRuleTargetValue(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  >
                    <option value="__active_field__">Campo atualmente em foco</option>
                    {VALID_BRIEFING_FIELD_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {BRIEFING_FIELD_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="voice-rule-fixed" className="block text-[11px] font-semibold mb-1">
                    Valor fixo (vazio = usa texto após gatilho)
                  </label>
                  <input
                    id="voice-rule-fixed"
                    type="text"
                    maxLength={300}
                    value={ruleFixedValue}
                    onChange={(e) => setRuleFixedValue(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                  />
                </div>
              </div>
            )}

            {ruleActionType === 'find_on_page' && (
              <div>
                <label htmlFor="voice-rule-fixed" className="block text-[11px] font-semibold mb-1">
                  Termo exato para localizar na página
                </label>
                <input
                  id="voice-rule-fixed"
                  type="text"
                  maxLength={80}
                  value={ruleFixedValue}
                  onChange={(e) => setRuleFixedValue(e.target.value)}
                  placeholder="Ex.: certificado HTTPS"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                />
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
              <div className="flex-1">
                <label htmlFor="voice-rule-feedback" className="block text-[11px] font-semibold mb-1">
                  Mensagem de retorno (opcional)
                </label>
                <input
                  id="voice-rule-feedback"
                  type="text"
                  maxLength={200}
                  value={ruleFeedback}
                  onChange={(e) => setRuleFeedback(e.target.value)}
                  placeholder="Ex.: Mostrando o desenvolvedor da página."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                />
              </div>
              <button
                type="submit"
                id="voice-add-rule-btn"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Adicionar regra</span>
              </button>
            </div>
          </form>

          {draft.customRules.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nenhuma regra direta personalizada cadastrada ainda.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 max-h-72 overflow-y-auto">
              {draft.customRules.map((rule) => (
                <div
                  key={rule.id}
                  className="p-3 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            customRules: prev.customRules.map((r) =>
                              r.id === rule.id ? { ...r, enabled: e.target.checked } : r,
                            ),
                          }))
                        }
                        aria-label={`Ativar regra ${rule.trigger}`}
                      />
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 dark:bg-[#1A2540]">
                        {CONTEXT_LABELS[rule.context]}
                      </span>
                      <span className="px-1.5 py-0.5 text-[10px] rounded border border-slate-200 dark:border-slate-700">
                        {MATCH_MODE_LABELS[rule.matchMode]}
                      </span>
                      <strong className="font-semibold break-words">{rule.trigger}</strong>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      → {ACTION_TYPE_LABELS[rule.actionType]}
                      {rule.targetValue ? ` (${rule.targetValue})` : ''}
                      {rule.fixedValue ? ` = "${rule.fixedValue}"` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        customRules: prev.customRules.filter((r) => r.id !== rule.id),
                      }))
                    }
                    aria-label="Remover regra"
                    className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Speech / Text Replacements */}
        <section
          ref={newRepSectionRef}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-4"
        >
          <div>
            <h3 className="text-sm font-bold">
              Correções de Fala & Sinônimos
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
              Normaliza palavras que o microfone transcreve errado ou jeitos pessoais de falar antes de interpretar (ex.: <code className="font-mono">sub título</code> → <code className="font-mono">subtítulo</code>).
            </p>
          </div>

          <form onSubmit={handleAddReplacement} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-3.5 space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label htmlFor="voice-rep-from" className="block text-[11px] font-semibold mb-1">
                  Quando ouvir
                </label>
                <input
                  id="voice-rep-from"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={repFrom}
                  onChange={(e) => setRepFrom(e.target.value)}
                  placeholder="Ex.: sub título"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                />
              </div>
              <div>
                <label htmlFor="voice-rep-to" className="block text-[11px] font-semibold mb-1">
                  Corrigir para
                </label>
                <input
                  id="voice-rep-to"
                  type="text"
                  required
                  minLength={1}
                  maxLength={120}
                  value={repTo}
                  onChange={(e) => setRepTo(e.target.value)}
                  placeholder="Ex.: subtítulo"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                />
              </div>
              <div>
                <label htmlFor="voice-rep-context" className="block text-[11px] font-semibold mb-1">
                  Contexto
                </label>
                <select
                  id="voice-rep-context"
                  value={repContext}
                  onChange={(e) => setRepContext(e.target.value as VoiceRuleContext)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31]"
                >
                  <option value="both">Ambos</option>
                  <option value="showcase">Vitrine</option>
                  <option value="briefing">Briefing</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                id="voice-add-rep-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950 hover:opacity-90 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Adicionar correção</span>
              </button>
            </div>
          </form>

          {draft.textReplacements.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nenhuma correção de fala cadastrada ainda.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 max-h-72 overflow-y-auto">
              {draft.textReplacements.map((rep) => (
                <div
                  key={rep.id}
                  className="p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={rep.enabled}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          textReplacements: prev.textReplacements.map((item) =>
                            item.id === rep.id
                              ? { ...item, enabled: e.target.checked }
                              : item,
                          ),
                        }))
                      }
                      aria-label={`Ativar substituição ${rep.from}`}
                    />
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 dark:bg-[#1A2540]">
                      {CONTEXT_LABELS[rep.context]}
                    </span>
                    <span className="font-mono text-slate-700 dark:text-slate-300 break-all">
                      &ldquo;{rep.from}&rdquo;
                    </span>
                    <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                    <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 break-all">
                      &ldquo;{rep.to}&rdquo;
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        textReplacements: prev.textReplacements.filter((item) => item.id !== rep.id),
                      }))
                    }
                    aria-label="Remover correção de fala"
                    className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Editable AI Training Document (Markdown) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <FileCode2
              className="w-5 h-5 text-emerald-700 dark:text-[#10B981]"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-sm sm:text-base font-bold">
                Documento Markdown de Instruções para a IA (Tempo Real)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Escreva livremente regras de interpretação, exemplos e exceções. Este texto é enviado automaticamente nas instruções de sistema do Gemini a cada comando livre.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setGuideMode('edit')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                guideMode === 'edit'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-[#10B981] dark:bg-emerald-950/30 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              onClick={() => setGuideMode('preview')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                guideMode === 'preview'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-[#10B981] dark:bg-emerald-950/30 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Visualizar</span>
            </button>
            <button
              type="button"
              onClick={() =>
                updateDraft((prev) => ({
                  ...prev,
                  aiGuideMarkdown: DEFAULT_VOICE_AI_GUIDE_MARKDOWN,
                }))
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restaurar padrão</span>
            </button>
          </div>
        </div>

        {guideMode === 'edit' ? (
          <div className="space-y-1.5">
            <textarea
              id="voice-ai-guide-textarea"
              rows={12}
              maxLength={6000}
              value={draft.aiGuideMarkdown}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  aiGuideMarkdown: e.target.value,
                }))
              }
              className="w-full px-3.5 py-3 text-xs sm:text-sm font-mono leading-relaxed rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100"
            />
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Dica: mantenha tópicos diretos e objetivos para maior precisão da IA.</span>
              <span className="tabular-nums">{draft.aiGuideMarkdown.length}/6000 caracteres</span>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] p-4">
            <MarkdownViewer markdown={draft.aiGuideMarkdown} />
          </div>
        )}
      </section>
    </div>
  );
}
