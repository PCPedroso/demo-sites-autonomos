import { VALID_PROFESSIONS, type ProfessionKey } from '../analytics/metrics';

export type HeroFxMode = 'hibrido' | 'constelacao' | 'grade3d' | 'aurora';
export type FontScaleMode = 'normal' | 'confortavel' | 'ampliado';
export type ColorModePreference = 'dark' | 'light';
export type DefaultProfessionChoice = 'ask' | ProfessionKey;

export interface VisitorPreferences {
  emblemOpacity: number;
  colorMode: ColorModePreference;
  heroFxMode: HeroFxMode;
  fontScale: FontScaleMode;
  reducedMotion: boolean;
  showStickyCta: boolean;
  defaultProfession: DefaultProfessionChoice;
  autofillContact: boolean;
  updatedAtMs: number;
}

export interface SitePrefsBridge {
  setEmblemOpacity?: (pct: number) => void;
  setColorMode?: (mode: ColorModePreference) => void;
  getColorMode?: () => ColorModePreference;
  setHeroFxMode?: (mode: HeroFxMode) => void;
  getHeroFxMode?: () => HeroFxMode;
  setFontScale?: (scale: FontScaleMode) => void;
  setReducedMotion?: (reduced: boolean) => void;
  setShowStickyCta?: (show: boolean) => void;
  setDefaultProfession?: (prof: DefaultProfessionChoice) => void;
  openWelcomeGate?: () => void;
  setVisitorAuthBadge?: (loggedIn: boolean, label?: string) => void;
  setAdminAccess?: (isAdmin: boolean) => void;
  setCommercialConfig?: (cfg: {
    deliveryEstimate?: string;
    maintenanceSingleRef?: string;
    maintenanceMonthlyRef?: string;
  }) => void;
}

declare global {
  interface Window {
    __sitePrefs?: SitePrefsBridge;
  }
}

export const HERO_FX_LABELS: Record<HeroFxMode, string> = {
  hibrido: 'Híbrido',
  constelacao: 'Constelação',
  grade3d: 'Grade 3D',
  aurora: 'Aurora',
};

export const FONT_SCALE_LABELS: Record<FontScaleMode, string> = {
  normal: 'Padrão (100%)',
  confortavel: 'Confortável (+6%)',
  ampliado: 'Ampliado (+12%)',
};

export const DEFAULT_EMBLEM_OPACITY = 50;

export const DEFAULT_VISITOR_PREFERENCES: VisitorPreferences = {
  emblemOpacity: DEFAULT_EMBLEM_OPACITY,
  colorMode: 'dark',
  heroFxMode: 'hibrido',
  fontScale: 'normal',
  reducedMotion: false,
  showStickyCta: true,
  defaultProfession: 'ask',
  autofillContact: true,
  updatedAtMs: 0,
};

const STORAGE_PREFIX = 'demo_visitor_prefs_v1_';

function isHeroFxMode(val: unknown): val is HeroFxMode {
  return val === 'hibrido' || val === 'constelacao' || val === 'grade3d' || val === 'aurora';
}

function isFontScaleMode(val: unknown): val is FontScaleMode {
  return val === 'normal' || val === 'confortavel' || val === 'ampliado';
}

function isDefaultProfessionChoice(val: unknown): val is DefaultProfessionChoice {
  return (
    val === 'ask' ||
    (typeof val === 'string' && (VALID_PROFESSIONS as readonly string[]).includes(val))
  );
}

export function clampEmblemOpacity(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_EMBLEM_OPACITY;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function getStorageKeyForVisitor(uid: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'anon';
  return `${STORAGE_PREFIX}${safeUid}`;
}

export function getActiveSiteColorMode(): ColorModePreference {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-color-mode');
    if (attr === 'light' || attr === 'dark') return attr;
  }
  return DEFAULT_VISITOR_PREFERENCES.colorMode;
}

