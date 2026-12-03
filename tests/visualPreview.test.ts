import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { HERO_FX_INLINE_SCRIPT, parseHexToRgb } from '../src/projects/heroFxScript';
import { buildClientPreviewHtml, prepareSrcDocHtml } from '../src/projects/previewGenerator';
import {
  buildBriefingPreset,
  PROJECT_PROFESSIONS,
  suggestStagingSlugFromName,
  type HeroFxChoice,
} from '../src/projects/projectBriefing';
import { hydrateStagingHtmlWithBriefing } from '../src/projects/stagingHydrator';
import {
  provisionStagingDirectory,
  resolveSafeStagingDirectory,
} from '../src/projects/stagingProvisioner';

interface CanvasRecord {
  fillStyles: string[];
  strokeStyles: string[];
  arcs: number;
  lines: number;
  radialGradients: number;
  linearGradients: number;
  clears: number;
}

function installCanvasAndObserverMocks(dom: JSDOM, heroSize = { width: 1200, height: 640 }): {
  canvasLog: CanvasRecord;
  rafCallbacks: FrameRequestCallback[];
  triggerResize: () => void;
} {
  const win = dom.window as unknown as Omit<
    Window,
    'ResizeObserver' | 'IntersectionObserver'
  > & {
    ResizeObserver?: unknown;
    IntersectionObserver?: unknown;
  };
  const doc = win.document;

  const canvasLog: CanvasRecord = {
    fillStyles: [],
    strokeStyles: [],
    arcs: 0,
    lines: 0,
    radialGradients: 0,
    linearGradients: 0,
    clears: 0,
  };

  let currentFill = '';
  let currentStroke = '';

  const mockCtx = {
    setTransform: () => {},
    clearRect: () => {
      canvasLog.clears += 1;
    },
    beginPath: () => {},
    arc: () => {
      canvasLog.arcs += 1;
    },
    moveTo: () => {},
    lineTo: () => {
      canvasLog.lines += 1;
    },
    fill: () => {
      if (currentFill) canvasLog.fillStyles.push(currentFill);
    },
    stroke: () => {
      if (currentStroke) canvasLog.strokeStyles.push(currentStroke);
    },
    fillRect: () => {
      if (currentFill) canvasLog.fillStyles.push(currentFill);
    },
    createRadialGradient: () => {
      canvasLog.radialGradients += 1;
      const stops: string[] = [];
      return {
        addColorStop: (_offset: number, color: string) => {
          stops.push(color);
        },
        toString: () => stops[0] || 'radial-gradient',
      };
    },
    createLinearGradient: () => {
      canvasLog.linearGradients += 1;
      const stops: string[] = [];
      return {
        addColorStop: (_offset: number, color: string) => {
          stops.push(color);
        },
        toString: () => stops[0] || 'linear-gradient',
      };
    },
    get fillStyle() {
      return currentFill;
    },
    set fillStyle(val: string) {
      currentFill = String(val);
    },
    get strokeStyle() {
      return currentStroke;
    },
    set strokeStyle(val: string) {
      currentStroke = String(val);
    },
    lineWidth: 1,
  };

  const proto = dom.window.HTMLCanvasElement?.prototype;
  if (proto) {
    Object.defineProperty(proto, 'getContext', {
      configurable: true,
      value: () => mockCtx,
    });
  }

  const heroEl = doc.querySelector('.hero');
  if (heroEl) {
    Object.defineProperty(heroEl, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        width: heroSize.width,
        height: heroSize.height,
        top: 0,
        left: 0,
        bottom: heroSize.height,
        right: heroSize.width,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });
  }

  const roCallbacks: Array<() => void> = [];
  win.ResizeObserver = class MockResizeObserver {
    constructor(cb: () => void) {
      roCallbacks.push(cb);
    }
    observe() {}
    disconnect() {}
    unobserve() {}
  };

  win.IntersectionObserver = class MockIntersectionObserver {
    observe() {}
    disconnect() {}
    unobserve() {}
  };

  Object.defineProperty(win, 'matchMedia', {
    configurable: true,
    value: () => ({
      matches: false,
      media: '',
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });

  const rafCallbacks: FrameRequestCallback[] = [];
  let nextRafId = 1;
  win.requestAnimationFrame = (cb: FrameRequestCallback) => {
    rafCallbacks.push(cb);
    return nextRafId++;
  };
  win.cancelAnimationFrame = () => {};

  return {
    canvasLog,
    rafCallbacks,
    triggerResize: () => {
      roCallbacks.forEach((cb) => cb());
    },
  };
}

describe('Motor Visual (Canvas FX, Emblema e srcDoc)', () => {
  it('converte cores hexadecimais válidas em RGB e aplica fallback seguro para inválidas', () => {
    expect(parseHexToRgb('#A0039B')).toEqual([160, 3, 155]);
    expect(parseHexToRgb(' #0369a1 ')).toEqual([3, 105, 161]);
    expect(parseHexToRgb('invalid', [10, 20, 30])).toEqual([10, 20, 30]);
    expect(parseHexToRgb('#123')).toEqual([56, 189, 248]);
  });

  it('mantém todos os arquivos de emblema das profissões disponíveis em public/assets/prof/', () => {
    const profsWithImages = PROJECT_PROFESSIONS.filter((k) => k !== 'outro');
    expect(profsWithImages.length).toBeGreaterThanOrEqual(8);
    for (const key of profsWithImages) {
      const assetPath = path.resolve(process.cwd(), 'public', 'assets', 'prof', `${key}.jpg`);
      expect(fs.existsSync(assetPath)).toBe(true);
      expect(fs.statSync(assetPath).size).toBeGreaterThan(1000);
    }
  });

  it('gera prévia HTML com Canvas FX, Emblema estilizado e fallback SVG para profissão personalizada', () => {
    const modes: HeroFxChoice[] = ['hibrido', 'constelacao', 'grade3d', 'aurora', 'estatico'];
    for (const mode of modes) {
      const briefing = buildBriefingPreset('engenheiro', {
        initialColorMode: 'dark',
        accentColorHex: '#A0039B',
        fontStyle: 'tecnica_sans',
        heroFxMode: mode,
        showHeroEmblem: true,
        emblemOpacity: 50,
      });
      const html = buildClientPreviewHtml(briefing);
      expect(html).toContain('data-color-mode="dark"');
      expect(html).toContain(`data-fx="${mode}"`);
      expect(html).toContain('id="hero-fx"');
      expect(html).toContain('data-accent-hex="#A0039B"');
      expect(html).toContain('data-accent-rgb="160,3,155"');
      expect(html).toContain('mix-blend-mode: screen');
      expect(html).toContain('z-index: 1;');
      expect(html).toContain('opacity: 0.50;');
      expect(html).toContain('src="/assets/prof/engenheiro.jpg"');
      expect(html).toContain('__amHeroFxInit');
    }

    const custom = buildBriefingPreset('outro', {
      customProfessionLabel: 'Perito Criminal',
      showHeroEmblem: true,
      emblemOpacity: 65,
      accentColorHex: '#10B981',
    });
    const customHtml = buildClientPreviewHtml(custom);
    expect(customHtml).toContain('class="hero-emblem"');
    expect(customHtml).toContain('<svg viewBox="0 0 240 240"');
    expect(customHtml).toContain('opacity: 0.65;');

    const hiddenEmblem = buildBriefingPreset('advogado', {
      showHeroEmblem: false,
      fontStyle: 'editorial_serif',
    });
    const hiddenHtml = buildClientPreviewHtml(hiddenEmblem);
    expect(hiddenHtml).not.toContain('class="hero-emblem"');
    expect(hiddenHtml).toContain('Fraunces');
  });

  it('executa Canvas FX na Prévia Simulada em todos os modos sem precisar dar F5 e troca ao vivo via __amUpdateHeroFx', () => {
    const briefing = buildBriefingPreset('engenheiro', {
      initialColorMode: 'dark',
      accentColorHex: '#A0039B',
      heroFxMode: 'hibrido',
      showHeroEmblem: true,
      emblemOpacity: 50,
    });
    const html = prepareSrcDocHtml(buildClientPreviewHtml(briefing), 'https://preview.local');
    const dom = new JSDOM(html, { runScripts: 'outside-only' });
    const { canvasLog, rafCallbacks, triggerResize } = installCanvasAndObserverMocks(dom);

    const scripts = Array.from(dom.window.document.querySelectorAll('script'));
    for (const sc of scripts) {
      if (sc.textContent) dom.window.eval(sc.textContent);
    }

    const win = dom.window as unknown as Window & {
      __amUpdateHeroFx?: (mode: string, hex?: string) => void;
    };
    const canvas = dom.window.document.getElementById('hero-fx') as HTMLCanvasElement;
    const hero = dom.window.document.querySelector('.hero') as HTMLElement;
    const embImg = dom.window.document.querySelector('.hero-emblem img') as HTMLImageElement;

    expect(embImg.getAttribute('src')).toBe('https://preview.local/assets/prof/engenheiro.jpg');
    expect(canvas.width).toBeGreaterThan(0);
    expect(canvas.height).toBeGreaterThan(0);
    expect(canvasLog.arcs).toBeGreaterThan(0);
    // Cor #A0039B clareada 35% no tema escuro => (193, 91, 190)
    expect(canvasLog.fillStyles.some((s) => s.includes('193,91,190'))).toBe(true);
    expect(rafCallbacks.length).toBeGreaterThan(0);

    // Troca ao vivo para Grade 3D com outra cor (#10B981 -> claro no escuro: 100, 210, 173)
    canvasLog.lines = 0;
    canvasLog.linearGradients = 0;
    win.__amUpdateHeroFx?.('grade3d', '#10B981');
    expect(hero.getAttribute('data-fx')).toBe('grade3d');
    expect(canvas.getAttribute('data-fx')).toBe('grade3d');
    expect(canvasLog.linearGradients).toBeGreaterThan(0);
    expect(canvasLog.lines).toBeGreaterThan(10);
    expect(canvasLog.strokeStyles.some((s) => s.includes('100,210,173'))).toBe(true);

    // Troca ao vivo para Aurora
    canvasLog.radialGradients = 0;
    win.__amUpdateHeroFx?.('aurora', '#A0039B');
    expect(canvasLog.radialGradients).toBeGreaterThanOrEqual(3);

    // Troca ao vivo para Constelação
    canvasLog.arcs = 0;
    win.__amUpdateHeroFx?.('constelacao', '#A0039B');
    expect(canvasLog.arcs).toBeGreaterThan(0);

    // Troca para Estático oculta canvas sem quebrar
    win.__amUpdateHeroFx?.('estatico', '#A0039B');
    expect(canvas.style.display).toBe('none');

    // Simula perda e retorno de foco da aba (visibilitychange) voltando de estático -> híbrido
    win.__amUpdateHeroFx?.('hibrido', '#A0039B');
    expect(canvas.style.display).toBe('');
    const countBeforeVisibility = rafCallbacks.length;
    Object.defineProperty(dom.window.document, 'hidden', { configurable: true, value: false });
    dom.window.document.dispatchEvent(new dom.window.Event('visibilitychange'));
    triggerResize();
    expect(rafCallbacks.length).toBeGreaterThanOrEqual(countBeforeVisibility);

    dom.window.close();
  });

  it('reescreve /assets/ com segurança em prepareSrcDocHtml e intercepta âncoras internas sem escapar do srcDoc', () => {
    const raw =
      '<!doctype html><html><head><title>Teste</title></head><body><a id="nav-sobre" href="#sobre">Sobre</a><img id="emb" src="/assets/prof/advogado.jpg" /><section id="sobre">Alvo</section></body></html>';

    const withOrigin = prepareSrcDocHtml(raw, 'https://app.seusiteprofissional.dev:3000/');
    expect(withOrigin).toContain('src="https://app.seusiteprofissional.dev:3000/assets/prof/advogado.jpg"');
    expect(withOrigin).toContain('window.__amBaseOrigin="https://app.seusiteprofissional.dev:3000"');
    expect(prepareSrcDocHtml(withOrigin, 'https://app.seusiteprofissional.dev:3000')).toBe(withOrigin);

    // Origens inválidas (XSS) são ignoradas silenciosamente
    const unsafeAttempt = prepareSrcDocHtml(raw, 'javascript:alert(1)');
    expect(unsafeAttempt).not.toContain('javascript:alert(1)');

    // Execução real do clique em âncora #sobre dentro do srcDoc
    const dom = new JSDOM(withOrigin, { runScripts: 'dangerously', url: 'about:srcdoc' });
    let scrolledTop = -1;
    dom.window.scrollTo = ((opts?: ScrollToOptions | number) => {
      if (typeof opts === 'object' && opts) scrolledTop = opts.top ?? 0;
    }) as typeof dom.window.scrollTo;
    const link = dom.window.document.getElementById('nav-sobre')!;
    const clickEvt = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(clickEvt);
    expect(clickEvt.defaultPrevented).toBe(true);
    expect(scrolledTop).toBeGreaterThanOrEqual(0);
    dom.window.close();
  });

  it('hidrata Homologação Real preservando Emblema visível com origin, Canvas FX ativo com cor #A0039B e tema selecionado', () => {
    const pilotHtml = fs.readFileSync(
      path.resolve(process.cwd(), 'clientes', 'eng-marcelo-tavares', 'index.html'),
      'utf8',
    );

    const hydrated = hydrateStagingHtmlWithBriefing(pilotHtml, {
      professionKey: 'engenheiro',
      displayName: 'Eng. Marcelo <script>xss()</script>',
      initialColorMode: 'dark',
      accentColorHex: '#A0039B',
      fontStyle: 'tecnica_sans',
      heroFxMode: 'aurora',
      showHeroEmblem: true,
      emblemOpacity: 50,
      photoUrl: 'javascript:alert(1)',
    });

    const srcDocReady = prepareSrcDocHtml(hydrated, 'https://homolog.app.test');
    const dom = new JSDOM(srcDocReady, { runScripts: 'outside-only' });
    const { canvasLog } = installCanvasAndObserverMocks(dom);

    const scripts = Array.from(dom.window.document.querySelectorAll('script'));
    for (const sc of scripts) {
      if (sc.textContent && !sc.getAttribute('type')) {
        dom.window.eval(sc.textContent);
      }
    }

    const doc = dom.window.document;
    const emblemWrap = doc.querySelector('.hero-emblem') as HTMLElement;
    const emblemImg = doc.querySelector('.hero-emblem img') as HTMLImageElement;
    const heroEl = doc.querySelector('.hero') as HTMLElement;
    const fxCanvas = doc.getElementById('hero-fx') as HTMLCanvasElement;
    const accentStyle = doc.getElementById('am-staging-accent-style');

    expect(emblemWrap.style.display).toBe('flex');
    expect(emblemWrap.style.zIndex).toBe('1');
    expect(emblemWrap.style.getPropertyValue('--emblem-op')).toBe('0.50');
    expect(emblemImg.getAttribute('src')).toBe('https://homolog.app.test/assets/prof/engenheiro.jpg');

    expect(accentStyle?.textContent).toContain('--ac: #A0039B;');
    expect(heroEl.getAttribute('data-fx')).toBe('aurora');
    expect(fxCanvas.getAttribute('data-fx')).toBe('aurora');
    expect(fxCanvas.getAttribute('data-accent-hex')).toBe('#A0039B');
    expect(canvasLog.radialGradients).toBeGreaterThanOrEqual(3);
    expect(canvasLog.fillStyles.some((s) => s.includes('193,91,190'))).toBe(true);

    // XSS não vaza nem executa em photoUrl ou nome
    expect(doc.querySelector('#sobre .photo-slot img')).toBeNull();
    expect(doc.querySelector('.site-brand-name')?.textContent).not.toBe('');

    dom.window.close();
  });

  it('oculta Emblema e Canvas FX na Homologação quando showHeroEmblem=false e heroFxMode=estatico, e cria SVG para outro', () => {
    const pilotHtml = fs.readFileSync(
      path.resolve(process.cwd(), 'clientes', 'eng-marcelo-tavares', 'index.html'),
      'utf8',
    );

    const hydratedStatic = hydrateStagingHtmlWithBriefing(pilotHtml, {
      professionKey: 'outro',
      customProfessionLabel: 'Consultor Ambiental',
      showHeroEmblem: false,
      heroFxMode: 'estatico',
      initialColorMode: 'light',
      allowThemeToggle: false,
    });
    const domStatic = new JSDOM(hydratedStatic, { runScripts: 'outside-only' });
    installCanvasAndObserverMocks(domStatic);
    for (const sc of Array.from(domStatic.window.document.querySelectorAll('script'))) {
      if (sc.textContent && !sc.getAttribute('type')) domStatic.window.eval(sc.textContent);
    }
    expect((domStatic.window.document.querySelector('.hero-emblem') as HTMLElement).style.display).toBe('none');
    expect((domStatic.window.document.getElementById('hero-fx') as HTMLElement).style.display).toBe('none');
    expect((domStatic.window.document.getElementById('theme-toggle') as HTMLElement).style.display).toBe('none');
    domStatic.window.close();

    const hydratedOutro = hydrateStagingHtmlWithBriefing(pilotHtml, {
      professionKey: 'outro',
      customProfessionLabel: 'Consultor Ambiental',
      showHeroEmblem: true,
      emblemOpacity: 75,
      accentColorHex: '#D97706',
      heroFxMode: 'constelacao',
    });
    const domOutro = new JSDOM(hydratedOutro, { runScripts: 'outside-only' });
    installCanvasAndObserverMocks(domOutro);
    for (const sc of Array.from(domOutro.window.document.querySelectorAll('script'))) {
      if (sc.textContent && !sc.getAttribute('type')) domOutro.window.eval(sc.textContent);
    }
    const embOutro = domOutro.window.document.querySelector('.hero-emblem') as HTMLElement;
    expect(embOutro.style.display).toBe('flex');
    expect(embOutro.style.getPropertyValue('--emblem-op')).toBe('0.75');
    expect(embOutro.querySelector('svg')).not.toBeNull();
    expect(embOutro.querySelector('img')).toBeNull();
    domOutro.window.close();
  });

  it('injeta HERO_FX_INLINE_SCRIPT quando template externo não traz script de Canvas próprio', () => {
    expect(HERO_FX_INLINE_SCRIPT).toContain('__amUpdateHeroFx');
    const bareHtml =
      '<!doctype html><html data-color-mode="dark"><head></head><body><section class="hero"><div class="hero-emblem" aria-hidden="true"></div><canvas id="hero-fx"></canvas><div class="hero-inner"><h1 class="hero-title">Título</h1></div></section></body></html>';
    const hydrated = hydrateStagingHtmlWithBriefing(bareHtml, {
      professionKey: 'nutricionista',
      heroFxMode: 'grade3d',
      accentColorHex: '#A0039B',
      showHeroEmblem: true,
      emblemOpacity: 60,
    });
    const dom = new JSDOM(prepareSrcDocHtml(hydrated, 'https://homolog.local'), {
      runScripts: 'outside-only',
    });
    const { canvasLog } = installCanvasAndObserverMocks(dom);
    for (const sc of Array.from(dom.window.document.querySelectorAll('script'))) {
      if (sc.textContent && !sc.getAttribute('type')) dom.window.eval(sc.textContent);
    }
    const img = dom.window.document.querySelector('.hero-emblem img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('https://homolog.local/assets/prof/nutricionista.jpg');
    expect(canvasLog.linearGradients).toBeGreaterThan(0);
    expect(canvasLog.lines).toBeGreaterThan(10);
    dom.window.close();
  });

  it('sugere slug ASCII limpo a partir do nome e protege resolução de pastas contra travessia', () => {
    expect(suggestStagingSlugFromName('Eng. Kapita Jaguara')).toBe('eng-kapita-jaguara');
    expect(suggestStagingSlugFromName('Dr. João Araújo')).toBe('dr-joao-araujo');
    expect(suggestStagingSlugFromName('', 'SIM-3674')).toBe('sim-3674');
    expect(suggestStagingSlugFromName('', '')).toBe('projeto-homologacao');

    const root = path.resolve(process.cwd(), 'clientes');
    expect(resolveSafeStagingDirectory(root, 'eng-kapita-jaguara')).toBe(
      path.join(root, 'eng-kapita-jaguara'),
    );
    expect(resolveSafeStagingDirectory(root, 'a')).toBeNull();
    expect(resolveSafeStagingDirectory(root, '')).toBeNull();
  });

  it('cria pasta de homologação completa em clientes/<slug>/ e preserva piloto eng-marcelo-tavares intacto', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'am-staging-test-'));
    try {
      const pilotSrcDir = path.resolve(process.cwd(), 'clientes', 'eng-marcelo-tavares');
      const tmpPilotDir = path.join(tmpRoot, 'eng-marcelo-tavares');
      fs.mkdirSync(tmpPilotDir, { recursive: true });
      fs.copyFileSync(
        path.join(pilotSrcDir, 'index.html'),
        path.join(tmpPilotDir, 'index.html'),
      );
      fs.copyFileSync(
        path.join(pilotSrcDir, 'briefing.json'),
        path.join(tmpPilotDir, 'briefing.json'),
      );
      fs.copyFileSync(
        path.join(pilotSrcDir, 'package.json'),
        path.join(tmpPilotDir, 'package.json'),
      );

      const firstCreate = await provisionStagingDirectory({
        clientesRoot: tmpRoot,
        stagingSlug: 'eng-kapita-jaguara',
        briefing: buildBriefingPreset('engenheiro', {
          displayName: 'Eng. Kapita Jaguara',
          accentColorHex: '#A0039B',
          heroFxMode: 'grade3d',
          emblemOpacity: 50,
          showHeroEmblem: true,
        }),
      });

      expect(firstCreate.created).toBe(true);
      expect(firstCreate.slug).toBe('eng-kapita-jaguara');
      expect(firstCreate.updatedFiles).toContain('index.html');
      expect(firstCreate.updatedFiles).toContain('briefing.json');
      expect(firstCreate.updatedFiles).toContain('package.json');

      const createdIndex = fs.readFileSync(firstCreate.indexPath, 'utf-8');
      expect(createdIndex).toContain('Eng. Kapita Jaguara');
      expect(createdIndex).toContain('<meta name="robots" content="noindex, nofollow"');
      expect(createdIndex).not.toContain('welcome-gate');

      const secondUpdate = await provisionStagingDirectory({
        clientesRoot: tmpRoot,
        stagingSlug: 'eng-kapita-jaguara',
        briefing: buildBriefingPreset('engenheiro', {
          displayName: 'Eng. Kapita Jaguara II',
          accentColorHex: '#10B981',
          heroFxMode: 'aurora',
        }),
      });
      expect(secondUpdate.created).toBe(false);
      expect(secondUpdate.updatedFiles).toEqual(['index.html', 'briefing.json']);

      // Piloto eng-marcelo-tavares não pode ser sobrescrito em disco
      const pilotSync = await provisionStagingDirectory({
        clientesRoot: tmpRoot,
        stagingSlug: 'eng-marcelo-tavares',
        briefing: buildBriefingPreset('engenheiro', {
          displayName: 'Outro Nome Qualquer',
        }),
      });
      expect(pilotSync.updatedFiles).toEqual([]);
      const pilotHtmlOnDisk = fs.readFileSync(path.join(tmpPilotDir, 'index.html'), 'utf-8');
      expect(pilotHtmlOnDisk).toContain('Eng. Marcelo Tavares');
      expect(pilotHtmlOnDisk).not.toContain('Outro Nome Qualquer');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('mantém hydrateStagingHtmlWithBriefing idempotente ao re-hidratar HTML já provisionado', () => {
    const pilotHtml = fs.readFileSync(
      path.resolve(process.cwd(), 'clientes', 'eng-marcelo-tavares', 'index.html'),
      'utf8',
    );
    const first = hydrateStagingHtmlWithBriefing(pilotHtml, {
      displayName: 'Eng. Primeira Versão',
      heroFxMode: 'constelacao',
      accentColorHex: '#0369A1',
    });
    const second = hydrateStagingHtmlWithBriefing(first, {
      displayName: 'Eng. Segunda Versão',
      heroFxMode: 'grade3d',
      accentColorHex: '#A0039B',
    });

    expect(second.match(/id="am-staging-briefing"/g)?.length).toBe(1);

    const dom = new JSDOM(second, { runScripts: 'outside-only' });
    installCanvasAndObserverMocks(dom);
    for (const sc of Array.from(dom.window.document.querySelectorAll('script'))) {
      if (sc.textContent && !sc.getAttribute('type')) dom.window.eval(sc.textContent);
    }
    expect(dom.window.document.querySelector('.site-brand-name')?.textContent).toBe(
      'Eng. Segunda Versão',
    );
    expect(dom.window.document.getElementById('hero-fx')?.getAttribute('data-fx')).toBe('grade3d');
    dom.window.close();
  });
});
