import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  REFERRAL_COOKIE_NAME,
  REFERRAL_STORAGE_KEY,
  REFERRAL_TTL_MS,
  buildMasterReferralUrl,
  buildTelegramReferralHref,
  buildWhatsappReferralHref,
  captureReferralAttribution,
  clearStoredReferralAttribution,
  extractReferralCodeFromSearch,
  isPartnerEmbedLocation,
  normalizeReferralCode,
  readStoredReferralAttribution,
} from '../src/referrals/referralStorage';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const HTML_PATH = path.join(ROOT_DIR, 'index.html');
const rawHtml = fs.readFileSync(HTML_PATH, 'utf-8');

function bootDom(url: string, beforeParseExtra?: (win: JSDOM['window']) => void) {
  const errors: Error[] = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err: Error) => {
    errors.push(err);
  });

  const dom = new JSDOM(rawHtml, {
    url,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(win) {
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
      beforeParseExtra?.(win);
    },
  });

  return { dom, win: dom.window, doc: dom.window.document, errors };
}

describe('Etapa 1 — Captura, Persistência e Rota Embarcada de Indicação', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined') {
      clearStoredReferralAttribution();
    }
  });

  it('normaliza e valida códigos opacos corretamente', () => {
    expect(normalizeReferralCode(' abc123 ')).toBe('ABC123');
    expect(normalizeReferralCode('paulo_2026-br')).toBe('PAULO_2026-BR');
    expect(normalizeReferralCode('x!')).toBe('');
    expect(normalizeReferralCode('ab')).toBe('');
    expect(extractReferralCodeFromSearch('?utm_source=ig&ref=joao42')).toBe('JOAO42');
    expect(extractReferralCodeFromSearch('?ind=maria_9')).toBe('MARIA_9');
    expect(extractReferralCodeFromSearch('?codigo=carlos77')).toBe('CARLOS77');
  });

  it('gera links universais para WhatsApp (mobile/desktop) e Telegram', () => {
    const mobileWa = buildWhatsappReferralHref('PAULO1', 'Paulo Cesar', 'https://seusiteprofissional.ai.studio', true);
    const desktopWa = buildWhatsappReferralHref('PAULO1', 'Paulo Cesar', 'https://seusiteprofissional.ai.studio', false);
    const tg = buildTelegramReferralHref('PAULO1', 'Paulo Cesar', 'https://seusiteprofissional.ai.studio');
    const canonical = buildMasterReferralUrl('PAULO1', 'https://seusiteprofissional.ai.studio');

    expect(canonical).toBe('https://seusiteprofissional.ai.studio/?ref=PAULO1');
    expect(mobileWa.startsWith('https://api.whatsapp.com/send?text=')).toBe(true);
    expect(desktopWa.startsWith('https://web.whatsapp.com/send?text=')).toBe(true);
    expect(decodeURIComponent(mobileWa)).toContain('?ref=PAULO1');
    expect(tg.startsWith('https://t.me/share/url?url=')).toBe(true);
    expect(decodeURIComponent(tg)).toContain('https://seusiteprofissional.ai.studio/?ref=PAULO1');
  });

  it('respeita política First-Touch e expiração de 90 dias em storage/cookie dentro do JSDOM', () => {
    const { win } = bootDom('https://seusiteprofissional.ai.studio/');
    const origWin = globalThis.window;
    const origDoc = globalThis.document;
    (globalThis as { window: unknown }).window = win;
    (globalThis as { document: unknown }).document = win.document;

    try {
      const t0 = 1_700_000_000_000;
      const first = captureReferralAttribution('PRIMEIRO', { nowMs: t0 });
      expect(first?.code).toBe('PRIMEIRO');

      // Segundo clique em outro código não sobrescreve First-Touch
      const second = captureReferralAttribution('SEGUNDO', { nowMs: t0 + 1000 });
      expect(second?.code).toBe('PRIMEIRO');

      // Antes de 90 dias segue ativo
      const mid = readStoredReferralAttribution(t0 + REFERRAL_TTL_MS - 1000);
      expect(mid?.code).toBe('PRIMEIRO');

      // Após 90 dias, se limpar cookie ou expirar, caduca
      win.document.cookie = `${REFERRAL_COOKIE_NAME}=; Max-Age=0; Path=/`;
      const expired = readStoredReferralAttribution(t0 + REFERRAL_TTL_MS + 1000);
      expect(expired).toBeNull();
    } finally {
      (globalThis as { window: unknown }).window = origWin;
      (globalThis as { document: unknown }).document = origDoc;
    }
  });

  it('captura ?ref=TESTE1 no boot do index.html, limpa a barra de endereços e persiste no device', () => {
    const { win, errors } = bootDom('https://seusiteprofissional.ai.studio/?ref=TESTE1&prof=advogado');
    expect(errors).toEqual([]);

    // Barra de endereços limpa imediatamente
    expect(win.location.search).toBe('');

    // Exposto via __visitMeta
    const meta = (win as unknown as { __visitMeta?: { referralCode?: string } }).__visitMeta;
    expect(meta?.referralCode).toBe('TESTE1');

    // Gravado em localStorage e cookie 1st-party
    const rawStored = win.localStorage.getItem(REFERRAL_STORAGE_KEY);
    expect(rawStored).toBeTruthy();
    expect(JSON.parse(rawStored || '{}').code).toBe('TESTE1');
    expect(win.document.cookie).toContain(`${REFERRAL_COOKIE_NAME}=TESTE1`);

    // Mesmo após recarregar sem ?ref= na URL, mantém código gravado
    const reloaded = bootDom('https://seusiteprofissional.ai.studio/', (w2) => {
      w2.localStorage.setItem(REFERRAL_STORAGE_KEY, rawStored!);
    });
    const metaReload = (reloaded.win as unknown as { __visitMeta?: { referralCode?: string } }).__visitMeta;
    expect(metaReload?.referralCode).toBe('TESTE1');
  });

  it('ativa data-partner-embed="true" na rota /parceiro e reconhece isPartnerEmbedLocation', () => {
    const { win, doc, errors } = bootDom('https://seusiteprofissional.ai.studio/parceiro?siteCode=ENGMARCELO');
    expect(errors).toEqual([]);
    expect(doc.documentElement.getAttribute('data-partner-embed')).toBe('true');

    const origWin = globalThis.window;
    (globalThis as { window: unknown }).window = win;
    try {
      expect(isPartnerEmbedLocation()).toBe(true);
    } finally {
      (globalThis as { window: unknown }).window = origWin;
    }
  });
});