export function normalizeVisitorPreferences(
  raw: unknown,
  fallbackColorMode: ColorModePreference = getActiveSiteColorMode(),
): VisitorPreferences {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const colorMode: ColorModePreference =
    obj.colorMode === 'light' || obj.colorMode === 'dark' ? obj.colorMode : fallbackColorMode;

  return {
    emblemOpacity:
      obj.emblemOpacity === undefined
        ? DEFAULT_VISITOR_PREFERENCES.emblemOpacity
        : clampEmblemOpacity(obj.emblemOpacity),
    colorMode,
    heroFxMode: isHeroFxMode(obj.heroFxMode)
      ? obj.heroFxMode
      : DEFAULT_VISITOR_PREFERENCES.heroFxMode,
    fontScale: isFontScaleMode(obj.fontScale)
      ? obj.fontScale
      : DEFAULT_VISITOR_PREFERENCES.fontScale,
    reducedMotion:
      typeof obj.reducedMotion === 'boolean'
        ? obj.reducedMotion
        : DEFAULT_VISITOR_PREFERENCES.reducedMotion,
    showStickyCta:
      typeof obj.showStickyCta === 'boolean'
        ? obj.showStickyCta
        : DEFAULT_VISITOR_PREFERENCES.showStickyCta,
    defaultProfession: isDefaultProfessionChoice(obj.defaultProfession)
      ? obj.defaultProfession
      : DEFAULT_VISITOR_PREFERENCES.defaultProfession,
    autofillContact:
      typeof obj.autofillContact === 'boolean'
        ? obj.autofillContact
        : DEFAULT_VISITOR_PREFERENCES.autofillContact,
    updatedAtMs:
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? obj.updatedAtMs
        : 0,
  };
}

export function loadVisitorPreferences(uid: string): VisitorPreferences {
  const fallbackColor = getActiveSiteColorMode();
  if (!uid) return normalizeVisitorPreferences(null, fallbackColor);
  try {
    const raw = window.localStorage.getItem(getStorageKeyForVisitor(uid));
    if (!raw) {
      return normalizeVisitorPreferences(null, fallbackColor);
    }
    return normalizeVisitorPreferences(JSON.parse(raw), fallbackColor);
  } catch {
    return normalizeVisitorPreferences(null, fallbackColor);
  }
}

