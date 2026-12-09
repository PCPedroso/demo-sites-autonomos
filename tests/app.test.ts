import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const HTML_PATH = path.join(ROOT_DIR, 'index.html');
const rawHtml = fs.readFileSync(HTML_PATH, 'utf-8');

const PROFESSIONS = [
  'advogado',
  'engenheiro',
  'fisioterapeuta',
  'personal',
  'nutricionista',
  'psicologo',
  'arquiteto',
  'contador',
] as const;

interface BootOptions {
  url?: string;
  savedProf?: string | null;
  savedColorMode?: string | null;
}

function bootDom(options: BootOptions = {}) {
  const errors: Error[] = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err: Error) => {
    errors.push(err);
  });

  const url = options.url ?? 'https://seusiteprofissional.ai.studio/';

  const dom = new JSDOM(rawHtml, {
    url,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(win) {
      if (options.savedProf) {
        win.localStorage.setItem('demo_prof_chosen', options.savedProf);
      }
      if (options.savedColorMode) {
        win.localStorage.setItem('demo_color_mode', options.savedColorMode);
      }
      win.scrollTo = () => {};
      win.matchMedia = ((query: string) => ({
        matches: query.includes('dark'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as unknown as typeof win.matchMedia;

      if (!win.HTMLElement.prototype.scrollIntoView) {
        win.HTMLElement.prototype.scrollIntoView = () => {};
      }
      const canvasStats: Record<string, { arcs: number; strokes: number; setTransform: number }> = {};
      (win as unknown as { __canvasStats?: typeof canvasStats }).__canvasStats = canvasStats;
      win.HTMLCanvasElement.prototype.getContext = (function (this: HTMLCanvasElement) {
        const key = this.id || 'unknown';
        canvasStats[key] ??= { arcs: 0, strokes: 0, setTransform: 0 };
        const st = canvasStats[key];
        return {
          clearRect: () => {},
          setTransform: () => {
            st.setTransform += 1;
          },
          createRadialGradient: () => ({ addColorStop: () => {} }),
          createLinearGradient: () => ({ addColorStop: () => {} }),
          beginPath: () => {},
          moveTo: () => {},
          lineTo: () => {},
          arc: () => {
            st.arcs += 1;
          },
          fill: () => {},
          stroke: () => {
            st.strokes += 1;
          },
          fillRect: () => {},
        };
      }) as unknown as typeof win.HTMLCanvasElement.prototype.getContext;
    },
  });

  return {
    dom,
    win: dom.window,
    doc: dom.window.document,
    errors,
  };
}

describe('Sites para Profissionais Autônomos — Fluxo e Regressão', () => {
  it('exibe a tela inicial (welcome gate) na primeira visita sem profissão salva', () => {
    const { doc, errors } = bootDom();
    expect(errors).toEqual([]);
    expect(doc.documentElement.classList.contains('is-gated')).toBe(true);

    const cards = doc.querySelectorAll('#wg-grid .wg-card');
    expect(cards.length).toBe(8);

    cards.forEach((card) => {
      const img = card.querySelector('img.wg-thumb') as HTMLImageElement | null;
      const name = card.querySelector('.wg-name')?.textContent?.trim();
      const sub = card.querySelector('.wg-sub')?.textContent?.trim();
      expect(img).not.toBeNull();
      expect(img?.getAttribute('src')).toMatch(/^\/assets\/prof\/.+\.jpg$/);
      expect(name && name.length > 0).toBe(true);
      expect(sub && sub.length > 0).toBe(true);
    });

    expect(doc.getElementById('wg-title')?.textContent).toContain(
      'O que você vê aqui é só um modelo simples do que vamos construir para o seu site',
    );
    expect(doc.getElementById('wg-cta-title')?.textContent).toBe(
      'Vamos desenhar juntos como seria o seu site?',
    );
    expect(doc.getElementById('wg-direct-contact-btn')?.classList.contains('js-open-direct-contact')).toBe(true);
    expect(doc.getElementById('wg-project-request-btn')?.classList.contains('js-open-project-request')).toBe(true);
  });

  it('possui todos os arquivos de imagem das profissões e og-image no diretório public', () => {
    expect(fs.existsSync(path.join(ROOT_DIR, 'public/og-image.jpg'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT_DIR, 'public/og-referral.jpg'))).toBe(true);
    expect(fs.statSync(path.join(ROOT_DIR, 'public/og-referral.jpg')).size).toBeGreaterThan(10_000);
    for (const prof of PROFESSIONS) {
      const thumbPath = path.join(ROOT_DIR, `public/assets/prof/${prof}.jpg`);
      expect(fs.existsSync(thumbPath), `Faltando ${thumbPath}`).toBe(true);
    }
  });

  it('desbloqueia e carrega todo o conteúdo ao escolher uma profissão na tela inicial', () => {
    const { doc, win, errors } = bootDom();
    const engBtn = Array.from(doc.querySelectorAll('#wg-grid .wg-card')).find((el) =>
      el.textContent?.includes('Engenheiro(a)'),
    ) as HTMLButtonElement | undefined;

    expect(engBtn).toBeDefined();
    engBtn!.click();

    expect(errors).toEqual([]);
    expect(doc.documentElement.classList.contains('is-gated')).toBe(false);
    expect(doc.documentElement.getAttribute('data-theme')).toBe('engenheiro');
    expect(doc.getElementById('site-brand')?.textContent).toBe('Eng. Marcelo Tavares');
    expect(win.localStorage.getItem('demo_prof_chosen')).toBe('engenheiro');
    expect(win.location.hash).toBe('#engenheiro');
    expect(doc.querySelectorAll('#services-grid .card').length).toBeGreaterThan(0);
    expect(doc.querySelectorAll('#steps-grid .step-card').length).toBeGreaterThan(0);
    expect(doc.querySelectorAll('#faq-list .faq-item').length).toBeGreaterThan(0);
  });

  it('pula a tela inicial quando acessado diretamente com hash de profissão válida', () => {
    const { doc, errors } = bootDom({
      url: 'https://seusiteprofissional.ai.studio/#psicologo',
    });

    expect(errors).toEqual([]);
    expect(doc.documentElement.classList.contains('is-gated')).toBe(false);
    expect(doc.documentElement.getAttribute('data-theme')).toBe('psicologo');
    expect(doc.getElementById('site-brand')?.textContent).toContain('Dra.');
  });

  it('permite trocar de profissão pelo menu no nome do profissional sem erros e mantém o check sincronizado', () => {
    const { doc, win, errors } = bootDom({ savedProf: 'advogado' });

    const trigger = doc.getElementById('brand-prof-trigger') as HTMLButtonElement;
    const menu = doc.getElementById('brand-prof-menu') as HTMLElement;
    expect(trigger).not.toBeNull();
    expect(menu).not.toBeNull();

    trigger.click();
    expect(menu.classList.contains('is-open')).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    const menuItems = menu.querySelectorAll('.pmi[data-prof]');
    expect(menuItems.length).toBe(8);
    menuItems.forEach((item) => {
      expect(item.querySelector('img.pmi-thumb')).not.toBeNull();
    });

    const nutriItem = menu.querySelector('.pmi[data-prof="nutricionista"]') as HTMLButtonElement;
    expect(nutriItem).not.toBeNull();
    nutriItem.click();

    expect(errors).toEqual([]);
    expect(menu.classList.contains('is-open')).toBe(false);
    expect(doc.documentElement.getAttribute('data-theme')).toBe('nutricionista');
    expect(win.localStorage.getItem('demo_prof_chosen')).toBe('nutricionista');
    expect(nutriItem.getAttribute('aria-checked')).toBe('true');
    expect(nutriItem.querySelector('.prof-dot')?.textContent).toBe('✓');
  });

  it('retorna para a tela inicial ao clicar em "Tela inicial" no menu sem duplicar cartões', () => {
    const { doc, win, errors } = bootDom({ savedProf: 'arquiteto' });
    expect(doc.documentElement.classList.contains('is-gated')).toBe(false);

    const trigger = doc.getElementById('brand-prof-trigger') as HTMLButtonElement;
    const homeBtn = doc.querySelector('#brand-prof-menu .pmi-home') as HTMLButtonElement;
    expect(homeBtn).not.toBeNull();
    expect(homeBtn.textContent?.trim()).toBe('Tela inicial');

    trigger.click();
    homeBtn.click();

    expect(errors).toEqual([]);
    expect(doc.documentElement.classList.contains('is-gated')).toBe(true);
    expect(win.localStorage.getItem('demo_prof_chosen')).toBeNull();
    expect(doc.querySelectorAll('#wg-grid .wg-card').length).toBe(8);

    // Escolhe outra profissão na sequência
    const contadorBtn = Array.from(doc.querySelectorAll('#wg-grid .wg-card')).find((el) =>
      el.textContent?.includes('Contador(a)'),
    ) as HTMLButtonElement;
    contadorBtn.click();

    expect(errors).toEqual([]);
    expect(doc.documentElement.classList.contains('is-gated')).toBe(false);
    expect(doc.documentElement.getAttribute('data-theme')).toBe('contador');
    expect(doc.querySelectorAll('#wg-grid .wg-card').length).toBe(8);
  });

  it('inicia no modo escuro por padrão e alterna corretamente entre escuro e claro', () => {
    const { doc, win, errors } = bootDom({ savedProf: 'advogado' });

    expect(doc.documentElement.getAttribute('data-color-mode')).toBe('dark');
    const toggle = doc.getElementById('theme-toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    toggle.click();
    expect(doc.documentElement.getAttribute('data-color-mode')).toBe('light');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(win.localStorage.getItem('demo_color_mode')).toBe('light');

    toggle.click();
    expect(doc.documentElement.getAttribute('data-color-mode')).toBe('dark');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(win.localStorage.getItem('demo_color_mode')).toBe('dark');
    expect(errors).toEqual([]);
  });

  it('mantém o menu da direita apenas com opções de "Fundo da capa" e sem profissões', () => {
    const { doc, errors } = bootDom({ savedProf: 'advogado' });

    const desktopMenu = doc.getElementById('desktop-prof-menu') as HTMLElement;
    const mobileDrawer = doc.getElementById('mobile-drawer') as HTMLElement;

    expect(desktopMenu.querySelectorAll('.pmi').length).toBe(0);
    expect(desktopMenu.textContent).not.toContain('Ver site como:');
    expect(desktopMenu.querySelectorAll('.fx-btn').length).toBe(4);
    expect(mobileDrawer.querySelectorAll('.mfb').length).toBe(4);

    const auroraBtn = desktopMenu.querySelector('.fx-btn[data-fx="aurora"]') as HTMLButtonElement;
    auroraBtn.click();
    expect(doc.getElementById('inicio')?.getAttribute('data-fx')).toBe('aurora');
    expect(errors).toEqual([]);
  });

  it('abre e fecha o modal de agendamento e exibe retorno na simulação do formulário', () => {
    const { doc, errors } = bootDom({ savedProf: 'personal' });

    const waBtn = doc.querySelector('.js-demo-wa') as HTMLButtonElement;
    const modal = doc.getElementById('dmb') as HTMLElement;
    const closeBtn = doc.getElementById('demo-modal-close') as HTMLButtonElement;

    waBtn.click();
    expect(modal.classList.contains('is-open')).toBe(true);
    closeBtn.click();
    expect(modal.classList.contains('is-open')).toBe(false);

    const nameInput = doc.getElementById('f-nome') as HTMLInputElement;
    nameInput.value = 'Maria';
    const form = doc.getElementById('demo-form') as HTMLFormElement;
    form.dispatchEvent(new doc.defaultView!.Event('submit', { cancelable: true, bubbles: true }));

    const feedback = doc.getElementById('form-feedback') as HTMLElement;
    expect(feedback.classList.contains('is-shown')).toBe(true);
    expect(feedback.textContent).toContain('Maria');
    expect(errors).toEqual([]);
  });

  it('possui meta tags de compartilhamento para X/OpenGraph antes de scripts inline e seção "Meu site" adaptada ao tema ativo', () => {
    const { doc } = bootDom({ savedProf: 'advogado' });

    expect(doc.querySelector('meta[name="twitter:card"]')?.getAttribute('content')).toBe('summary_large_image');
    expect(doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content')).toContain('/og-image.jpg');
    expect(doc.querySelector('meta[name="twitter:image:src"]')?.getAttribute('content')).toContain('/og-image.jpg');
    expect(doc.querySelector('meta[property="og:image"]')?.getAttribute('content')).toContain('/og-image.jpg');
    expect(doc.querySelector('meta[property="og:image:width"]')?.getAttribute('content')).toBe('1200');
    expect(doc.querySelector('meta[property="og:image:height"]')?.getAttribute('content')).toBe('630');
    expect(doc.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(
      doc.querySelector('meta[name="twitter:title"]')?.getAttribute('content'),
    );

    const headHtml = rawHtml.slice(0, rawHtml.indexOf('</head>'));
    const inlineScriptIdx = headHtml.indexOf('<script>!');
    expect(inlineScriptIdx).toBeGreaterThan(0);
    expect(headHtml.indexOf('property="og:image"')).toBeGreaterThan(0);
    expect(headHtml.indexOf('property="og:image"')).toBeLessThan(inlineScriptIdx);
    expect(headHtml.indexOf('name="twitter:image"')).toBeLessThan(inlineScriptIdx);

    const robotsTxt = fs.readFileSync(path.join(ROOT_DIR, 'public/robots.txt'), 'utf-8');
    expect(robotsTxt).toContain('Allow: /');
    expect(fs.statSync(path.join(ROOT_DIR, 'public/og-image.jpg')).size).toBeGreaterThan(10_000);

    const ownSection = doc.getElementById('quero-meu-site') as HTMLElement;
    expect(ownSection.textContent).toContain('Esta amostra é só o ponto de partida');

    const ownStyle = doc.defaultView!.getComputedStyle(ownSection);
    expect(ownStyle.getPropertyValue('--obg').trim().toUpperCase()).toBe('#0B1120');
    expect(ownStyle.getPropertyValue('--oa').trim().toUpperCase()).toBe('#D49A42');

    // Alterna para modo claro -> seção "Meu site" passa para fundo claro e destaque azul-marinho
    (doc.getElementById('theme-toggle') as HTMLButtonElement).click();
    const lightOwnStyle = doc.defaultView!.getComputedStyle(ownSection);
    expect(lightOwnStyle.getPropertyValue('--obg').trim().toUpperCase()).toBe('#F8FAFC');
    expect(lightOwnStyle.getPropertyValue('--oa').trim().toUpperCase()).toBe('#0F2744');

    // Troca para Nutricionista -> destaque de "Meu site" acompanha o verde do tema
    (doc.querySelector('#brand-prof-menu .pmi[data-prof="nutricionista"]') as HTMLButtonElement).click();
    expect(doc.defaultView!.getComputedStyle(ownSection).getPropertyValue('--oa').trim().toUpperCase()).toBe('#15803D');
  });

  it('exibe o ícone de Home sem legenda antes de "Sobre" e recolhe o menu para ícones ao estreitar', () => {
    const { doc, win, errors } = bootDom({ savedProf: 'nutricionista' });

    const navLinks = Array.from(doc.querySelectorAll('.site-nav a'));
    expect(navLinks.length).toBe(8);
    expect(navLinks[0].getAttribute('href')).toBe('#inicio');
    expect(navLinks[0].classList.contains('nav-home')).toBe(true);
    expect(navLinks[0].querySelector('span')).toBeNull();
    expect(navLinks[0].querySelector('use')?.getAttribute('href')).toBe('#ico-home');
    expect(navLinks[1].getAttribute('href')).toBe('#sobre');
    expect(navLinks[2].getAttribute('href')).toBe('#servicos');
    expect(navLinks[3].getAttribute('href')).toBe('#agendamento');

    const hdr = doc.querySelector('.site-header') as HTMLElement;
    const inn = doc.querySelector('.site-header-inner') as HTMLElement;
    const bw = doc.getElementById('brand-wrap') as HTMLElement;
    const nav = doc.querySelector('.site-nav') as HTMLElement;
    const act = doc.querySelector('.header-actions') as HTMLElement;

    // Simula desktop intermediário onde os textos do menu encostariam no nome
    Object.defineProperty(win, 'innerWidth', { configurable: true, value: 840 });
    Object.defineProperty(inn, 'clientWidth', { configurable: true, value: 800 });
    Object.defineProperty(bw, 'offsetWidth', { configurable: true, value: 200 });
    Object.defineProperty(act, 'offsetWidth', { configurable: true, value: 120 });
    Object.defineProperty(nav, 'scrollWidth', {
      configurable: true,
      get: () => (hdr.classList.contains('nav-icons-only') ? 280 : 540),
    });

    win.dispatchEvent(new win.Event('resize'));
    expect(hdr.classList.contains('nav-icons-only')).toBe(true);
    expect(hdr.classList.contains('nav-stacked')).toBe(false);

    // Simula desktop largo onde tudo cabe com legenda
    Object.defineProperty(win, 'innerWidth', { configurable: true, value: 1200 });
    Object.defineProperty(inn, 'clientWidth', { configurable: true, value: 1120 });
    win.dispatchEvent(new win.Event('resize'));
    expect(hdr.classList.contains('nav-icons-only')).toBe(false);
    expect(errors).toEqual([]);
  });

  it('renderiza o fundo Constelação no canvas #wg-fx da tela inicial e alterna corretamente para #hero-fx', async () => {
    const { doc, win, errors } = bootDom();
    const wgFx = doc.getElementById('wg-fx') as HTMLCanvasElement | null;
    expect(wgFx).not.toBeNull();
    expect(wgFx?.classList.contains('hero-fx')).toBe(true);

    // Simula frame de animação inicial (ou resize) na tela inicial
    await new Promise((r) => setTimeout(r, 35));
    const stats = (win as unknown as {
      __canvasStats: Record<string, { arcs: number; strokes: number; setTransform: number }>;
    }).__canvasStats;

    expect(stats['wg-fx']?.setTransform).toBeGreaterThanOrEqual(1);
    expect(stats['wg-fx']?.arcs).toBeGreaterThan(0);

    const prevHeroArcs = stats['hero-fx']?.arcs ?? 0;

    // Entra em uma profissão -> passa a desenhar em #hero-fx
    const firstCard = doc.querySelector('#wg-grid .wg-card') as HTMLButtonElement;
    firstCard.click();
    await new Promise((r) => setTimeout(r, 35));
    expect((stats['hero-fx']?.arcs ?? 0)).toBeGreaterThan(prevHeroArcs);

    // Retorna para a tela inicial -> volta a configurar e desenhar em #wg-fx
    const prevWgTransform = stats['wg-fx'].setTransform;
    const prevWgArcs = stats['wg-fx'].arcs;
    (doc.getElementById('brand-prof-trigger') as HTMLButtonElement).click();
    (doc.querySelector('#brand-prof-menu .pmi-home') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 35));

    expect(doc.documentElement.classList.contains('is-gated')).toBe(true);
    expect(stats['wg-fx'].setTransform).toBeGreaterThan(prevWgTransform);
    expect(stats['wg-fx'].arcs).toBeGreaterThan(prevWgArcs);
    expect(errors).toEqual([]);
  });

  it('remove parâmetros após a "/" final em links de redes sociais mantendo hashes válidos de profissão', () => {
    const res1 = bootDom({ url: 'https://seusiteprofissional.ai.studio/?v=2' });
    expect(res1.win.location.href).toBe('https://seusiteprofissional.ai.studio/');
    expect(res1.doc.documentElement.classList.contains('is-gated')).toBe(true);
    expect(res1.errors).toEqual([]);

    const res2 = bootDom({ url: 'https://seusiteprofissional.ai.studio/?fbclid=12345#_=_' });
    expect(res2.win.location.href).toBe('https://seusiteprofissional.ai.studio/');
    expect(res2.errors).toEqual([]);

    const res3 = bootDom({ url: 'https://seusiteprofissional.ai.studio/?v=2&utm_source=x#psicologo' });
    expect(res3.win.location.href).toBe('https://seusiteprofissional.ai.studio/#psicologo');
    expect(res3.doc.documentElement.classList.contains('is-gated')).toBe(false);
    expect(res3.doc.documentElement.getAttribute('data-theme')).toBe('psicologo');
    expect(res3.errors).toEqual([]);
  });

  it('captura parâmetros UTM/origem em __visitMeta antes de limpar a URL, preserva #admin e oculta o ícone admin na Home sem conta admin logada', () => {
    const resSocial = bootDom({
      url: 'https://seusiteprofissional.ai.studio/?v=2&utm_source=instagram&utm_campaign=bio',
    });
    const meta = (resSocial.win as unknown as {
      __visitMeta?: { search: string; referrer: string; initialHash: string };
    }).__visitMeta;

    expect(meta?.search).toBe('?v=2&utm_source=instagram&utm_campaign=bio');
    expect(resSocial.win.location.href).toBe('https://seusiteprofissional.ai.studio/');
    expect(resSocial.doc.querySelector('.wg-footer .js-open-settings')).toBeNull();
    expect(resSocial.doc.querySelector('.wg-footer .js-open-admin')).toBeNull();
    expect(resSocial.doc.querySelector('.wg-footer')?.textContent).not.toContain('Preferências e conta Google');
    expect(resSocial.doc.querySelector('.wg-footer')?.textContent).not.toContain('Área administrativa');

    const adminBtn = resSocial.doc.getElementById('admin-entry-btn') as HTMLButtonElement | null;
    expect(adminBtn).not.toBeNull();
    expect(adminBtn?.hasAttribute('hidden')).toBe(true);
    expect(adminBtn?.getAttribute('data-admin')).toBe('false');
    expect(resSocial.doc.querySelector('.demo-footer .js-open-admin')?.textContent).toContain('Área administrativa');
    expect(resSocial.doc.getElementById('admin-root')).not.toBeNull();
    expect(resSocial.errors).toEqual([]);

    const resAdminHash = bootDom({
      url: 'https://seusiteprofissional.ai.studio/?v=2#admin',
    });
    expect(resAdminHash.win.location.href).toBe('https://seusiteprofissional.ai.studio/#admin');
    expect(resAdminHash.errors).toEqual([]);
  });

  it('remove links públicos do WhatsApp e direciona os visitantes para o atendimento direto na aplicação', () => {
    const { doc, errors } = bootDom({ savedProf: 'contador' });

    expect(doc.querySelectorAll('a[href*="wa.me"]').length).toBe(0);
    expect(rawHtml.toLowerCase()).not.toContain('wa.me');
    expect(doc.body.textContent || '').not.toMatch(/whatsapp/i);

    expect(doc.getElementById('contact-direct-btn')?.classList.contains('js-open-direct-contact')).toBe(true);
    expect(doc.getElementById('contact-track-btn')?.classList.contains('js-track-direct-contact')).toBe(true);
    expect(doc.getElementById('own-direct-contact-btn')?.classList.contains('js-open-direct-contact')).toBe(true);
    expect(doc.getElementById('own-track-btn')?.classList.contains('js-track-direct-contact')).toBe(true);
    expect(doc.querySelector('#sticky-cta .js-open-direct-contact')).not.toBeNull();

    const pkgButtons = Array.from(doc.querySelectorAll('.packages-grid .js-open-direct-contact'));
    expect(pkgButtons.map((btn) => btn.getAttribute('data-pkg'))).toEqual([
      'essencial',
      'profissional',
      'completo',
    ]);

    // Hero CTA agora rola para #agendamento com o rótulo da profissão
    const heroCta = doc.getElementById('hero-cta') as HTMLAnchorElement;
    expect(heroCta.tagName).toBe('A');
    expect(heroCta.getAttribute('href')).toBe('#agendamento');
    expect(doc.getElementById('hero-cta-label')?.textContent).toBe('Agendar reunião');

    // Botão ilustrativo abre o modal de demonstração e clica em "Quero um igual — falar direto!" -> fecha #dmb imediatamente
    (doc.getElementById('contact-demo-msg-btn') as HTMLButtonElement).click();
    const modal = doc.getElementById('dmb') as HTMLElement;
    expect(modal.classList.contains('is-open')).toBe(true);
    const directModalBtn = doc.getElementById('modal-real-direct') as HTMLButtonElement;
    expect(directModalBtn.getAttribute('data-topic')).toContain('Contador');
    directModalBtn.click();
    expect(modal.classList.contains('is-open')).toBe(false);
    expect(errors).toEqual([]);
  });

  it('exibe e atualiza o ícone central da profissão no plano de fundo do Home (#inicio)', () => {
    const { doc, errors } = bootDom({ savedProf: 'advogado' });

    const emblem = doc.getElementById('hero-emblem');
    const emblemImg = doc.getElementById('hero-emblem-img') as HTMLImageElement | null;
    expect(emblem).not.toBeNull();
    expect(emblem?.getAttribute('aria-hidden')).toBe('true');
    expect(emblemImg?.getAttribute('src')).toBe('/assets/prof/advogado.jpg');

    for (const prof of PROFESSIONS) {
      const item = doc.querySelector(`#brand-prof-menu .pmi[data-prof="${prof}"]`) as HTMLButtonElement | null;
      expect(item).not.toBeNull();
      item!.click();
      expect(emblemImg?.getAttribute('src')).toBe(`/assets/prof/${prof}.jpg`);
    }

    expect(errors).toEqual([]);
  });

  it('mantém opacidade padrão de 50% sem controle provisório na Home e expõe pontos de entrada de preferências e ponte __sitePrefs', () => {
    const { dom, doc, win, errors } = bootDom({
      savedProf: 'advogado',
      url: 'https://seusiteprofissional.ai.studio/?v=2#preferencias',
    });

    expect(win.location.href).toBe('https://seusiteprofissional.ai.studio/#preferencias');

    expect(doc.getElementById('emblem-tuner')).toBeNull();
    expect(doc.getElementById('emblem-opacity-slider')).toBeNull();

    const emblem = doc.getElementById('hero-emblem') as HTMLElement | null;
    expect(emblem).not.toBeNull();
    expect(emblem!.style.getPropertyValue('--emblem-op')).toBe('0.50');

    expect(doc.getElementById('visitor-settings-btn')?.classList.contains('js-open-settings')).toBe(true);
    expect(doc.getElementById('mobile-settings-btn')?.classList.contains('js-open-settings')).toBe(true);
    expect(doc.querySelector('.wg-footer .js-open-settings')).toBeNull();
    expect(doc.querySelector('.wg-footer .js-open-admin')).toBeNull();
    expect(doc.querySelector('.demo-footer .js-open-settings')).not.toBeNull();
    expect(doc.body.textContent || '').not.toMatch(/whatsapp/i);

    const scheduleBtn = doc.getElementById('header-schedule-btn') as HTMLButtonElement | null;
    expect(scheduleBtn).not.toBeNull();
    expect(scheduleBtn?.classList.contains('js-open-schedule')).toBe(true);
    expect(scheduleBtn?.getAttribute('data-logged-in')).toBe('false');

    const adminBtn = doc.getElementById('admin-entry-btn') as HTMLButtonElement | null;
    expect(adminBtn?.hasAttribute('hidden')).toBe(true);

    const prefsBridge = (win as unknown as {
      __sitePrefs?: {
        setEmblemOpacity: (pct: number) => void;
        setFontScale: (scale: string) => void;
        setReducedMotion: (reduced: boolean) => void;
        setShowStickyCta: (show: boolean) => void;
        setHeroFxMode: (mode: string) => void;
        setVisitorAuthBadge: (loggedIn: boolean, label?: string) => void;
        setAdminAccess: (isAdmin: boolean) => void;
      };
    }).__sitePrefs;

    expect(prefsBridge).toBeDefined();
    prefsBridge!.setEmblemOpacity(75);
    expect(emblem!.style.getPropertyValue('--emblem-op')).toBe('0.75');
    prefsBridge!.setFontScale('confortavel');
    expect(doc.documentElement.getAttribute('data-font-scale')).toBe('confortavel');
    prefsBridge!.setReducedMotion(true);
    expect(doc.documentElement.getAttribute('data-motion')).toBe('reduced');
    prefsBridge!.setShowStickyCta(false);
    expect(doc.documentElement.getAttribute('data-hide-sticky')).toBe('1');
    prefsBridge!.setHeroFxMode('aurora');
    expect(doc.getElementById('inicio')?.getAttribute('data-fx')).toBe('aurora');
    prefsBridge!.setVisitorAuthBadge(true, 'Visitante Teste');
    expect(doc.getElementById('visitor-settings-btn')?.getAttribute('data-logged-in')).toBe('true');
    expect(scheduleBtn?.getAttribute('data-logged-in')).toBe('true');
    expect(scheduleBtn?.getAttribute('title')).toBe('Agendar');

    prefsBridge!.setAdminAccess(true);
    expect(adminBtn?.hasAttribute('hidden')).toBe(false);
    expect(adminBtn?.getAttribute('data-admin')).toBe('true');
    prefsBridge!.setAdminAccess(false);
    expect(adminBtn?.hasAttribute('hidden')).toBe(true);
    expect(adminBtn?.getAttribute('data-admin')).toBe('false');

    // Mantém localStorage isolado sem quebrar o estado de demonstração
    expect(dom.window.localStorage.getItem('demo_prof_chosen')).toBe('advogado');
    expect(errors).toEqual([]);
  });

  it('exibe os parâmetros comerciais padrão em #quero-meu-site e atualiza ao vivo via __sitePrefs.setCommercialConfig', () => {
    const { doc, win, errors } = bootDom({ savedProf: 'advogado' });

    const block = doc.getElementById('own-commercial-params');
    const delivery = doc.getElementById('own-delivery-text');
    const maintSingle = doc.getElementById('own-maint-single-text');
    const maintMonthly = doc.getElementById('own-maint-monthly-text');

    expect(block).not.toBeNull();
    expect(delivery?.textContent).toContain('dias úteis');
    expect(maintSingle?.textContent).toContain('Sob consulta');
    expect(maintMonthly?.textContent).toContain('Plano mensal opcional');

    const prefsBridge = (win as unknown as {
      __sitePrefs?: {
        setCommercialConfig?: (cfg: {
          deliveryEstimate?: string;
          maintenanceSingleRef?: string;
          maintenanceMonthlyRef?: string;
        }) => void;
      };
    }).__sitePrefs;

    expect(prefsBridge?.setCommercialConfig).toBeTypeOf('function');
    prefsBridge!.setCommercialConfig!({
      deliveryEstimate: '7 dias úteis após aprovação inicial',
      maintenanceSingleRef: 'A partir de R$ 120 por ajuste pontual',
      maintenanceMonthlyRef: 'A partir de R$ 90/mês com acompanhamento',
    });

    expect(delivery?.textContent).toBe('7 dias úteis após aprovação inicial');
    expect(maintSingle?.textContent).toBe('A partir de R$ 120 por ajuste pontual');
    expect(maintMonthly?.textContent).toBe('A partir de R$ 90/mês com acompanhamento');
    expect(doc.body.textContent || '').not.toMatch(/whatsapp/i);
    expect(errors).toEqual([]);
  });

  it('preserva o hash #solicitar-site e expõe o ponto de entrada do briefing na seção Quero meu site', () => {
    const { doc, win, errors } = bootDom({
      savedProf: 'engenheiro',
      url: 'https://seusiteprofissional.ai.studio/?v=2#solicitar-site',
    });

    expect(win.location.href).toBe('https://seusiteprofissional.ai.studio/#solicitar-site');
    const briefingBtn = doc.getElementById('own-project-request-btn');
    expect(briefingBtn).not.toBeNull();
    expect(briefingBtn?.classList.contains('js-open-project-request')).toBe(true);
    expect(briefingBtn?.textContent).toContain('Montar briefing do meu site');
    expect(doc.body.textContent || '').not.toMatch(/whatsapp/i);
    expect(errors).toEqual([]);
  });

  it('consolida as ações do cabeçalho em popover flutuante compacto nos 3 pontos no modo móvel e sincroniza tema, login e admin', () => {
    const { doc, win, errors } = bootDom({ savedProf: 'engenheiro' });

    const menuToggle = doc.getElementById('menu-toggle') as HTMLButtonElement;
    const mobileDrawer = doc.getElementById('mobile-drawer') as HTMLElement;
    const mobileThemeBtn = doc.getElementById('mobile-theme-btn') as HTMLButtonElement;
    const mobileThemeLabel = doc.getElementById('mobile-theme-label') as HTMLElement;
    const desktopThemeToggle = doc.getElementById('theme-toggle') as HTMLButtonElement;
    const mobileSettingsBtn = doc.getElementById('mobile-settings-btn') as HTMLButtonElement;
    const mobileSettingsStatus = doc.getElementById('mobile-settings-status') as HTMLElement;
    const mobileScheduleBtn = doc.getElementById('mobile-schedule-btn') as HTMLButtonElement;
    const mobileScheduleStatus = doc.getElementById('mobile-schedule-status') as HTMLElement;
    const mobileAdminBtn = doc.getElementById('mobile-admin-btn') as HTMLButtonElement;
    const mobileFxToggle = doc.getElementById('mobile-fx-toggle') as HTMLButtonElement;
    const mobileFxSub = doc.getElementById('mobile-fx-submenu') as HTMLElement;
    const brandTrigger = doc.getElementById('brand-prof-trigger') as HTMLButtonElement;
    const brandMenu = doc.getElementById('brand-prof-menu') as HTMLElement;

    expect(mobileDrawer.classList.contains('container')).toBe(false);
    expect(win.getComputedStyle(mobileDrawer).position).toBe('absolute');
    expect(doc.getElementById('mobile-referral-btn')).toBeNull();
    expect(mobileDrawer.contains(mobileThemeBtn)).toBe(true);
    expect(mobileDrawer.contains(mobileSettingsBtn)).toBe(true);
    expect(mobileDrawer.contains(mobileScheduleBtn)).toBe(true);
    expect(mobileDrawer.contains(mobileAdminBtn)).toBe(true);
    expect(mobileDrawer.contains(mobileFxToggle)).toBe(true);

    // Cada botão do drawer exibe apenas o bloco .msb em destaque (sem rótulo branco lateral) e mantém aria-label
    const drawerBtns = Array.from(mobileDrawer.querySelectorAll('button.mst')) as HTMLButtonElement[];
    expect(drawerBtns).toHaveLength(5);
    drawerBtns.forEach((btn) => {
      expect(btn.children).toHaveLength(1);
      expect(btn.firstElementChild?.classList.contains('msb')).toBe(true);
      expect(btn.getAttribute('aria-label')).toBeTruthy();
    });

    // Alternar tema pelo item dentro dos 3 pontos sincroniza com o botão desktop e salva preferência
    expect(mobileThemeLabel.textContent).toBe('Escuro');
    mobileThemeBtn.click();
    expect(doc.documentElement.getAttribute('data-color-mode')).toBe('light');
    expect(desktopThemeToggle.getAttribute('aria-pressed')).toBe('false');
    expect(mobileThemeLabel.textContent).toBe('Claro');
    expect(win.localStorage.getItem('demo_color_mode')).toBe('light');

    mobileThemeBtn.click();
    expect(doc.documentElement.getAttribute('data-color-mode')).toBe('dark');
    expect(desktopThemeToggle.getAttribute('aria-pressed')).toBe('true');
    expect(mobileThemeLabel.textContent).toBe('Escuro');

    // Sincronização de login e acesso admin no botão 3 pontos e itens do drawer
    const prefsBridge = (win as unknown as {
      __sitePrefs: {
        setVisitorAuthBadge: (loggedIn: boolean, label?: string) => void;
        setAdminAccess: (isAdmin: boolean) => void;
      };
    }).__sitePrefs;

    expect(menuToggle.getAttribute('data-logged-in')).not.toBe('true');
    expect(mobileAdminBtn.hasAttribute('hidden')).toBe(true);
    expect(mobileSettingsStatus.textContent).toBe('Ajustar');
    expect(mobileScheduleStatus.textContent).toBe('Requer Google');

    prefsBridge.setVisitorAuthBadge(true, 'Visitante Mobile');
    expect(menuToggle.getAttribute('data-logged-in')).toBe('true');
    expect(mobileSettingsBtn.getAttribute('data-logged-in')).toBe('true');
    expect(mobileSettingsStatus.textContent).toBe('Conectada');
    expect(mobileScheduleBtn.getAttribute('data-logged-in')).toBe('true');
    expect(mobileScheduleStatus.textContent).toBe('Marcar horário');

    prefsBridge.setAdminAccess(true);
    expect(mobileAdminBtn.hasAttribute('hidden')).toBe(false);
    expect(mobileAdminBtn.getAttribute('data-admin')).toBe('true');
    prefsBridge.setAdminAccess(false);
    expect(mobileAdminBtn.hasAttribute('hidden')).toBe(true);

    // Abrir drawer recolhe submenu de fundo por padrão e ativa data-header-popover-open
    mobileFxToggle.click();
    expect(mobileFxSub.classList.contains('is-open')).toBe(true);
    menuToggle.click();
    expect(mobileDrawer.classList.contains('is-open')).toBe(true);
    expect(mobileFxSub.classList.contains('is-open')).toBe(false);
    expect(doc.documentElement.getAttribute('data-header-popover-open')).toBe('true');

    // Clicar fora fecha o menu flutuante
    doc.body.click();
    expect(mobileDrawer.classList.contains('is-open')).toBe(false);
    expect(doc.documentElement.hasAttribute('data-header-popover-open')).toBe(false);

    // Menu de profissões também controla data-header-popover-open para não colidir com barra de indicação móvel
    brandTrigger.click();
    expect(brandMenu.classList.contains('is-open')).toBe(true);
    expect(doc.documentElement.getAttribute('data-header-popover-open')).toBe('true');
    brandTrigger.click();
    expect(brandMenu.classList.contains('is-open')).toBe(false);
    expect(doc.documentElement.hasAttribute('data-header-popover-open')).toBe(false);
    expect(errors).toEqual([]);
  });

  it('amplia a consolidação no desktop colocando tema, preferências, agendamento e admin dentro dos 3 pontos', () => {
    const { doc, win, errors } = bootDom({ savedProf: 'engenheiro' });

    const headerActions = doc.querySelector('.header-actions') as HTMLElement;
    const desktopBtn = doc.getElementById('desktop-prof-btn') as HTMLButtonElement;
    const desktopMenu = doc.getElementById('desktop-prof-menu') as HTMLElement;
    const desktopThemeToggle = doc.getElementById('theme-toggle') as HTMLButtonElement;
    const desktopThemeLabel = doc.getElementById('desktop-theme-label') as HTMLElement;
    const desktopSettingsBtn = doc.getElementById('visitor-settings-btn') as HTMLButtonElement;
    const desktopSettingsStatus = doc.getElementById('desktop-settings-status') as HTMLElement;
    const desktopScheduleBtn = doc.getElementById('header-schedule-btn') as HTMLButtonElement;
    const desktopScheduleStatus = doc.getElementById('desktop-schedule-status') as HTMLElement;
    const desktopAdminBtn = doc.getElementById('admin-entry-btn') as HTMLButtonElement;

    // A barra de ações mantém apenas o gatilho de 3 pontos do desktop (#dpw) e o do mobile (#menu-toggle)
    expect(Array.from(headerActions.children).map((el) => el.id)).toEqual(['dpw', 'menu-toggle']);
    expect(desktopMenu.contains(desktopThemeToggle)).toBe(true);
    expect(desktopMenu.contains(desktopSettingsBtn)).toBe(true);
    expect(desktopMenu.contains(desktopScheduleBtn)).toBe(true);
    expect(desktopMenu.contains(desktopAdminBtn)).toBe(true);
    expect(desktopMenu.querySelectorAll('.fx-btn')).toHaveLength(4);

    // Cada botão de ação no popover desktop exibe apenas o bloco .msb e mantém aria-label
    const desktopActionBtns = Array.from(desktopMenu.querySelectorAll('button.mst')) as HTMLButtonElement[];
    expect(desktopActionBtns).toHaveLength(4);
    desktopActionBtns.forEach((btn) => {
      expect(btn.children).toHaveLength(1);
      expect(btn.firstElementChild?.classList.contains('msb')).toBe(true);
      expect(btn.getAttribute('aria-label')).toBeTruthy();
    });

    // Alternar tema dentro do popover desktop atualiza rótulo e mantém o popover aberto
    desktopBtn.click();
    expect(desktopMenu.classList.contains('is-open')).toBe(true);
    expect(desktopThemeLabel.textContent).toBe('Escuro');
    desktopThemeToggle.click();
    expect(desktopThemeLabel.textContent).toBe('Claro');
    expect(doc.documentElement.getAttribute('data-color-mode')).toBe('light');
    expect(desktopMenu.classList.contains('is-open')).toBe(true);

    // Sincronização de login e admin no botão 3 pontos e itens do popover desktop
    const prefsBridge = (win as unknown as {
      __sitePrefs: {
        setVisitorAuthBadge: (loggedIn: boolean, label?: string) => void;
        setAdminAccess: (isAdmin: boolean) => void;
      };
    }).__sitePrefs;

    expect(desktopBtn.getAttribute('data-logged-in')).toBe('false');
    expect(desktopSettingsStatus.textContent).toBe('Ajustar');
    expect(desktopScheduleStatus.textContent).toBe('Requer Google');
    expect(desktopAdminBtn.hasAttribute('hidden')).toBe(true);

    prefsBridge.setVisitorAuthBadge(true, 'Visitante Desktop');
    expect(desktopBtn.getAttribute('data-logged-in')).toBe('true');
    expect(desktopSettingsStatus.textContent).toBe('Conectada');
    expect(desktopScheduleStatus.textContent).toBe('Marcar horário');

    prefsBridge.setAdminAccess(true);
    expect(desktopAdminBtn.hasAttribute('hidden')).toBe(false);
    expect(desktopAdminBtn.getAttribute('data-admin')).toBe('true');

    // Clicar em ação ou fora fecha o popover desktop
    desktopSettingsBtn.click();
    expect(desktopMenu.classList.contains('is-open')).toBe(false);
    desktopBtn.click();
    expect(desktopMenu.classList.contains('is-open')).toBe(true);
    doc.body.click();
    expect(desktopMenu.classList.contains('is-open')).toBe(false);

    expect(errors).toEqual([]);
  });

  it('renderiza módulo simulado #agendamento com regras das 8 profissões, determinismo, acessibilidade e sem requisições externas', () => {
    // Mock simples de IntersectionObserver para validar ocultação de #sticky-cta sobre #agendamento
    const observedCallbacks = new Map<string, IntersectionObserverCallback>();
    const OrigIO = globalThis.IntersectionObserver;
    class MockIO {
      cb: IntersectionObserverCallback;
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb;
      }
      observe(el: Element) {
        if (el.id) observedCallbacks.set(el.id, this.cb);
      }
      unobserve() {}
      disconnect() {}
    }

    const { doc, win, errors } = bootDom({ savedProf: 'advogado' });
    // 1. Nenhuma biblioteca externa, script externo ou iframe renderizado no DOM
    expect(doc.querySelectorAll('script[src^="http"]').length).toBe(0);
    expect(doc.querySelectorAll('iframe').length).toBe(0);
    expect(rawHtml).toContain('Agendamento online');
    expect(doc.querySelector('.benefits-list')?.textContent).toContain('Agendamento online');
    expect(doc.getElementById('agendamento')).not.toBeNull();
    expect(doc.getElementById('ag-step-2')?.textContent).toContain('Horário de Brasília');

    // Instala mock de IO e re-dispara para checar se sticky-cta existiria sem erro; validação direta com boot customizado:
    (win as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
      MockIO as unknown as typeof IntersectionObserver;

    // Checa especificidades éticas por profissão
    const expectedLabels: Record<(typeof PROFESSIONS)[number], string> = {
      advogado: 'Agendar consulta',
      engenheiro: 'Agendar visita técnica',
      fisioterapeuta: 'Agendar avaliação',
      personal: 'Agendar aula experimental',
      nutricionista: 'Agendar consulta',
      psicologo: 'Agendar primeira sessão',
      arquiteto: 'Agendar visita técnica',
      contador: 'Agendar reunião',
    };

    const getVisibleSlots = () =>
      Array.from(doc.querySelectorAll('#ag-slots .ag-slot-btn')).map((b) => ({
        t: b.textContent,
        disabled: (b as HTMLButtonElement).disabled,
      }));

    for (const prof of PROFESSIONS) {
      const item = doc.querySelector(`#brand-prof-menu .pmi[data-prof="${prof}"]`) as HTMLButtonElement;
      item.click();
      expect(doc.getElementById('hero-cta-label')?.textContent).toBe(expectedLabels[prof]);
      expect(doc.getElementById('mock-btn')?.textContent).toBe(expectedLabels[prof]);
      expect(doc.getElementById('ag-step-1')?.hidden).toBe(false);

      const fieldsHtml = doc.getElementById('ag-fields')?.innerHTML || '';
      const noticeTxt = doc.getElementById('ag-form-notice')?.textContent || '';
      if (prof === 'advogado') {
        expect(noticeTxt).toContain('Não envie informações do seu caso');
        expect(fieldsHtml).toContain('ag-in-area');
      } else if (prof === 'psicologo') {
        expect(fieldsHtml).not.toContain('motivo');
      } else if (prof === 'fisioterapeuta') {
        expect(doc.getElementById('ag-in-foco')?.tagName).toBe('SELECT');
        expect((doc.getElementById('ag-in-foco') as HTMLSelectElement).required).toBe(false);
      } else if (prof === 'personal') {
        expect(doc.getElementById('ag-in-recorrencia')?.tagName).toBe('SELECT');
        expect(doc.getElementById('ag-policy-box')?.textContent).toContain('12 horas');
      } else if (prof === 'engenheiro' || prof === 'arquiteto') {
        expect(fieldsHtml).toContain('ag-in-regiao');
        expect(fieldsHtml).toContain('ag-in-tipoProjeto');
      } else if (prof === 'contador') {
        expect(doc.getElementById('ag-in-perfil')?.tagName).toBe('SELECT');
        expect(noticeTxt).toContain('Imposto de Renda');
      }
    }

    // Determinismo para advogado: mesmos horários em duas inicializações distintas
    (doc.querySelector('#brand-prof-menu .pmi[data-prof="advogado"]') as HTMLButtonElement).click();
    const advSlots1 = getVisibleSlots();
    const { doc: doc2 } = bootDom({ savedProf: 'advogado' });
    const advSlots2 = Array.from(doc2.querySelectorAll('#ag-slots .ag-slot-btn')).map((b) => ({
      t: b.textContent,
      disabled: (b as HTMLButtonElement).disabled,
    }));
    expect(advSlots1.length).toBeGreaterThan(0);
    expect(advSlots1).toEqual(advSlots2);

    // Fluxo completo por teclado e clique em Advogado (Step 1 -> 2 -> 3 -> Step 4)
    const svcGroup = doc.getElementById('ag-svc-group') as HTMLElement;
    const firstSvcBtn = svcGroup.querySelector('[role="radio"]') as HTMLButtonElement;
    firstSvcBtn.focus();
    svcGroup.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(doc.activeElement?.textContent).toContain('Análise documental prévia');
    expect(doc.getElementById('ag-live')?.textContent).toContain('Análise documental prévia');

    // Avança para o passo 2 e valida foco no heading #ag-h-2 e reuso de nós no grid
    (doc.getElementById('ag-next-1') as HTMLButtonElement).click();
    expect(doc.getElementById('ag-step-2')?.hidden).toBe(false);
    expect(doc.activeElement?.id).toBe('ag-h-2');

    const dayButtons = Array.from(doc.querySelectorAll('#ag-days .ag-day-btn')) as HTMLButtonElement[];
    expect(dayButtons).toHaveLength(14);
    expect(dayButtons.some((b) => b.disabled)).toBe(true); // sábados/domingos desabilitados
    const firstDayNode = dayButtons[0];
    const nextEnabledDay = dayButtons.find((b, idx) => idx > 0 && !b.disabled);
    if (nextEnabledDay) nextEnabledDay.click();
    expect(doc.querySelector('#ag-days .ag-day-btn')).toBe(firstDayNode); // DOM reutilizado

    // Avança para o passo 3
    (doc.getElementById('ag-next-2') as HTMLButtonElement).click();
    expect(doc.getElementById('ag-step-3')?.hidden).toBe(false);
    expect(doc.activeElement?.id).toBe('ag-h-3');

    // Tenta enviar sem preencher -> erro claro; preenche e confirma
    (doc.getElementById('ag-confirm-btn') as HTMLButtonElement).click();
    expect(doc.getElementById('ag-err-3')?.textContent).toContain('Preencha o campo obrigatório');

    (doc.getElementById('ag-in-nome') as HTMLInputElement).value = 'João da Silva';
    (doc.getElementById('ag-in-telefone') as HTMLInputElement).value = '(54) 99999-0000';
    (doc.getElementById('ag-in-email') as HTMLInputElement).value = 'joao@exemplo.com';
    (doc.getElementById('ag-in-area') as HTMLSelectElement).value = 'Direito Civil e Contratos';
    (doc.getElementById('ag-lgpd') as HTMLInputElement).checked = true;

    (doc.getElementById('ag-confirm-btn') as HTMLButtonElement).click();
    expect(doc.getElementById('ag-step-4')?.hidden).toBe(false);
    expect(doc.activeElement?.id).toBe('ag-h-4');
    expect(doc.getElementById('ag-step-4')?.textContent).toContain('Isto é uma demonstração');
    expect(doc.getElementById('ag-summary')?.textContent).toContain('Análise documental prévia');

    const wantSiteBtn = doc.getElementById('ag-want-site') as HTMLButtonElement;
    expect(wantSiteBtn.classList.contains('js-open-direct-contact')).toBe(true);
    expect(wantSiteBtn.getAttribute('data-prof')).toBe('advogado');
    expect(wantSiteBtn.getAttribute('data-message')).toContain('Análise documental prévia');

    // Agendar novamente retorna ao passo 1 com foco em #ag-h-1
    (doc.getElementById('ag-restart') as HTMLButtonElement).click();
    expect(doc.getElementById('ag-step-1')?.hidden).toBe(false);
    expect(doc.activeElement?.id).toBe('ag-h-1');

    // Restaura global IO
    globalThis.IntersectionObserver = OrigIO;
    expect(errors).toEqual([]);
  });

  it('oculta a barra fixa #sticky-cta quando #agendamento entra em tela via IntersectionObserver', () => {
    const callbacks = new Map<string, IntersectionObserverCallback>();
    const dom = new JSDOM(rawHtml, {
      url: 'https://seusiteprofissional.ai.studio/',
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      beforeParse(win) {
        win.localStorage.setItem('demo_prof_chosen', 'advogado');
        win.scrollTo = () => {};
        win.matchMedia = (() => ({
          matches: true,
          media: '',
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        })) as unknown as typeof win.matchMedia;
        win.IntersectionObserver = class {
          cb: IntersectionObserverCallback;
          constructor(cb: IntersectionObserverCallback) {
            this.cb = cb;
          }
          observe(el: Element) {
            if (el.id) callbacks.set(el.id, this.cb);
          }
          unobserve() {}
          disconnect() {}
        } as unknown as typeof win.IntersectionObserver;
      },
    });

    const sticky = dom.window.document.getElementById('sticky-cta') as HTMLElement;
    const agSec = dom.window.document.getElementById('agendamento') as HTMLElement;
    const agCb = callbacks.get('agendamento');
    expect(agCb).toBeDefined();

    agCb!(
      [{ isIntersecting: true, target: agSec } as unknown as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    expect(sticky.classList.contains('is-hidden-ag')).toBe(true);

    agCb!(
      [{ isIntersecting: false, target: agSec } as unknown as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    expect(sticky.classList.contains('is-hidden-ag')).toBe(false);
  });
});



