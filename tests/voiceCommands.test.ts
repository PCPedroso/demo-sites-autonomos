import type { Server } from 'node:http';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVoiceRouter } from '../server/routes/voice.ts';
import {
  parseVoiceCommandLocally,
  sanitizeVoiceActions,
} from '../src/voice/voiceCommands.ts';
import {
  DEFAULT_VOICE_RUNTIME_CONFIG,
  type VoiceRuntimeConfig,
} from '../src/voice/voiceRuntimeConfig.ts';

let activeServers: Server[] = [];

async function startVoiceTestServer(options: {
  geminiKey?: string;
  generateContentImpl?: (params: Record<string, unknown>) => Promise<{ text?: string }>;
  signedUid?: string;
  runtimeConfig?: VoiceRuntimeConfig;
}) {
  const app = express();
  app.use('/api/voice', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '16kb' }));
  app.use(
    createVoiceRouter({
      env: {
        NODE_ENV: 'test',
        GEMINI_API_KEY: options.geminiKey ?? '',
      },
      verifyUser: async (authHeader) => {
        if (options.signedUid && authHeader === 'Bearer valid-token') {
          return {
            uid: options.signedUid,
            email: 'cliente@exemplo.com',
            name: 'Cliente Teste',
            idToken: 'valid-token',
          };
        }
        return null;
      },
      getRuntimeConfig: options.runtimeConfig
        ? async () => options.runtimeConfig!
        : undefined,
      createAiClient: () => ({
        models: {
          generateContent:
            options.generateContentImpl ??
            (async () => ({ text: JSON.stringify({ feedback: 'OK', actions: [] }) })),
        },
      }),
    }),
  );

  const server = await new Promise<Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  activeServers.push(server);
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Porta inválida no servidor de teste.');
  }
  return `http://127.0.0.1:${addr.port}`;
}

