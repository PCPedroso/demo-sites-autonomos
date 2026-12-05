import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';
import { syncVisitorAuthBadge } from '../src/preferences/visitorPreferences';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const HTML_PATH = path.join(ROOT_DIR, 'index.html');
const rawHtml = fs.readFileSync(HTML_PATH, 'utf-8');

function bootDom(options: { url?: string; savedProf?: string | null } = {}) {
  const errors: Error[] = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err: Error) => {
    errors.push(err);
  });

  const dom = new JSDOM(rawHtml, {
    url: options.url ?? 'https://seusiteprofissional.ai.studio/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(win) {
      if (options.savedProf) {
        win.localStorage.setItem('demo_prof_chosen', options.savedProf);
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
      win.HTMLCanvasElement.prototype.getContext = (() => ({
        clearRect: () => {},
        setTransform: () => {},
        createRadialGradient: () => ({ addColorStop: () => {} }),
        createLinearGradient: () => ({ addColorStop: () => {} }),
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        arc: () => {},
        fill: () => {},
        stroke: () => {},
        fillRect: () => {},
      })) as unknown as typeof win.HTMLCanvasElement.prototype.getContext;
    },
  });

  return { dom, win: dom.window, doc: dom.window.document, errors };
}

describe('Programa de Indicação — Etapa 3 (Pontos de Entrada na Aplicação Mestre)', () => {
  it('posiciona o botão flutuante após o cabeçalho e o card de indicação imediatamente antes de "Paulo Cesar Pedroso"', () => {
    const headerCloseIdx = rawHtml.indexOf('</header>');
    const floatIdx = rawHtml.indexOf('id="referral-floating-cta"');
    const ownCardIdx = rawHtml.indexOf('id="own-referral-card"');
    const ownerIdx = rawHtml.indexOf('<div class="owner-card"><strong>Paulo Cesar Pedroso</strong>');

    expect(headerCloseIdx).toBeGreaterThan(-1);
    expect(floatIdx).toBeGreaterThan(headerCloseIdx);
    expect(ownCardIdx).toBeGreaterThan(-1);
    expect(ownerIdx).toBeGreaterThan(ownCardIdx);
    expect(rawHtml.toLowerCase()).not.toContain('wa.me');
    expect(rawHtml).not.toMatch(/whatsapp/i);
  });

  it('oculta botão flutuante, card no rodapé e atalho móvel quando deslogado, no Welcome Gate ou em /parceiro', () => {
    const { win, doc, errors } = bootDom({ savedProf: 'advogado' });
    expect(errors).toEqual([]);

    const floatEl = doc.getElementById('referral-floating-cta') as HTMLElement;
    const ownCardEl = doc.getElementById('own-referral-card') as HTMLElement;
    const mobileRefBtn = doc.getElementById('mobile-referral-btn') as HTMLElement;

    expect(floatEl).not.toBeNull();
    expect(ownCardEl).not.toBeNull();
    expect(mobileRefBtn).not.toBeNull();

    // Deslogado: todos ocultos via CSS
    expect(win.getComputedStyle(floatEl).display).toBe('none');
    expect(win.getComputedStyle(ownCardEl).display).toBe('none');
    expect(win.getComputedStyle(mobileRefBtn).display).toBe('none');

    // Logado com Google: visíveis na página da demonstração
    const origDoc = globalThis.document;
    const origWin = globalThis.window;
    (globalThis as { document: unknown }).document = doc;
    (globalThis as { window: unknown }).window = win;
    try {
      syncVisitorAuthBadge(true, 'Visitante Logado');
      expect(doc.documentElement.getAttribute('data-visitor-logged-in')).toBe('true');
      expect(win.getComputedStyle(floatEl).display).not.toBe('none');
      expect(win.getComputedStyle(ownCardEl).display).not.toBe('none');
      expect(win.getComputedStyle(mobileRefBtn).display).not.toBe('none');

      // Mesmo logado, Welcome Gate mantém os gatilhos de indicação ocultos
      doc.documentElement.classList.add('is-gated');
      expect(win.getComputedStyle(floatEl).display).toBe('none');
      expect(win.getComputedStyle(ownCardEl).display).toBe('none');
      doc.documentElement.classList.remove('is-gated');

      // Modo /parceiro embarcado também oculta
      doc.documentElement.setAttribute('data-partner-embed', 'true');
      expect(win.getComputedStyle(floatEl).display).toBe('none');
      expect(win.getComputedStyle(ownCardEl).display).toBe('none');
      doc.documentElement.removeAttribute('data-partner-embed');

      // Ao sair da conta volta para false e oculta
      syncVisitorAuthBadge(false);
      expect(doc.documentElement.getAttribute('data-visitor-logged-in')).toBe('false');
      expect(win.getComputedStyle(floatEl).display).toBe('none');
      expect(win.getComputedStyle(ownCardEl).display).toBe('none');
      expect(win.getComputedStyle(mobileRefBtn).display).toBe('none');
    } finally {
      (globalThis as { document: unknown }).document = origDoc;
      (globalThis as { window: unknown }).window = origWin;
    }
  });

  it('permite recolher/expandir o botão flutuante em sessionStorage e abrir #indicacao pelos gatilhos', () => {
    const { win, doc, errors } = bootDom({ savedProf: 'engenheiro' });
    expect(errors).toEqual([]);

    const floatWrap = doc.getElementById('referral-floating-cta') as HTMLElement;
    const toggleBtn = doc.getElementById('referral-floating-toggle') as HTMLButtonElement;
    const floatOpenBtn = doc.getElementById('referral-floating-open') as HTMLButtonElement;
    const ownOpenBtn = doc.getElementById('own-referral-open-btn') as HTMLButtonElement;
    const mobileBtn = doc.getElementById('mobile-referral-btn') as HTMLButtonElement;
    const drawer = doc.getElementById('mobile-drawer') as HTMLElement;

    expect(floatWrap.getAttribute('data-collapsed')).toBe('false');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

    toggleBtn.click();
    expect(floatWrap.getAttribute('data-collapsed')).toBe('true');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(win.sessionStorage.getItem('demo_ref_cta_collapsed')).toBe('1');

    toggleBtn.click();
    expect(floatWrap.getAttribute('data-collapsed')).toBe('false');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    expect(win.sessionStorage.getItem('demo_ref_cta_collapsed')).toBe('0');

    // Antes do React montar, fallback de clique atualiza hash para #indicacao e fecha drawer
    drawer.classList.add('is-open');
    mobileBtn.click();
    expect(drawer.classList.contains('is-open')).toBe(false);
    expect(win.location.hash).toBe('#indicacao');

    // Quando ponte React estiver ativa, dispara openSettings({ tab: 'referral' })
    const openSettingsSpy = vi.fn();
    (win as unknown as { __siteAnalytics?: { openSettings?: (opts?: { tab?: string }) => void } }).__siteAnalytics = {
      openSettings: openSettingsSpy,
    };
    doc.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest('.js-open-referral')) {
        ev.preventDefault();
        openSettingsSpy({ tab: 'referral' });
      }
    });

    floatOpenBtn.click();
    ownOpenBtn.click();
    expect(openSettingsSpy).toHaveBeenCalledTimes(2);
    expect(openSettingsSpy).toHaveBeenNthCalledWith(1, { tab: 'referral' });
    expect(openSettingsSpy).toHaveBeenNthCalledWith(2, { tab: 'referral' });
  });
});
