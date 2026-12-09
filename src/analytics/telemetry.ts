import {
  detectDeviceType,
  formatDayIso,
  formatVisitOriginLabel,
  isTrackedViewKey,
  normalizeTrafficSource,
  type BestTimeWindow,
  type ContactChannel,
  type PackageInterest,
  type PrePaintVisitMeta,
  type TrackedViewKey,
  type VisitEventType,
} from './metrics';
import {
  createContactMessage,
  createVisitRecord,
  testConnection,
  type CreateContactResult,
} from '../firebase/client';

export interface DirectContactOpenOptions {
  profession?: string;
  packageInterest?: PackageInterest;
  topic?: string;
  prefillMessage?: string;
  mode?: 'compose' | 'track';
  requireAuth?: boolean;
}

export interface ProjectRequestOpenOptions {
  profession?: string;
  packageInterest?: PackageInterest;
}

export type SettingsTabKey = 'referral' | 'pix' | 'preferences';

export interface SettingsOpenOptions {
  tab?: SettingsTabKey;
}

export interface SiteAnalyticsBridge {
  trackVisit: (profession: string, eventType?: VisitEventType) => void;
  submitContact: (input: {
    name: string;
    phone: string;
    email: string;
    message: string;
    profession: string;
    contactChannel?: ContactChannel;
    packageInterest?: PackageInterest;
    bestTime?: BestTimeWindow;
    topic?: string;
  }) => Promise<CreateContactResult>;
  openAdmin: () => void;
  openDirectContact: (options?: DirectContactOpenOptions) => void;
  openSettings?: (options?: SettingsOpenOptions) => void;
  openProjectRequest?: (options?: ProjectRequestOpenOptions) => void;
}

declare global {
  interface Window {
    __visitMeta?: PrePaintVisitMeta;
    __siteAnalytics?: SiteAnalyticsBridge;
    __openAdminModal?: () => void;
  }
}

export const ACTIVE_THREAD_STORAGE_KEY = 'demo_active_direct_thread';
const TRACKED_SESSION_KEY = 'demo_analytics_sid';
const BROWSER_ID_STORAGE_KEY = 'demo_analytics_browser_id';
const IGNORE_OWN_VISITS_STORAGE_KEY = 'demo_ignore_own_visits';
const ORIGIN_CTX_SESSION_KEY = 'demo_origin_ctx_v1';
const sentEventsInTab = new Set<string>();

export interface SavedThreadRef {
  token: string;
  protocol: string;
}

export interface ClientOriginMeta {
  ipAddress: string;
  originCity: string;
  originRegion: string;
  originCountry: string;
  originLabel: string;
}

const EMPTY_ORIGIN_META: ClientOriginMeta = {
  ipAddress: '',
  originCity: '',
  originRegion: '',
  originCountry: '',
  originLabel: '',
};

