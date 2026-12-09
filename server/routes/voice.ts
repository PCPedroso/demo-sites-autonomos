import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { Router, type Request, type Response } from 'express';
import { sanitizeText } from '../../src/analytics/metrics.ts';
import {
  BRIEFING_FIELD_LABELS,
  VALID_BRIEFING_FIELD_KEYS,
  parseVoiceCommandLocally,
  sanitizeVoiceActions,
  type VoiceAction,
  type VoiceBriefingFieldKey,
  type VoiceContext,
} from '../../src/voice/voiceCommands.ts';
import {
  applyVoiceTextReplacements,
  DEFAULT_VOICE_RUNTIME_CONFIG,
  sanitizeMultilineGuide,
  sanitizeVoiceRuntimeConfig,
  type VoiceRuntimeConfig,
} from '../../src/voice/voiceRuntimeConfig.ts';
import { firebaseConfig } from '../firebaseConfig.ts';
import {
  requireAdmin,
  verifySignedInUserBearer,
  type SignedInUser,
} from '../middleware/auth.ts';

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/aac',
  'audio/x-m4a',
]);

const MAX_TRANSCRIPT_CHARS = 500;
const MAX_AUDIO_BASE64_CHARS = 3_800_000;
const WINDOW_MS = 60_000;
const ANON_LIMIT_PER_MIN = 15;
const AUTH_LIMIT_PER_MIN = 35;
const RUNTIME_CONFIG_CACHE_TTL_MS = 15_000;

export interface VoiceClientLike {
  models: {
    generateContent: (params: Record<string, unknown>) => Promise<{ text?: string }>;
  };
}

export interface VoiceRouterDeps {
  env?: NodeJS.ProcessEnv;
  createAiClient?: (apiKey: string) => VoiceClientLike;
  verifyUser?: (authHeader: string | undefined) => Promise<SignedInUser | null>;
  getRuntimeConfig?: () => Promise<VoiceRuntimeConfig>;
}

function decodeFirestoreRestValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const obj = val as Record<string, unknown>;
  if ('stringValue' in obj) return String(obj.stringValue ?? '');
  if ('booleanValue' in obj) return Boolean(obj.booleanValue);
  if ('integerValue' in obj) return Number(obj.integerValue);
  if ('doubleValue' in obj) return Number(obj.doubleValue);
  if ('nullValue' in obj) return null;
  if ('timestampValue' in obj) return String(obj.timestampValue ?? '');
  if ('arrayValue' in obj && obj.arrayValue && typeof obj.arrayValue === 'object') {
    const arr = (obj.arrayValue as { values?: unknown[] }).values;
    return Array.isArray(arr) ? arr.map((item) => decodeFirestoreRestValue(item)) : [];
  }
  if ('mapValue' in obj && obj.mapValue && typeof obj.mapValue === 'object') {
    const fields = (obj.mapValue as { fields?: Record<string, unknown> }).fields;
    if (!fields || typeof fields !== 'object') return {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

async function fetchVoiceRuntimeConfigFromFirestore(): Promise<VoiceRuntimeConfig> {
  if (!firebaseConfig?.projectId) {
    return DEFAULT_VOICE_RUNTIME_CONFIG;
  }
  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/config_voz/global`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) {
      return DEFAULT_VOICE_RUNTIME_CONFIG;
    }
    const docJson = (await res.json()) as { fields?: Record<string, unknown> };
    if (!docJson.fields) {
      return DEFAULT_VOICE_RUNTIME_CONFIG;
    }
    const plain: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(docJson.fields)) {
      plain[k] = decodeFirestoreRestValue(v);
    }
    return sanitizeVoiceRuntimeConfig(plain);
  } catch {
    return DEFAULT_VOICE_RUNTIME_CONFIG;
  }
}

class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  consume(key: string, maxRequests: number, now = Date.now()): {
    allowed: boolean;
    retryAfterSec: number;
  } {
    const cutoff = now - WINDOW_MS;
    const prev = this.hits.get(key) || [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length >= maxRequests) {
      const oldest = active[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000));
      this.hits.set(key, active);
      return { allowed: false, retryAfterSec };
    }
    active.push(now);
    this.hits.set(key, active);
    if (this.hits.size > 500) {
      for (const [entryKey, list] of this.hits.entries()) {
        if (list.every((ts) => ts <= cutoff)) {
          this.hits.delete(entryKey);
        }
      }
    }
    return { allowed: true, retryAfterSec: 0 };
  }
}

function defaultCreateAiClient(apiKey: string): VoiceClientLike {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  }) as unknown as VoiceClientLike;
}

function normalizeAudioMimeType(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const base = raw.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_AUDIO_MIME_TYPES.has(base)) return null;
  return base === 'audio/x-m4a' ? 'audio/mp4' : base;
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  const raw =
    typeof xff === 'string'
      ? xff.split(',')[0].trim()
      : req.ip || req.socket?.remoteAddress || 'unknown';
  return raw.slice(0, 64) || 'unknown';
}

function buildShowcaseSchema() {
  return {
    type: Type.OBJECT,
    properties: {
      feedback: {
        type: Type.STRING,
        description: 'Resumo curto em português do que foi executado para o visitante.',
      },
      actions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            type: {
              type: Type.STRING,
              description:
                'Um de: navigate_section, find_on_page, switch_profession, open_modal, set_color_mode, open_welcome_gate',
            },
            sectionId: {
              type: Type.STRING,
              description:
                'Quando navigate_section: inicio, sobre, servicos, agendamento, como-funciona, depoimentos, duvidas, contato, quero-meu-site, own-referral-card, own-commercial-params, own-developer-card',
            },
            query: {
              type: Type.STRING,
              description:
                'Quando find_on_page: palavras-chave curtas em português para localizar na página.',
            },
            profession: {
              type: Type.STRING,
              description:
                'Quando switch_profession: advogado, engenheiro, fisioterapeuta, personal, nutricionista, psicologo, arquiteto, contador',
            },
            modal: {
              type: Type.STRING,
              description:
                'Quando open_modal: project_request, settings, referral, pix, contact',
            },
            mode: {
              type: Type.STRING,
              description: 'Quando set_color_mode: dark ou light',
            },
          },
          required: ['type'],
        },
      },
    },
    required: ['feedback', 'actions'],
  };
}

function buildBriefingSchema() {
  return {
    type: Type.OBJECT,
    properties: {
      feedback: {
        type: Type.STRING,
        description: 'Resposta curta em português confirmando a navegação ou os campos preenchidos.',
      },
      actions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            type: {
              type: Type.STRING,
              description:
                'Um de: go_to_step, next_step, prev_step, apply_suggestions, save_draft, new_request, sign_in, close_modal, fill_fields',
            },
            step: {
              type: Type.INTEGER,
              description: 'Quando go_to_step: número inteiro de 1 a 6.',
            },
            fields: {
              type: Type.OBJECT,
              description: 'Campos para preencher no rascunho do briefing quando fill_fields.',
              properties: {
                professionKey: { type: Type.STRING },
                customProfessionLabel: { type: Type.STRING },
                serviceModality: { type: Type.STRING },
                cityState: { type: Type.STRING },
                displayName: { type: Type.STRING },
                councilCode: { type: Type.STRING },
                shortBrand: { type: Type.STRING },
                specialtyHeadline: { type: Type.STRING },
                heroTitle: { type: Type.STRING },
                heroSubtitle: { type: Type.STRING },
                aboutBio: { type: Type.STRING },
                whatsappNumber: { type: Type.STRING },
                phoneNumber: { type: Type.STRING },
                contactEmail: { type: Type.STRING },
                fullAddress: { type: Type.STRING },
                serviceHours: { type: Type.STRING },
                domainPreference: { type: Type.STRING },
                desiredDomain: { type: Type.STRING },
                initialColorMode: { type: Type.STRING },
                heroFxMode: { type: Type.STRING },
                fontStyle: { type: Type.STRING },
                packageInterest: { type: Type.STRING },
                additionalNotes: { type: Type.STRING },
              },
            },
          },
          required: ['type'],
        },
      },
    },
    required: ['feedback', 'actions'],
  };
}

function buildSystemInstruction(
  context: VoiceContext,
  currentStep?: number,
  activeField?: VoiceBriefingFieldKey | null,
  runtimeConfig?: VoiceRuntimeConfig,
): string {
  const guideText =
    runtimeConfig?.enabled && runtimeConfig.aiGuideMarkdown
      ? sanitizeMultilineGuide(runtimeConfig.aiGuideMarkdown, 4500)
      : '';
  const adminGuideBlock = guideText
    ? `\n\n[Orientações editáveis de treinamento cadastradas pelo administrador — siga quando compatível com as ações permitidas]:\n${guideText}`
    : '';

  if (context === 'briefing') {
    const activeFieldHint = activeField
      ? `Campo atualmente focado/selecionado pelo usuário: ${activeField} ("${BRIEFING_FIELD_LABELS[activeField]}"). Se o usuário disser "neste campo", "esse campo", "o campo atual", "aqui", "substitua por..." ou pedir ajuste sem citar outro campo, aplique em ${activeField}.`
      : '';
    return [
      'Você é um roteador de comandos de voz em português do Brasil para o formulário de Briefing de Site Profissional.',
      `Etapa atual do usuário: ${currentStep && currentStep >= 1 && currentStep <= 6 ? currentStep : 1} de 6.`,
      'Etapas e chaves de fill_fields: 1=Área (professionKey, customProfessionLabel, serviceModality, cityState), 2=Identidade (displayName, councilCode, shortBrand, specialtyHeadline, heroTitle="Título principal da capa", heroSubtitle="Subtítulo de apoio da capa", aboutBio="Sobre você / trajetória profissional"), 3=Contato (whatsappNumber, phoneNumber, contactEmail, fullAddress, serviceHours, domainPreference, desiredDomain), 4=Conteúdo (navegação para etapa 4), 5=Visual (initialColorMode, heroFxMode, fontStyle), 6=Escopo (packageInterest, additionalNotes="Observações adicionais").',
      activeFieldHint,
      'Quando o usuário pedir para substituir, trocar, atualizar ou preencher um campo com novo texto, retorne fill_fields com a chave correspondente e o novo conteúdo limpo.',
      'Retorne JSON com feedback curto em pt-BR e actions válidas. Se o comando não corresponder a nenhuma ação segura, retorne actions vazio [] e explique brevemente em feedback.',
    ]
      .filter(Boolean)
      .join(' ') + adminGuideBlock;
  }

  return [
    'Você é um roteador de comandos de voz em português do Brasil para um site demonstrativo de criação de sites para profissionais autônomos.',
    'Seções disponíveis (navigate_section): inicio, sobre (apresentação do profissional modelo), servicos, agendamento (simulador de agendamento em 3 passos), como-funciona, depoimentos, duvidas, contato (contato do modelo), quero-meu-site (pacotes e oferta comercial), own-referral-card (bloco na página que explica o Programa de Indicação), own-commercial-params (prazos de entrega e manutenção), own-developer-card (cartão do desenvolvedor/criador da página: NexusLabs, Marau/RS).',
    'Para buscar qualquer trecho na página que não tenha ID próprio, use find_on_page com palavras-chave curtas em query.',
    'Profissões disponíveis: advogado, engenheiro, fisioterapeuta, personal, nutricionista, psicologo, arquiteto, contador.',
    'Modais disponíveis (open_modal): project_request (montar briefing/solicitar site), settings (preferências/conta), referral (abrir modal de indicações/links), pix (receba por pix), contact (atendimento direto/mensagem com o desenvolvedor).',
    'Retorne JSON com feedback curto em pt-BR e actions válidas. Nunca invente ações fora da lista.',
  ].join(' ') + adminGuideBlock;
}

export function createVoiceRouter(deps: VoiceRouterDeps = {}): Router {
  const router = Router();
  const env = deps.env ?? process.env;
  const createAiClient = deps.createAiClient ?? defaultCreateAiClient;
  const verifyUser = deps.verifyUser ?? verifySignedInUserBearer;
  const limiter = new SlidingWindowRateLimiter();

  let cachedConfig: VoiceRuntimeConfig | null = null;
  let cacheExpiresAt = 0;

  const resolveRuntimeConfig = async (forceRefresh = false): Promise<VoiceRuntimeConfig> => {
    if (deps.getRuntimeConfig) {
      return deps.getRuntimeConfig();
    }
    const now = Date.now();
    if (!forceRefresh && cachedConfig && now < cacheExpiresAt) {
      return cachedConfig;
    }
    const fresh = await fetchVoiceRuntimeConfigFromFirestore();
    cachedConfig = fresh;
    cacheExpiresAt = now + RUNTIME_CONFIG_CACHE_TTL_MS;
    return fresh;
  };

  router.post(
    '/api/voice/cache-refresh',
    requireAdmin('Apenas administradores podem atualizar o cache de voz.'),
    async (_req: Request, res: Response) => {
      cachedConfig = null;
      cacheExpiresAt = 0;
      const fresh = await resolveRuntimeConfig(true);
      res.json({ ok: true, version: fresh.version });
    },
  );

  router.post('/api/voice/command', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');

    const body = req.body && typeof req.body === 'object'
      ? (req.body as Record<string, unknown>)
      : {};

    const contextRaw = body.context;
    if (contextRaw !== 'showcase' && contextRaw !== 'briefing') {
      res.status(400).json({ ok: false, error: 'Contexto de comando de voz inválido.' });
      return;
    }
    const context: VoiceContext = contextRaw;
    const currentStep =
      typeof body.currentStep === 'number' &&
      Number.isInteger(body.currentStep) &&
      body.currentStep >= 1 &&
      body.currentStep <= 6
        ? body.currentStep
        : undefined;
    const activeField: VoiceBriefingFieldKey | null =
      context === 'briefing' &&
      typeof body.activeField === 'string' &&
      (VALID_BRIEFING_FIELD_KEYS as readonly string[]).includes(body.activeField)
        ? (body.activeField as VoiceBriefingFieldKey)
        : null;

    const rawTranscript =
      typeof body.transcript === 'string'
        ? sanitizeText(body.transcript, MAX_TRANSCRIPT_CHARS)
        : '';
    const rawAudioBase64 =
      typeof body.audioBase64 === 'string'
        ? body.audioBase64.replace(/^data:[^;]+;base64,/, '').trim()
        : '';
    const audioMimeType = rawAudioBase64 ? normalizeAudioMimeType(body.audioMimeType) : null;

    if (!rawTranscript && !rawAudioBase64) {
      res.status(400).json({
        ok: false,
        error: 'Envie um comando em texto ou áudio gravado para processar.',
      });
      return;
    }

    if (rawAudioBase64) {
      if (rawAudioBase64.length > MAX_AUDIO_BASE64_CHARS) {
        res.status(413).json({
          ok: false,
          error: 'O áudio excede o limite permitido. Tente comandos curtos de até 10 segundos.',
        });
        return;
      }
      if (!audioMimeType) {
        res.status(400).json({
          ok: false,
          error: 'Formato de áudio não suportado.',
        });
        return;
      }
    }

    const signedUser = await verifyUser(req.headers.authorization);
    const clientKey = signedUser ? `uid:${signedUser.uid}` : `ip:${getClientIp(req)}`;
    const maxPerMin = signedUser ? AUTH_LIMIT_PER_MIN : ANON_LIMIT_PER_MIN;
    const rate = limiter.consume(clientKey, maxPerMin);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: `Muitos comandos de voz em sequência. Aguarde ${rate.retryAfterSec}s e tente novamente.`,
      });
      return;
    }

    const runtimeConfig = await resolveRuntimeConfig();

    // Try fast deterministic parsing immediately if transcript was supplied
    if (rawTranscript) {
      const local = parseVoiceCommandLocally(rawTranscript, context, {
        activeField,
        runtimeConfig,
      });
      if (local.matched) {
        res.json({
          ok: true,
          source: local.source || 'local',
          authenticated: Boolean(signedUser),
          transcript: rawTranscript,
          actions: local.actions,
          feedback: local.feedback,
        });
        return;
      }
    }

    const apiKey = (env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'AI_UNAVAILABLE',
        error: rawAudioBase64 && !rawTranscript
          ? 'Transcrição de áudio por IA indisponível no momento sem chave Gemini configurada no servidor.'
          : 'Não reconheci esse comando diretamente e o agente Gemini ainda não está configurado no servidor.',
      });
      return;
    }

    try {
      const ai = createAiClient(apiKey);
      let resolvedTranscript = rawTranscript;

      if (!resolvedTranscript && rawAudioBase64 && audioMimeType) {
        const transcribeRes = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: audioMimeType,
                  data: rawAudioBase64,
                },
              },
              {
                text: 'Transcreva exatamente o comando falado em português do Brasil, sem comentários extras.',
              },
            ],
          },
        });
        resolvedTranscript = sanitizeText(transcribeRes.text || '', MAX_TRANSCRIPT_CHARS);

        if (!resolvedTranscript) {
          res.json({
            ok: true,
            source: 'gemini',
            authenticated: Boolean(signedUser),
            transcript: '',
            actions: [] as VoiceAction[],
            feedback: 'Não foi possível captar fala audível. Tente falar mais perto do microfone.',
          });
          return;
        }

        // Check deterministic parser after audio transcription
        const localAfterTranscribe = parseVoiceCommandLocally(
          resolvedTranscript,
          context,
          { activeField, runtimeConfig },
        );
        if (localAfterTranscribe.matched) {
          res.json({
            ok: true,
            source: localAfterTranscribe.source || 'local',
            authenticated: Boolean(signedUser),
            transcript: resolvedTranscript,
            actions: localAfterTranscribe.actions,
            feedback: localAfterTranscribe.feedback,
          });
          return;
        }
      }

      const normalizedForAi =
        runtimeConfig.enabled && runtimeConfig.textReplacements.length > 0
          ? applyVoiceTextReplacements(
              resolvedTranscript,
              context,
              runtimeConfig.textReplacements,
            ).text || resolvedTranscript
          : resolvedTranscript;

      const intentRes = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Comando do usuário: "${normalizedForAi}"`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: buildSystemInstruction(
            context,
            currentStep,
            activeField,
            runtimeConfig,
          ),
          responseMimeType: 'application/json',
          responseSchema:
            context === 'briefing' ? buildBriefingSchema() : buildShowcaseSchema(),
        },
      });

      const rawJson = (intentRes.text || '{}').trim();
      let parsed: { feedback?: unknown; actions?: unknown } = {};
      try {
        parsed = JSON.parse(rawJson) as { feedback?: unknown; actions?: unknown };
      } catch {
        parsed = {};
      }

      const actions = sanitizeVoiceActions(parsed.actions, context);
      const feedback =
        typeof parsed.feedback === 'string' && parsed.feedback.trim()
          ? sanitizeText(parsed.feedback, 220)
          : actions.length > 0
            ? 'Comando aplicado.'
            : 'Não identifiquei uma ação correspondente. Tente dizer o nome do menu ou campo.';

      res.json({
        ok: true,
        source: 'gemini',
        authenticated: Boolean(signedUser),
        transcript: resolvedTranscript,
        actions,
        feedback,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Erro ao interpretar comando de voz.';
      const status =
        /PERMISSION_DENIED|API_KEY_INVALID|403/i.test(msg)
          ? 502
          : /RESOURCE_EXHAUSTED|429/i.test(msg)
            ? 429
            : 500;
      res.status(status).json({
        ok: false,
        code: status === 429 ? 'RATE_LIMITED' : 'AI_ERROR',
        error:
          status === 429
            ? 'Limite temporário de interpretações por IA atingido. Use comandos diretos como "Etapa 2" ou "Serviços".'
            : 'Não foi possível interpretar este comando por IA agora. Tente um comando direto.',
      });
    }
  });

  return router;
}
