// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { User } from 'firebase/auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONTACT_PUBLIC_CONFIG } from '../src/analytics/metrics';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockFns = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(),
  subscribeContactPublicConfig: vi.fn(),
  subscribeMyReceivedReferral: vi.fn(),
  subscribeStagingShareLink: vi.fn(),
  subscribeUserProjectRequests: vi.fn(),
  loadProjectBriefingDetails: vi.fn(),
  saveClientProjectDraft: vi.fn(),
  submitClientProjectRequest: vi.fn(),
  submitClientProjectReview: vi.fn(),
  deleteProjectBriefing: vi.fn(),
  createOrToggleProjectShareLink: vi.fn(),
  fetchAuthenticatedStagingHtml: vi.fn(),
  redeemManualReferralCodeForUser: vi.fn(),
  saveVoiceRuntimeConfig: vi.fn(),
  subscribeVoiceRuntimeConfig: vi.fn(),
}));

vi.mock('../src/firebase/client', () => ({
  ...mockFns,
  formatGoogleSignInError: () => 'Erro Google mock',
}));

import { ProjectRequestModal } from '../src/components/ProjectRequestModal';
import { VoiceTrainingTab } from '../src/components/admin/VoiceTrainingTab';
import { VoiceCommandButton } from '../src/components/voice/VoiceCommandButton';
import {
  clearVoiceTrainingLog,
  DEFAULT_VOICE_RUNTIME_CONFIG,
  readVoiceTrainingLog,
  type VoiceRuntimeConfig,
} from '../src/voice/voiceRuntimeConfig';

class MockSpeechRecognition {
  static lastInstance: MockSpeechRecognition | null = null;
  lang = '';
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  started = false;

  constructor() {
    MockSpeechRecognition.lastInstance = this;
  }

  start() {
    this.started = true;
  }

  stop() {
    this.onend?.();
  }

  abort() {
    this.started = false;
  }

  emitFinal(transcript: string) {
    this.onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal: true,
          length: 1,
          0: { transcript },
        },
      },
    });
  }
}

const MOCK_USER = {
  uid: 'uid_voice_1',
  displayName: 'Dra. Helena Costa',
  email: 'helena@exemplo.com.br',
  getIdToken: vi.fn(async () => 'token-123'),
} as unknown as User;

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function mount(element: React.ReactElement) {
  if (!container) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  }
  act(() => {
    root!.render(element);
  });
  return container;
}

