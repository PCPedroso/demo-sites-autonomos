import { beforeEach, describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import {
  applyVisitorPreferencesToSite,
  clampEmblemOpacity,
  clearVisitorPreferences,
  DEFAULT_EMBLEM_OPACITY,
  DEFAULT_VISITOR_PREFERENCES,
  loadVisitorPreferences,
  normalizeVisitorPreferences,
  saveVisitorPreferences,
} from '../src/preferences/visitorPreferences';

describe('Preferências do visitante em cache', () => {
  beforeEach(() => {
    const dom = new JSDOM(
      '<!doctype html><html data-color-mode="dark"><body><div id="hero-emblem"></div><button id="visitor-settings-btn" data-logged-in="false"></button></body></html>',
      { url: 'https://seusiteprofissional.ai.studio/' },
    );
    Object.defineProperty(globalThis, 'window', {
      value: dom.window,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: dom.window.document,
      configurable: true,
    });
  });

  it('usa 50% como opacidade padrão do ícone central e normaliza limites inválidos', () => {
    expect(DEFAULT_EMBLEM_OPACITY).toBe(50);
    expect(DEFAULT_VISITOR_PREFERENCES.emblemOpacity).toBe(50);
    expect(clampEmblemOpacity(-10)).toBe(0);
    expect(clampEmblemOpacity(140)).toBe(100);
    expect(clampEmblemOpacity('abc')).toBe(50);

    const normalized = normalizeVisitorPreferences({
      emblemOpacity: 82.6,
      colorMode: 'light',
      heroFxMode: 'aurora',
      fontScale: 'ampliado',
      reducedMotion: true,
      showStickyCta: false,
      defaultProfession: 'psicologo',
      autofillContact: false,
    });

    expect(normalized).toMatchObject({
      emblemOpacity: 83,
      colorMode: 'light',
      heroFxMode: 'aurora',
      fontScale: 'ampliado',
      reducedMotion: true,
      showStickyCta: false,
      defaultProfession: 'psicologo',
      autofillContact: false,
    });
  });

  it('salva e carrega preferências em cache isoladas por conta Google (uid)', () => {
    const userA = 'uid_visitante_a';
    const userB = 'uid_visitante_b';

    saveVisitorPreferences(userA, {
      ...DEFAULT_VISITOR_PREFERENCES,
      emblemOpacity: 65,
      fontScale: 'confortavel',
      defaultProfession: 'contador',
    });

    saveVisitorPreferences(userB, {
      ...DEFAULT_VISITOR_PREFERENCES,
      emblemOpacity: 30,
      reducedMotion: true,
    });

    const loadedA = loadVisitorPreferences(userA);
    const loadedB = loadVisitorPreferences(userB);

    expect(loadedA.emblemOpacity).toBe(65);
    expect(loadedA.fontScale).toBe('confortavel');
    expect(loadedA.defaultProfession).toBe('contador');

    expect(loadedB.emblemOpacity).toBe(30);
    expect(loadedB.reducedMotion).toBe(true);
    expect(loadedB.fontScale).toBe('normal');

    clearVisitorPreferences(userA);
    expect(loadVisitorPreferences(userA).emblemOpacity).toBe(50);
    expect(loadVisitorPreferences(userB).emblemOpacity).toBe(30);
  });

  it('aplica preferências ao DOM mesmo sem ponte inline carregada', () => {
    const prefs = normalizeVisitorPreferences({
      emblemOpacity: 60,
      colorMode: 'light',
      fontScale: 'ampliado',
      reducedMotion: true,
      showStickyCta: false,
    });

    applyVisitorPreferencesToSite(prefs);

    expect(document.getElementById('hero-emblem')?.style.getPropertyValue('--emblem-op')).toBe('0.60');
    expect(document.documentElement.getAttribute('data-color-mode')).toBe('light');
    expect(document.documentElement.getAttribute('data-font-scale')).toBe('ampliado');
    expect(document.documentElement.getAttribute('data-motion')).toBe('reduced');
    expect(document.documentElement.getAttribute('data-hide-sticky')).toBe('1');
  });
});