export function getOrCreateBrowserId(): string {
  try {
    const existing = window.localStorage.getItem(BROWSER_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) {
      return existing;
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const created = `brw_${rand}`;
    window.localStorage.setItem(BROWSER_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return '';
  }
}

export function isLocalTelemetryPaused(): boolean {
  try {
    return window.localStorage.getItem(IGNORE_OWN_VISITS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLocalTelemetryPaused(paused: boolean): void {
  try {
    if (paused) {
      window.localStorage.setItem(IGNORE_OWN_VISITS_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(IGNORE_OWN_VISITS_STORAGE_KEY);
    }
  } catch {
    // Ignore private browsing storage errors
  }
}

export async function fetchVisitorOriginMeta(): Promise<ClientOriginMeta> {
  try {
    const cachedRaw = window.sessionStorage.getItem(ORIGIN_CTX_SESSION_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as Partial<ClientOriginMeta>;
      if (typeof parsed.ipAddress === 'string') {
        const ipAddress = parsed.ipAddress.slice(0, 45);
        const originCity = typeof parsed.originCity === 'string' ? parsed.originCity.slice(0, 80) : '';
        const originRegion = typeof parsed.originRegion === 'string' ? parsed.originRegion.slice(0, 40) : '';
        const originCountry = typeof parsed.originCountry === 'string' ? parsed.originCountry.slice(0, 16) : '';
        const originLabel =
          typeof parsed.originLabel === 'string' && parsed.originLabel.trim()
            ? parsed.originLabel.trim().slice(0, 120)
            : formatVisitOriginLabel({ ipAddress, originCity, originRegion, originCountry });
        return {
          ipAddress,
          originCity,
          originRegion,
          originCountry,
          originLabel,
        };
      }
    }
  } catch {
    // Ignore sessionStorage read failures
  }

  if (typeof fetch !== 'function') {
    return EMPTY_ORIGIN_META;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), 2200) : null;
  try {
    const res = await fetch('/api/telemetry/context', {
      method: 'GET',
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!res.ok) {
      return EMPTY_ORIGIN_META;
    }
    const data = (await res.json()) as Partial<ClientOriginMeta>;
    const ipAddress = typeof data.ipAddress === 'string' ? data.ipAddress.slice(0, 45) : '';
    const originCity = typeof data.originCity === 'string' ? data.originCity.slice(0, 80) : '';
    const originRegion = typeof data.originRegion === 'string' ? data.originRegion.slice(0, 40) : '';
    const originCountry = typeof data.originCountry === 'string' ? data.originCountry.slice(0, 16) : '';
    const normalized: ClientOriginMeta = {
      ipAddress,
      originCity,
      originRegion,
      originCountry,
      originLabel:
        typeof data.originLabel === 'string' && data.originLabel.trim()
          ? data.originLabel.trim().slice(0, 120)
          : formatVisitOriginLabel({ ipAddress, originCity, originRegion, originCountry }),
    };
    try {
      window.sessionStorage.setItem(ORIGIN_CTX_SESSION_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage failures
    }
    return normalized;
  } catch {
    return EMPTY_ORIGIN_META;
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export function getSavedThreadRef(): SavedThreadRef | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_THREAD_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedThreadRef>;
    if (
      typeof parsed.token === 'string' &&
      parsed.token.length >= 24 &&
      typeof parsed.protocol === 'string'
    ) {
      return { token: parsed.token, protocol: parsed.protocol };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveActiveThreadRef(ref: SavedThreadRef | null): void {
  try {
    if (!ref) {
      window.localStorage.removeItem(ACTIVE_THREAD_STORAGE_KEY);
    } else {
      window.localStorage.setItem(ACTIVE_THREAD_STORAGE_KEY, JSON.stringify(ref));
    }
  } catch {
    // Ignore private browsing storage errors
  }
  window.dispatchEvent(new CustomEvent('site-direct-thread-updated', { detail: ref }));
}

function getOrCreateSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(TRACKED_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) {
      return existing;
    }
    const created = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(TRACKED_SESSION_KEY, created);
    return created;
  } catch {
    return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }
}

function getPrePaintMeta(): PrePaintVisitMeta {
  if (window.__visitMeta) {
    return window.__visitMeta;
  }
  return {
    search: window.location.search || '',
    referrer: document.referrer || '',
    initialHash: (window.location.hash || '').replace('#', '').toLowerCase(),
  };
}

export function initTelemetryBridge(
  onOpenAdmin: () => void,
  onOpenDirectContact: (options?: DirectContactOpenOptions) => void,
  onOpenSettings?: (options?: SettingsOpenOptions) => void,
  onOpenProjectRequest?: (options?: ProjectRequestOpenOptions) => void,
): void {
  void testConnection();

  const meta = getPrePaintMeta();
  const sourceInfo = normalizeTrafficSource(meta, window.location.hostname);
  const sessionId = getOrCreateSessionId();
  const browserId = getOrCreateBrowserId();
  const originContextPromise = fetchVisitorOriginMeta();

  const trackVisit = (professionRaw: string, eventType: VisitEventType = 'pageview') => {
    if (isLocalTelemetryPaused()) {
      return;
    }

    const profession: TrackedViewKey = isTrackedViewKey(professionRaw)
      ? professionRaw
      : 'advogado';
    const dedupeKey = `${sessionId}:${eventType}:${profession}`;
    if (sentEventsInTab.has(dedupeKey)) {
      return;
    }
    sentEventsInTab.add(dedupeKey);

    try {
      const storageKey = `demo_tracked_${dedupeKey}`;
      if (window.sessionStorage.getItem(storageKey) === '1') {
        return;
      }
      window.sessionStorage.setItem(storageKey, '1');
    } catch {
      // Ignore storage errors in private browsing
    }

    const deviceType = detectDeviceType(navigator.userAgent, window.innerWidth);
    const dayIso = formatDayIso(new Date());

    void originContextPromise
      .then((origin) =>
        createVisitRecord({
          dayIso,
          profession,
          eventType,
          deviceType,
          source: sourceInfo.source,
          utmMedium: sourceInfo.utmMedium,
          utmCampaign: sourceInfo.utmCampaign,
          rawReferrer: sourceInfo.rawReferrer,
          sessionId,
          ipAddress: origin.ipAddress,
          originCity: origin.originCity,
          originRegion: origin.originRegion,
          originCountry: origin.originCountry,
          browserId,
        }),
      )
      .catch(() => {
        // Ignore telemetry pipeline failures
      });
  };

  const submitContact: SiteAnalyticsBridge['submitContact'] = async (input) => {
    const profession: TrackedViewKey = isTrackedViewKey(input.profession)
      ? input.profession
      : 'advogado';
    const deviceType = detectDeviceType(navigator.userAgent, window.innerWidth);
    const result = await createContactMessage({
      name: input.name,
      phone: input.phone,
      email: input.email,
      message: input.message,
      profession,
      source: sourceInfo.source,
      deviceType,
      contactChannel: input.contactChannel,
      packageInterest: input.packageInterest,
      bestTime: input.bestTime,
      topic: input.topic,
    });
    if (result.ok && result.threadToken) {
      saveActiveThreadRef({ token: result.threadToken, protocol: result.protocol });
    }
    return result;
  };

  window.__siteAnalytics = {
    trackVisit,
    submitContact,
    openAdmin: onOpenAdmin,
    openDirectContact: onOpenDirectContact,
    openSettings: onOpenSettings,
    openProjectRequest: onOpenProjectRequest,
  };
  window.__openAdminModal = onOpenAdmin;

  const isGated = document.documentElement.classList.contains('is-gated');
  const hash = (window.location.hash || '').replace('#', '').toLowerCase();
  if (hash !== 'admin') {
    const activeTheme = document.documentElement.getAttribute('data-theme') || 'advogado';
    trackVisit(isGated ? 'welcome-gate' : activeTheme, 'pageview');
  }
}