export function saveVisitorPreferences(
  uid: string,
  prefs: VisitorPreferences,
): VisitorPreferences {
  const normalized: VisitorPreferences = {
    ...normalizeVisitorPreferences(prefs),
    updatedAtMs: Date.now(),
  };
  if (uid) {
    try {
      window.localStorage.setItem(getStorageKeyForVisitor(uid), JSON.stringify(normalized));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }
  return normalized;
}

export function clearVisitorPreferences(uid: string): void {
  if (!uid) return;
  try {
    window.localStorage.removeItem(getStorageKeyForVisitor(uid));
  } catch {
    // Ignore storage errors
  }
}

export function applyVisitorPreferencesToSite(
  prefs: VisitorPreferences,
  options: { applyProfession?: boolean; syncColor?: boolean } = {},
): void {
  if (typeof document === 'undefined') return;
  const bridge = window.__sitePrefs;

  if (bridge?.setEmblemOpacity) {
    bridge.setEmblemOpacity(prefs.emblemOpacity);
  } else {
    const emblem = document.getElementById('hero-emblem');
    if (emblem) {
      emblem.style.setProperty('--emblem-op', (clampEmblemOpacity(prefs.emblemOpacity) / 100).toFixed(2));
    }
  }

  if (options.syncColor !== false) {
    if (bridge?.setColorMode) {
      if (bridge.getColorMode?.() !== prefs.colorMode) {
        bridge.setColorMode(prefs.colorMode);
      }
    } else {
      document.documentElement.setAttribute('data-color-mode', prefs.colorMode);
    }
  }

  if (bridge?.setHeroFxMode) {
    if (bridge.getHeroFxMode?.() !== prefs.heroFxMode) {
      bridge.setHeroFxMode(prefs.heroFxMode);
    }
  }

  if (bridge?.setFontScale) {
    bridge.setFontScale(prefs.fontScale);
  } else if (prefs.fontScale === 'confortavel' || prefs.fontScale === 'ampliado') {
    document.documentElement.setAttribute('data-font-scale', prefs.fontScale);
  } else {
    document.documentElement.removeAttribute('data-font-scale');
  }

  if (bridge?.setReducedMotion) {
    bridge.setReducedMotion(prefs.reducedMotion);
  } else if (prefs.reducedMotion) {
    document.documentElement.setAttribute('data-motion', 'reduced');
  } else {
    document.documentElement.removeAttribute('data-motion');
  }

  if (bridge?.setShowStickyCta) {
    bridge.setShowStickyCta(prefs.showStickyCta);
  } else if (!prefs.showStickyCta) {
    document.documentElement.setAttribute('data-hide-sticky', '1');
  } else {
    document.documentElement.removeAttribute('data-hide-sticky');
  }

  if (options.applyProfession && bridge?.setDefaultProfession) {
    bridge.setDefaultProfession(prefs.defaultProfession);
  }
}

export function syncVisitorAuthBadge(loggedIn: boolean, label?: string): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-visitor-logged-in', loggedIn ? 'true' : 'false');
  if (window.__sitePrefs?.setVisitorAuthBadge) {
    window.__sitePrefs.setVisitorAuthBadge(loggedIn, label);
    return;
  }
  const btn = document.getElementById('visitor-settings-btn');
  if (btn) {
    btn.setAttribute('data-logged-in', loggedIn ? 'true' : 'false');
  }
  const desktopSettingsStatus = document.getElementById('desktop-settings-status');
  if (desktopSettingsStatus) {
    desktopSettingsStatus.textContent = loggedIn ? 'Conectada' : 'Ajustar';
  }
  const desktopProfBtn = document.getElementById('desktop-prof-btn');
  if (desktopProfBtn) {
    desktopProfBtn.setAttribute('data-logged-in', loggedIn ? 'true' : 'false');
  }
  const menuBtn = document.getElementById('menu-toggle');
  if (menuBtn) {
    menuBtn.setAttribute('data-logged-in', loggedIn ? 'true' : 'false');
  }
  const scheduleBtn = document.getElementById('header-schedule-btn');
  if (scheduleBtn) {
    scheduleBtn.setAttribute('data-logged-in', loggedIn ? 'true' : 'false');
    scheduleBtn.setAttribute(
      'title',
      loggedIn ? 'Agendar' : 'Agendar (requer login com Google)',
    );
    scheduleBtn.setAttribute(
      'aria-label',
      loggedIn ? 'Agendar' : 'Agendar (entre com sua conta Google)',
    );
  }
  const desktopScheduleStatus = document.getElementById('desktop-schedule-status');
  if (desktopScheduleStatus) {
    desktopScheduleStatus.textContent = loggedIn ? 'Marcar horário' : 'Requer Google';
  }
  const mobileSettingsBtn = document.getElementById('mobile-settings-btn');
  if (mobileSettingsBtn) {
    mobileSettingsBtn.setAttribute('data-logged-in', loggedIn ? 'true' : 'false');
  }
  const mobileSettingsStatus = document.getElementById('mobile-settings-status');
  if (mobileSettingsStatus) {
    mobileSettingsStatus.textContent = loggedIn ? 'Conectada' : 'Ajustar';
  }
  const mobileScheduleBtn = document.getElementById('mobile-schedule-btn');
  if (mobileScheduleBtn) {
    mobileScheduleBtn.setAttribute('data-logged-in', loggedIn ? 'true' : 'false');
  }
  const mobileScheduleStatus = document.getElementById('mobile-schedule-status');
  if (mobileScheduleStatus) {
    mobileScheduleStatus.textContent = loggedIn ? 'Marcar horário' : 'Requer Google';
  }
}

export function syncAdminAccessBadge(isAdmin: boolean): void {
  if (typeof document === 'undefined') return;
  if (window.__sitePrefs?.setAdminAccess) {
    window.__sitePrefs.setAdminAccess(isAdmin);
    return;
  }
  for (const id of ['admin-entry-btn', 'mobile-admin-btn']) {
    const adminBtn = document.getElementById(id);
    if (!adminBtn) continue;
    if (isAdmin) {
      adminBtn.removeAttribute('hidden');
      adminBtn.setAttribute('data-admin', 'true');
    } else {
      adminBtn.setAttribute('hidden', '');
      adminBtn.setAttribute('data-admin', 'false');
    }
  }
}
