import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_TELEMETRY_EXCLUSIONS,
  isTrackedViewKey,
  sanitizeText,
  type DeviceType,
  type TelemetryExclusionConfig,
  type TrackedViewKey,
  type VisitEventType,
  type VisitRecord,
} from '../analytics/metrics';
import { auth, db, handleFirestoreError, OperationType, tsToMs } from './app';

export interface CreateVisitPayload {
  dayIso: string;
  profession: TrackedViewKey;
  eventType: VisitEventType;
  deviceType: DeviceType;
  source: string;
  utmMedium: string;
  utmCampaign: string;
  rawReferrer: string;
  sessionId: string;
  ipAddress?: string;
  originCity?: string;
  originRegion?: string;
  originCountry?: string;
  browserId?: string;
}

export async function createVisitRecord(payload: CreateVisitPayload): Promise<void> {
  const path = 'visitas_pagina';
  const safeDayIso = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(payload.dayIso)
    ? payload.dayIso
    : new Date().toISOString().slice(0, 10);
  const safeProfession: TrackedViewKey = isTrackedViewKey(payload.profession)
    ? payload.profession
    : 'advogado';
  const safeEventType: VisitEventType =
    payload.eventType === 'profession_select' ? 'profession_select' : 'pageview';
  const safeDeviceType: DeviceType = payload.deviceType === 'mobile' ? 'mobile' : 'desktop';
  const safeSessionId = payload.sessionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const safeSession = safeSessionId.length >= 6 ? safeSessionId : `sess_${Date.now()}`;
  const safeIp = sanitizeText(payload.ipAddress || '', 45);
  const safeCity = sanitizeText(payload.originCity || '', 80);
  const safeRegion = sanitizeText(payload.originRegion || '', 40);
  const safeCountry = sanitizeText(payload.originCountry || '', 16).toUpperCase();
  const safeBrowserId = (payload.browserId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);

  const baseFields = {
    createdAt: serverTimestamp(),
    dayIso: safeDayIso,
    profession: safeProfession,
    eventType: safeEventType,
    deviceType: safeDeviceType,
    source: sanitizeText(payload.source || 'direto', 64) || 'direto',
    utmMedium: sanitizeText(payload.utmMedium || '', 64),
    utmCampaign: sanitizeText(payload.utmCampaign || '', 80),
    rawReferrer: sanitizeText(payload.rawReferrer || '', 200),
    sessionId: safeSession,
  };

  try {
    await addDoc(collection(db, path), {
      ...baseFields,
      ipAddress: safeIp,
      originCity: safeCity,
      originRegion: safeRegion,
      originCountry: safeCountry,
      browserId: safeBrowserId,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('permission')) {
      try {
        await addDoc(collection(db, path), baseFields);
        return;
      } catch (fallbackErr) {
        console.warn(
          'Visit telemetry skipped:',
          fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr),
        );
        return;
      }
    }
    console.warn('Visit telemetry skipped:', error instanceof Error ? error.message : String(error));
  }
}

export async function fetchDashboardVisits(maxRows = 1500): Promise<VisitRecord[]> {
  const path = 'visitas_pagina';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxRows));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        createdAtMs: tsToMs(d.createdAt),
        dayIso: String(d.dayIso || ''),
        profession: isTrackedViewKey(String(d.profession || ''))
          ? (d.profession as TrackedViewKey)
          : 'advogado',
        eventType: d.eventType === 'profession_select' ? 'profession_select' : 'pageview',
        deviceType: d.deviceType === 'mobile' ? 'mobile' : 'desktop',
        source: String(d.source || 'direto'),
        utmMedium: String(d.utmMedium || ''),
        utmCampaign: String(d.utmCampaign || ''),
        rawReferrer: String(d.rawReferrer || ''),
        sessionId: String(d.sessionId || ''),
        ipAddress: typeof d.ipAddress === 'string' ? d.ipAddress : '',
        originCity: typeof d.originCity === 'string' ? d.originCity : '',
        originRegion: typeof d.originRegion === 'string' ? d.originRegion : '',
        originCountry: typeof d.originCountry === 'string' ? d.originCountry : '',
        browserId: typeof d.browserId === 'string' ? d.browserId : '',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

const LOCAL_EXCLUSIONS_KEY = 'demo_admin_exclusions_v1';