afterEach(async () => {
  for (const srv of activeServers) {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
  activeServers = [];
  vi.restoreAllMocks();
});

describe('Comandos de voz — Parser determinístico PT-BR', () => {
  it('interpreta navegação de menus, profissões, tema e modais na vitrine pública', () => {
    expect(parseVoiceCommandLocally('Ir para Serviços', 'showcase').actions).toEqual([
      { type: 'navigate_section', sectionId: 'servicos' },
    ]);
    expect(parseVoiceCommandLocally('Dúvidas frequentes', 'showcase').actions).toEqual([
      { type: 'navigate_section', sectionId: 'duvidas' },
    ]);
    expect(parseVoiceCommandLocally('Mudar para engenheiro', 'showcase').actions).toEqual([
      { type: 'switch_profession', profession: 'engenheiro' },
    ]);
    expect(parseVoiceCommandLocally('Quero abrir briefing', 'showcase').actions).toEqual([
      { type: 'open_modal', modal: 'project_request' },
    ]);
    expect(parseVoiceCommandLocally('Receber por Pix', 'showcase').actions).toEqual([
      { type: 'open_modal', modal: 'pix' },
    ]);
    expect(parseVoiceCommandLocally('Ativar modo claro', 'showcase').actions).toEqual([
      { type: 'set_color_mode', mode: 'light' },
    ]);
    expect(parseVoiceCommandLocally('Voltar para tela inicial', 'showcase').actions).toEqual([
      { type: 'open_welcome_gate' },
    ]);
    expect(parseVoiceCommandLocally('encontre desenvolvedor da página', 'showcase').actions).toEqual([
      { type: 'navigate_section', sectionId: 'own-developer-card' },
    ]);
    expect(
      parseVoiceCommandLocally('encontre a parte onde fala sobre indicação', 'showcase').actions,
    ).toEqual([{ type: 'navigate_section', sectionId: 'own-referral-card' }]);
    expect(parseVoiceCommandLocally('abrir indicações', 'showcase').actions).toEqual([
      { type: 'open_modal', modal: 'referral' },
    ]);
    expect(
      parseVoiceCommandLocally('encontre onde fala sobre certificado HTTPS', 'showcase').actions,
    ).toEqual([{ type: 'find_on_page', query: 'certificado https' }]);
    expect(parseVoiceCommandLocally('Ir para agendamento', 'showcase').actions).toEqual([
      { type: 'navigate_section', sectionId: 'agendamento' },
    ]);
    expect(parseVoiceCommandLocally('Simular agenda', 'showcase').actions).toEqual([
      { type: 'navigate_section', sectionId: 'agendamento' },
    ]);
  });

  it('interpreta menus, ações e preenchimento de campos no briefing', () => {
    expect(parseVoiceCommandLocally('Etapa 4', 'briefing').actions).toEqual([
      { type: 'go_to_step', step: 4 },
    ]);
    expect(parseVoiceCommandLocally('Ir para Visual', 'briefing').actions).toEqual([
      { type: 'go_to_step', step: 5 },
    ]);
    expect(parseVoiceCommandLocally('Próxima etapa', 'briefing').actions).toEqual([
      { type: 'next_step' },
    ]);
    expect(parseVoiceCommandLocally('Preencher sugestões da área', 'briefing').actions).toEqual([
      { type: 'apply_suggestions' },
    ]);
    expect(parseVoiceCommandLocally('Salvar rascunho', 'briefing').actions).toEqual([
      { type: 'save_draft' },
    ]);

    const nameRes = parseVoiceCommandLocally('Meu nome é Dra. Helena Costa', 'briefing');
    expect(nameRes.matched).toBe(true);
    expect(nameRes.actions).toEqual([
      { type: 'fill_fields', fields: { displayName: 'Dra. Helena Costa' } },
    ]);

    const waRes = parseVoiceCommandLocally('Meu whatsapp é (41) 99888-7766', 'briefing');
    expect(waRes.matched).toBe(true);
    expect(waRes.actions).toEqual([
      { type: 'fill_fields', fields: { whatsappNumber: '(41) 99888-7766' } },
    ]);

    const profRes = parseVoiceCommandLocally('Minha área é psicóloga', 'briefing');
    expect(profRes.matched).toBe(true);
    expect(profRes.actions).toEqual([
      { type: 'fill_fields', fields: { professionKey: 'psicologo' } },
    ]);

    const explicitHeroSub = parseVoiceCommandLocally(
      'substitua o conteúdo do campo "Subtítulo de apoio da capa" para: "algum outro texto qualquer"',
      'briefing',
    );
    expect(explicitHeroSub.matched).toBe(true);
    expect(explicitHeroSub.actions).toEqual([
      { type: 'fill_fields', fields: { heroSubtitle: 'algum outro texto qualquer' } },
    ]);

    const explicitHeroTitle = parseVoiceCommandLocally(
      'troque o valor do campo Título principal da capa por: Eng. Kapita — Segurança técnica',
      'briefing',
    );
    expect(explicitHeroTitle.matched).toBe(true);
    expect(explicitHeroTitle.actions).toEqual([
      { type: 'fill_fields', fields: { heroTitle: 'Eng. Kapita — Segurança técnica' } },
    ]);

    const explicitShortBrand = parseVoiceCommandLocally(
      'mude o campo "Nome curto para barra superior" para "Eng. Kapita"',
      'briefing',
    );
    expect(explicitShortBrand.matched).toBe(true);
    expect(explicitShortBrand.actions).toEqual([
      { type: 'fill_fields', fields: { shortBrand: 'Eng. Kapita' } },
    ]);

    const explicitAbout = parseVoiceCommandLocally(
      'altere Sobre você para Sou advogado especializado em contratos e serviços empresariais.',
      'briefing',
    );
    expect(explicitAbout.matched).toBe(true);
    expect(explicitAbout.actions).toEqual([
      {
        type: 'fill_fields',
        fields: { aboutBio: 'Sou advogado especializado em contratos e serviços empresariais.' },
      },
    ]);

    const activeFieldEdit = parseVoiceCommandLocally(
      'substitua o conteúdo deste campo para: Projetos e serviços com atendimento ágil.',
      'briefing',
      { activeField: 'heroSubtitle' },
    );
    expect(activeFieldEdit.matched).toBe(true);
    expect(activeFieldEdit.actions).toEqual([
      {
        type: 'fill_fields',
        fields: { heroSubtitle: 'Projetos e serviços com atendimento ágil.' },
      },
    ]);

    const navWhileFocused = parseVoiceCommandLocally('Etapa 3', 'briefing', {
      activeField: 'heroSubtitle',
    });
    expect(navWhileFocused.actions).toEqual([{ type: 'go_to_step', step: 3 }]);
  });

  it('sanitiza ações vindas da IA por contexto e descarta valores inválidos', () => {
    const showcaseFiltered = sanitizeVoiceActions(
      [
        { type: 'navigate_section', sectionId: 'servicos' },
        { type: 'navigate_section', sectionId: 'own-developer-card' },
        { type: 'find_on_page', query: 'certificado HTTPS' },
        { type: 'go_to_step', step: 3 },
        { type: 'switch_profession', profession: 'astronauta' },
      ],
      'showcase',
    );
    expect(showcaseFiltered).toEqual([
      { type: 'navigate_section', sectionId: 'servicos' },
      { type: 'navigate_section', sectionId: 'own-developer-card' },
      { type: 'find_on_page', query: 'certificado HTTPS' },
    ]);

    const briefingFiltered = sanitizeVoiceActions(
      [
        { type: 'go_to_step', step: 9 },
        { type: 'go_to_step', step: 2 },
        {
          type: 'fill_fields',
          fields: {
            cityState: 'Marau/RS',
            packageInterest: 'inexistente',
            initialColorMode: 'light',
          },
        },
      ],
      'briefing',
    );
    expect(briefingFiltered).toEqual([
      { type: 'go_to_step', step: 2 },
      {
        type: 'fill_fields',
        fields: {
          cityState: 'Marau/RS',
          initialColorMode: 'light',
        },
      },
    ]);
  });
});

describe('Endpoint /api/voice/command', () => {
  it('atende visitante não logado com comando direto local mesmo sem GEMINI_API_KEY', async () => {
    const baseUrl = await startVoiceTestServer({ geminiKey: '' });
    const res = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context: 'showcase', transcript: 'Abrir dúvidas' }),
    });
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(data.source).toBe('local');
    expect(data.authenticated).toBe(false);
    expect(data.actions).toEqual([{ type: 'navigate_section', sectionId: 'duvidas' }]);
  });

  it('retorna 503 AI_UNAVAILABLE honesto quando comando ambíguo precisa de IA sem GEMINI_API_KEY', async () => {
    const baseUrl = await startVoiceTestServer({ geminiKey: '' });
    const res = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: 'briefing',
        transcript: 'Quero deixar meu texto principal com tom mais acolhedor e elegante',
      }),
    });
    const data = await res.json();
    expect(res.status).toBe(503);
    expect(data.ok).toBe(false);
    expect(data.code).toBe('AI_UNAVAILABLE');
  });

  it('transcreve áudio e interpreta intenção com Gemini quando configurado (inclusive sem login)', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const baseUrl = await startVoiceTestServer({
      geminiKey: 'fake-key-server-only',
      generateContentImpl: async (params) => {
        calls.push(params);
        if (params.model === 'gemini-3.5-transcribe') {
          return { text: 'Prefiro letras clássicas serifadas e fundo com brilho suave' };
        }
        return {
          text: JSON.stringify({
            feedback: 'Ajustando estilo editorial e efeito Aurora.',
            actions: [
              {
                type: 'fill_fields',
                fields: {
                  fontStyle: 'editorial_serif',
                  heroFxMode: 'aurora',
                },
              },
            ],
          }),
        };
      },
    });

    const res = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: 'briefing',
        currentStep: 5,
        audioBase64: Buffer.from('fake-audio-bytes').toString('base64'),
        audioMimeType: 'audio/webm;codecs=opus',
      }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(data.source).toBe('gemini');
    expect(data.transcript).toBe('Prefiro letras clássicas serifadas e fundo com brilho suave');
    expect(data.actions).toEqual([
      {
        type: 'fill_fields',
        fields: {
          fontStyle: 'editorial_serif',
          heroFxMode: 'aurora',
        },
      },
    ]);
    expect(calls).toHaveLength(2);
    expect(calls[0].model).toBe('gemini-3.5-transcribe');
    expect(calls[1].model).toBe('gemini-4-hydrogen');
  });

  it('aplica rate limit por IP para visitantes anônimos', async () => {
    const baseUrl = await startVoiceTestServer({ geminiKey: '' });
    let lastStatus = 200;
    for (let i = 0; i < 16; i += 1) {
      const res = await fetch(`${baseUrl}/api/voice/command`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ context: 'showcase', transcript: 'Ir para Serviços' }),
      });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });

  it('aplica correções de fala e regras personalizadas em tempo de execução e injeta guia Markdown no Gemini', async () => {
    const customConfig: VoiceRuntimeConfig = {
      ...DEFAULT_VOICE_RUNTIME_CONFIG,
      enabled: true,
      version: 3,
      textReplacements: [
        {
          id: 'rep_1',
          enabled: true,
          context: 'briefing',
          from: 'sub titulo',
          to: 'subtítulo',
        },
      ],
      customRules: [
        {
          id: 'rule_1',
          enabled: true,
          context: 'showcase',
          matchMode: 'contains',
          trigger: 'quem programou|autor da pagina',
          actionType: 'navigate_section',
          targetValue: 'own-developer-card',
          fixedValue: '',
          feedback: 'Mostrando quem desenvolveu esta página.',
        },
        {
          id: 'rule_2',
          enabled: true,
          context: 'briefing',
          matchMode: 'starts_with',
          trigger: 'escrever na observacao',
          actionType: 'fill_field',
          targetValue: 'additionalNotes',
          fixedValue: '',
          feedback: 'Observação preenchida via regra.',
        },
      ],
      aiGuideMarkdown: '# Regra Extra\n- Sempre priorizar linguagem simples e cordial.',
    };

    // 1. Speech replacement normalizes "sub titulo" while preserving value case
    const replacedField = parseVoiceCommandLocally(
      'Troque o sub titulo da capa para: Eng. Kapita Estrutural',
      'briefing',
      { runtimeConfig: customConfig },
    );
    expect(replacedField.matched).toBe(true);
    expect(replacedField.actions).toEqual([
      { type: 'fill_fields', fields: { heroSubtitle: 'Eng. Kapita Estrutural' } },
    ]);

    // 2. Custom rule in showcase
    const showcaseRule = parseVoiceCommandLocally('me mostra quem programou isso', 'showcase', {
      runtimeConfig: customConfig,
    });
    expect(showcaseRule.matched).toBe(true);
    expect(showcaseRule.source).toBe('custom_rule');
    expect(showcaseRule.actions).toEqual([
      { type: 'navigate_section', sectionId: 'own-developer-card' },
    ]);

    // 3. Custom rule extracting spoken value in briefing
    const briefingRule = parseVoiceCommandLocally(
      'escrever na observacao Quero botão flutuante para WhatsApp',
      'briefing',
      { runtimeConfig: customConfig },
    );
    expect(briefingRule.matched).toBe(true);
    expect(briefingRule.actions).toEqual([
      {
        type: 'fill_fields',
        fields: { additionalNotes: 'Quero botão flutuante para WhatsApp' },
      },
    ]);

    // 4. Server route injects runtime guide Markdown into Gemini systemInstruction
    const calls: Array<Record<string, unknown>> = [];
    const baseUrl = await startVoiceTestServer({
      geminiKey: 'fake-key',
      runtimeConfig: customConfig,
      generateContentImpl: async (params) => {
        calls.push(params);
        return {
          text: JSON.stringify({
            feedback: 'Ajustando para Quero um site.',
            actions: [{ type: 'navigate_section', sectionId: 'quero-meu-site' }],
          }),
        };
      },
    });

    const res = await fetch(`${baseUrl}/api/voice/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: 'showcase',
        transcript: 'Quero contratar um projeto novo com vocês',
      }),
    });
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(calls).toHaveLength(1);
    const configObj = calls[0].config as { systemInstruction?: string };
    expect(configObj.systemInstruction).toContain('Sempre priorizar linguagem simples e cordial.');
  });
});