function clickEl(el: Element | null) {
  expect(el).not.toBeNull();
  act(() => {
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  MockSpeechRecognition.lastInstance = null;
  (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
    MockSpeechRecognition;

  mockFns.subscribeUserProjectRequests.mockImplementation(
    (_uid: string, onData: (items: unknown[]) => void) => {
      onData([]);
      return () => {};
    },
  );
  mockFns.subscribeMyReceivedReferral.mockImplementation(() => () => {});
  mockFns.subscribeStagingShareLink.mockImplementation(() => () => {});
  mockFns.subscribeContactPublicConfig.mockImplementation(
    (onData: (cfg: typeof DEFAULT_CONTACT_PUBLIC_CONFIG) => void) => {
      onData(DEFAULT_CONTACT_PUBLIC_CONFIG);
      return () => {};
    },
  );
  mockFns.saveClientProjectDraft.mockResolvedValue('draft_voice_1');
  mockFns.saveVoiceRuntimeConfig.mockImplementation(async (input: Record<string, unknown>) => ({
    ...input,
    updatedBy: 'admin@exemplo.com',
    updatedAtMs: Date.now(),
  }));
  clearVoiceTrainingLog();
});

afterEach(() => {
  if (root) {
    act(() => {
      root!.unmount();
    });
  }
  root = null;
  container?.remove();
  container = null;
  delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
});

describe('UI de Comandos de Voz — Vitrine (não logado) e Briefing Guiado', () => {
  it('executa comando de navegação na vitrine sem login e sem chamar servidor quando reconhecido localmente', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const onExecute = vi.fn();

    const el = mount(
      <VoiceCommandButton
        context="showcase"
        variant="floating"
        triggerId="voice-showcase-trigger"
        onExecuteActions={onExecute}
      />,
    );

    const trigger = el.querySelector('#voice-showcase-trigger') as HTMLButtonElement | null;
    expect(trigger).not.toBeNull();
    const floatingWrapper = trigger?.parentElement;
    expect(floatingWrapper?.className).toContain('sm:bottom-[4.5rem]');
    expect(floatingWrapper?.className).toContain('z-[46]');
    expect(trigger?.textContent?.trim()).toBe('');
    expect(trigger?.querySelector('svg')).not.toBeNull();
    expect(trigger?.getAttribute('aria-label')).toBe('Ativar navegação por comando de voz');
    expect(trigger?.getAttribute('title')).toBe('Navegar pelos menus por voz');

    clickEl(trigger);
    expect(trigger?.textContent?.trim()).toBe('');
    expect(trigger?.getAttribute('aria-label')).toBe('Ouvindo comando de voz...');
    expect(trigger?.getAttribute('title')).toBe('Ouvindo comando de voz...');
    expect(MockSpeechRecognition.lastInstance?.started).toBe(true);
    expect(MockSpeechRecognition.lastInstance?.lang).toBe('pt-BR');

    await act(async () => {
      MockSpeechRecognition.lastInstance?.emitFinal('Ir para Serviços');
    });

    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(onExecute.mock.calls[0][0]).toEqual([
      { type: 'navigate_section', sectionId: 'servicos' },
    ]);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('envia ao endpoint /api/voice/command sem exigir login quando o comando precisa de interpretação livre', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          source: 'gemini',
          transcript: 'Onde posso contratar o desenvolvimento com vocês?',
          actions: [{ type: 'navigate_section', sectionId: 'quero-meu-site' }],
          feedback: 'Indo para Quero um site.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const onExecute = vi.fn();

    const el = mount(
      <VoiceCommandButton
        context="showcase"
        variant="floating"
        triggerId="voice-showcase-trigger"
        onExecuteActions={onExecute}
      />,
    );

    clickEl(el.querySelector('#voice-showcase-trigger'));

    await act(async () => {
      MockSpeechRecognition.lastInstance?.emitFinal(
        'Onde posso contratar o desenvolvimento com vocês?',
      );
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledWith(
      [{ type: 'navigate_section', sectionId: 'quero-meu-site' }],
      'Onde posso contratar o desenvolvimento com vocês?',
      'Indo para Quero um site.',
    );
    vi.unstubAllGlobals();
  });

  it('navega entre etapas e preenche campos do Briefing via comandos de voz dentro do ProjectRequestModal', async () => {
    const el = mount(
      <ProjectRequestModal
        isOpen
        user={MOCK_USER}
        authChecking={false}
        onClose={vi.fn()}
      />,
    );

    const voiceBtn = el.querySelector('#briefing-voice-btn') as HTMLButtonElement | null;
    expect(voiceBtn).not.toBeNull();
    expect(voiceBtn?.textContent?.trim()).toBe('');
    expect(voiceBtn?.querySelector('svg')).not.toBeNull();
    expect(voiceBtn?.getAttribute('aria-label')).toBe('Ativar comando de voz');
    expect(voiceBtn?.getAttribute('title')).toBe('Comando de voz');

    // Speak "Etapa 3" -> opens Contato step (#cli-wa)
    clickEl(voiceBtn);
    await act(async () => {
      MockSpeechRecognition.lastInstance?.emitFinal('Etapa 3');
    });
    const waInput = el.querySelector('#cli-wa') as HTMLInputElement | null;
    expect(waInput).not.toBeNull();

    // Dictate WhatsApp number -> fills #cli-wa automatically
    clickEl(voiceBtn);
    await act(async () => {
      MockSpeechRecognition.lastInstance?.emitFinal('Meu whatsapp é (41) 98888-7777');
    });
    expect((el.querySelector('#cli-wa') as HTMLInputElement).value).toBe('(41) 98888-7777');

    // Speak "Salvar rascunho" -> triggers saveClientProjectDraft
    clickEl(voiceBtn);
    await act(async () => {
      MockSpeechRecognition.lastInstance?.emitFinal('Salvar rascunho');
    });
    expect(mockFns.saveClientProjectDraft).toHaveBeenCalledTimes(1);
    const savedDraft = mockFns.saveClientProjectDraft.mock.calls[0][1];
    expect(savedDraft.whatsappNumber).toBe('(41) 98888-7777');
  });

  it('mantém referência do campo em foco ao clicar no microfone e substitui campos como Subtítulo de apoio da capa por voz', async () => {
    const el = mount(
      <ProjectRequestModal
        isOpen
        user={MOCK_USER}
        authChecking={false}
        onClose={vi.fn()}
      />,
    );

    const voiceBtn = el.querySelector('#briefing-voice-btn') as HTMLButtonElement | null;
    expect(voiceBtn).not.toBeNull();

    // Go to Step 2 (Identidade)
    clickEl(voiceBtn);
    await act(async () => {
      MockSpeechRecognition.lastInstance?.emitFinal('Etapa 2');
    });

    const heroSubInput = el.querySelector('#cli-hero-sub') as HTMLTextAreaElement | null;
    expect(heroSubInput).not.toBeNull();

    // Focus #cli-hero-sub
    await act(async () => {
      heroSubInput!.focus();
    });
    expect(document.activeElement).toBe(heroSubInput);

    // Mousedown on #briefing-voice-btn should be defaultPrevented so focus is preserved
    let mousedownEvent: MouseEvent | null = null;
    act(() => {
      mousedownEvent = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      voiceBtn!.dispatchEvent(mousedownEvent);
    });
    expect(mousedownEvent!.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(heroSubInput);

    // Speak explicit field replacement command
    clickEl(voiceBtn);
    await act(async () => {
      MockSpeechRecognition.lastInstance?.emitFinal(
        'substitua o conteúdo do campo "Subtítulo de apoio da capa" para: "algum outro texto qualquer"',
      );
    });
    expect((el.querySelector('#cli-hero-sub') as HTMLTextAreaElement).value).toBe(
      'algum outro texto qualquer',
    );

    // Speak implicit replacement targeting the currently focused field (#cli-hero-sub)
    clickEl(voiceBtn);
    await act(async () => {
      MockSpeechRecognition.lastInstance?.emitFinal(
        'Troque o conteúdo deste campo para: Projetos estruturais seguindo normas da ABNT.',
      );
    });
    expect((el.querySelector('#cli-hero-sub') as HTMLTextAreaElement).value).toBe(
      'Projetos estruturais seguindo normas da ABNT.',
    );
  });

  it('aplica regras personalizadas em tempo de execução, registra histórico e permite editar/salvar no VoiceTrainingTab', async () => {
    const customConfig: VoiceRuntimeConfig = {
      ...DEFAULT_VOICE_RUNTIME_CONFIG,
      enabled: true,
      version: 2,
      textReplacements: [],
      customRules: [
        {
          id: 'rule_custom_dev',
          enabled: true,
          context: 'showcase',
          matchMode: 'contains',
          trigger: 'ir pro criador',
          actionType: 'navigate_section',
          targetValue: 'own-developer-card',
          fixedValue: '',
          feedback: 'Indo para o cartão do criador.',
        },
      ],
      aiGuideMarkdown: '# Guia Inicial\n- Teste',
    };

    const onExecute = vi.fn();
    const el = mount(
      <VoiceCommandButton
        context="showcase"
        variant="floating"
        triggerId="voice-showcase-trigger"
        runtimeConfig={customConfig}
        onExecuteActions={onExecute}
      />,
    );

    clickEl(el.querySelector('#voice-showcase-trigger'));
    await act(async () => {
      MockSpeechRecognition.lastInstance?.emitFinal('ir pro criador');
    });

    expect(onExecute).toHaveBeenCalledWith(
      [{ type: 'navigate_section', sectionId: 'own-developer-card' }],
      'ir pro criador',
      'Indo para o cartão do criador.',
    );
    const logs = readVoiceTrainingLog();
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].transcript).toBe('ir pro criador');
    expect(logs[0].source).toBe('custom_rule');

    // Now mount Admin VoiceTrainingTab, simulate, add a replacement, and save
    const onConfigSaved = vi.fn();
    const tabEl = mount(
      <VoiceTrainingTab
        runtimeConfig={customConfig}
        onConfigSaved={onConfigSaved}
      />,
    );

    expect(tabEl.textContent).toContain('ir pro criador');

    const repFrom = tabEl.querySelector('#voice-rep-from') as HTMLInputElement;
    const repTo = tabEl.querySelector('#voice-rep-to') as HTMLInputElement;
    const setReactInput = (input: HTMLInputElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    await act(async () => {
      setReactInput(repFrom, 'saite');
      setReactInput(repTo, 'site');
    });
    await act(async () => {
      const form = repFrom.closest('form')!;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(tabEl.textContent).toContain('saite');
    expect(tabEl.textContent).toContain('site');

    clickEl(tabEl.querySelector('#voice-training-save-btn'));
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockFns.saveVoiceRuntimeConfig).toHaveBeenCalledTimes(1);
    const savedArg = mockFns.saveVoiceRuntimeConfig.mock.calls[0][0];
    expect(savedArg.version).toBe(3);
    expect(savedArg.textReplacements).toHaveLength(1);
    expect(savedArg.textReplacements[0].from).toBe('saite');
    expect(onConfigSaved).toHaveBeenCalledTimes(1);
  });
});