function readLocalTelemetryExclusions(): TelemetryExclusionConfig {
  try {
    const raw = window.localStorage.getItem(LOCAL_EXCLUSIONS_KEY);
    if (!raw) return DEFAULT_TELEMETRY_EXCLUSIONS;
    const d = JSON.parse(raw) as Partial<TelemetryExclusionConfig>;
    return {
      excludedIps: Array.isArray(d.excludedIps)
        ? d.excludedIps.filter((s): s is string => typeof s === 'string').slice(0, 30)
        : [],
      excludedBrowserIds: Array.isArray(d.excludedBrowserIds)
        ? d.excludedBrowserIds.filter((s): s is string => typeof s === 'string').slice(0, 30)
        : [],
      updatedAtMs: typeof d.updatedAtMs === 'number' ? d.updatedAtMs : 0,
      updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : '',
    };
  } catch {
    return DEFAULT_TELEMETRY_EXCLUSIONS;
  }
}

function writeLocalTelemetryExclusions(cfg: TelemetryExclusionConfig): void {
  try {
    window.localStorage.setItem(LOCAL_EXCLUSIONS_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage failures
  }
}

export function subscribeTelemetryExclusions(
  onData: (config: TelemetryExclusionConfig, meta?: { rulesPending?: boolean }) => void,
): Unsubscribe {
  onData(readLocalTelemetryExclusions());

  return onSnapshot(
    doc(db, 'filtros_telemetria', 'global'),
    (snap) => {
      if (!snap.exists()) {
        const local = readLocalTelemetryExclusions();
        onData(local, { rulesPending: false });
        return;
      }
      const d = snap.data();
      const ips = Array.isArray(d.excludedIps)
        ? d.excludedIps
            .filter((item): item is string => typeof item === 'string')
            .map((s) => sanitizeText(s, 45))
            .filter((s) => s.length >= 3)
            .slice(0, 30)
        : [];
      const browsers = Array.isArray(d.excludedBrowserIds)
        ? d.excludedBrowserIds
            .filter((item): item is string => typeof item === 'string')
            .map((s) => s.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64))
            .filter((s) => s.length >= 6)
            .slice(0, 30)
        : [];
      const resolved: TelemetryExclusionConfig = {
        excludedIps: Array.from(new Set(ips)),
        excludedBrowserIds: Array.from(new Set(browsers)),
        updatedAtMs: tsToMs(d.updatedAt),
        updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : '',
      };
      writeLocalTelemetryExclusions(resolved);
      onData(resolved, { rulesPending: false });
    },
    (error) => {
      const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
      const rulesPending = msg.includes('permission') || msg.includes('insufficient');
      onData(readLocalTelemetryExclusions(), { rulesPending });
    },
  );
}

export async function saveTelemetryExclusions(input: {
  excludedIps: string[];
  excludedBrowserIds: string[];
}): Promise<{ syncedToFirestore: boolean; rulesPending: boolean }> {
  const currentEmail = auth.currentUser?.email?.trim().toLowerCase() || 'admin';
  const path = 'filtros_telemetria/global';
  const cleanIps = Array.from(
    new Set(
      input.excludedIps
        .map((s) => sanitizeText(s, 45))
        .filter((s) => s.length >= 3),
    ),
  ).slice(0, 30);
  const cleanBrowsers = Array.from(
    new Set(
      input.excludedBrowserIds
        .map((s) => s.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64))
        .filter((s) => s.length >= 6),
    ),
  ).slice(0, 30);

  const localCfg: TelemetryExclusionConfig = {
    excludedIps: cleanIps,
    excludedBrowserIds: cleanBrowsers,
    updatedAtMs: Date.now(),
    updatedBy: sanitizeText(currentEmail, 128),
  };
  writeLocalTelemetryExclusions(localCfg);

  try {
    await setDoc(doc(db, 'filtros_telemetria', 'global'), {
      excludedIps: cleanIps,
      excludedBrowserIds: cleanBrowsers,
      updatedBy: sanitizeText(currentEmail, 128),
      updatedAt: serverTimestamp(),
    });
    return { syncedToFirestore: true, rulesPending: false };
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (msg.includes('permission') || msg.includes('insufficient')) {
      return { syncedToFirestore: false, rulesPending: true };
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteVisitRecordsByIds(visitIds: string[]): Promise<number> {
  const uniqueIds = Array.from(
    new Set(visitIds.filter((id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id))),
  );
  if (uniqueIds.length === 0) return 0;

  let deleted = 0;
  try {
    for (let i = 0; i < uniqueIds.length; i += 400) {
      const chunk = uniqueIds.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const visitId of chunk) {
        batch.delete(doc(db, 'visitas_pagina', visitId));
      }
      await batch.commit();
      deleted += chunk.length;
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'visitas_pagina');
  }
}
