import {
  detectDeviceType,
  formatDayIso,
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
  mode?: 'compose' | 'track';
  requireAuth?: boolean;
}

export interface ProjectRequestOpenOptions {
  profession?: string;
  packageInterest?: PackageInterest;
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
  openSettings?: () => void;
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
const sentEventsInTab = new Set<string>();

export interface SavedThreadRef {
  token: string;
  protocol: string;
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
  onOpenSettings?: () => void,
  onOpenProjectRequest?: (options?: ProjectRequestOpenOptions) => void,
): void {
  void testConnection();

  const meta = getPrePaintMeta();
  const sourceInfo = normalizeTrafficSource(meta, window.location.hostname);
  const sessionId = getOrCreateSessionId();

  const trackVisit = (professionRaw: string, eventType: VisitEventType = 'pageview') => {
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

    void createVisitRecord({
      dayIso,
      profession,
      eventType,
      deviceType,
      source: sourceInfo.source,
      utmMedium: sourceInfo.utmMedium,
      utmCampaign: sourceInfo.utmCampaign,
      rawReferrer: sourceInfo.rawReferrer,
      sessionId,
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
