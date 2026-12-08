import type { Server } from 'node:http';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVoiceRouter } from '../server/routes/voice.ts';
import {
  parseVoiceCommandLocally,
  sanitizeVoiceActions,
} from '../src/voice/voiceCommands.ts';

let activeServers: Server[] = [];

async function startVoiceTestServer(options: {
  geminiKey?: string;
  generateContentImpl?: (params: Record<string, unknown>) => Promise<{ text?: string }>;
  signedUid?: string;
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
  });

  it('sanitiza ações vindas da IA por contexto e descarta valores inválidos', () => {
    const showcaseFiltered = sanitizeVoiceActions(
      [
        { type: 'navigate_section', sectionId: 'servicos' },
        { type: 'go_to_step', step: 3 },
        { type: 'switch_profession', profession: 'astronauta' },
      ],
      'showcase',
    );
    expect(showcaseFiltered).toEqual([{ type: 'navigate_section', sectionId: 'servicos' }]);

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
});
