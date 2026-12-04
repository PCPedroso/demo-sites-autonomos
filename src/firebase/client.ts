import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  collection,
  query,
  orderBy,
  where,
  limit,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  DEFAULT_CONTACT_PUBLIC_CONFIG,
  DEFAULT_TELEMETRY_EXCLUSIONS,
  isTrackedViewKey,
  PROFESSION_LABELS,
  sanitizeText,
  type AuthorizedAdminRecord,
  type BestTimeWindow,
  type ContactChannel,
  type ContactPublicConfig,
  type ContactRecord,
  type ContactStatus,
  type DeviceType,
  type DirectThreadRecord,
  type PackageInterest,
  type TelemetryExclusionConfig,
  type ThreadMessageItem,
  type TrackedViewKey,
  type VisitEventType,
  type VisitRecord,
} from '../analytics/metrics';
import {
  getEffectiveProfessionLabel,
  sanitizeProjectBriefing,
  sanitizeShareToken,
  sanitizeStagingSlug,
  type ProjectBriefing,
  type ProjectBriefingInput,
  type StagingShareLinkRecord,
} from '../projects/projectBriefing';

export const BOOTSTRAPPED_ADMIN_EMAILS = [
  'pclpmarketing@gmail.com',
  'pclpedroso@gmail.com',
] as const;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const app: FirebaseApp = initializeApp(firebaseConfig);
export const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth: Auth = getAuth(app);

let connectionChecked = false;
export async function testConnection(): Promise<void> {
  if (connectionChecked) return;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isBootstrappedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (BOOTSTRAPPED_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export function formatGoogleSignInError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const msg = error instanceof Error ? error.message : String(error);
  const combined = `${code} ${msg}`;

  if (combined.includes('popup-closed-by-user')) {
    return 'A janela de login do Google foi fechada antes de concluir.';
  }
  if (combined.includes('popup-blocked')) {
    return 'O navegador bloqueou a janela de login. Permita popups e tente novamente.';
  }
  if (combined.includes('unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'este domínio';
    return `Domínio não autorizado no Firebase Auth (${host}). Adicione-o em Authentication → Settings → Authorized domains.`;
  }
  if (combined.includes('operation-not-allowed')) {
    return 'O provedor Google não está ativado no Firebase Authentication deste projeto.';
  }
  if (combined.includes('network-request-failed')) {
    return 'Falha de rede ao conectar com o Google/Firebase. Verifique sua conexão e tente novamente.';
  }
  if (code) {
    return `Não foi possível conectar com a conta Google agora (${code}). Tente novamente.`;
  }
  return 'Não foi possível conectar com a conta Google agora. Tente novamente.';
}

export async function signOutAdmin(): Promise<void> {
  await signOut(auth);
}

export const signOutVisitor = signOutAdmin;

export function subscribeAuthState(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function getCurrentIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

export async function verifyAdminAuthorization(user: User | null): Promise<boolean> {
  if (!user || !user.email || !user.emailVerified) return false;
  const emailLower = user.email.trim().toLowerCase();
  if (isBootstrappedAdminEmail(emailLower)) {
    return true;
  }
  const path = `admins_autorizados/${emailLower}`;
  try {
    const snap = await getDoc(doc(db, 'admins_autorizados', emailLower));
    if (!snap.exists()) return false;
    const data = snap.data();
    return Boolean(data && data.active === true);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission')) {
      return false;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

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

function generateProtocolCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ATD-${suffix}`;
}

function generateThreadToken(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let token = 'thr_';
  for (let i = 0; i < 28; i += 1) {
    token += chars[Math.floor(Math.random() * chars.length)];
  }
  return token;
}

export interface CreateContactPayload {
  name: string;
  phone: string;
  email: string;
  message: string;
  profession: TrackedViewKey;
  source: string;
  deviceType: DeviceType;
  contactChannel?: ContactChannel;
  packageInterest?: PackageInterest;
  bestTime?: BestTimeWindow;
  topic?: string;
}

export interface CreateContactResult {
  ok: boolean;
  protocol: string;
  threadToken: string;
}

function triggerBackgroundServerAlert(input: {
  protocol: string;
  name: string;
  phone: string;
  email: string;
  profession: string;
  topic: string;
  preferredChannel: string;
  bestTime: string;
  message: string;
  isFollowUp: boolean;
}) {
  if (typeof fetch !== 'function') return;
  void fetch('/api/alerts/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }).catch(() => {
    // Background notification is best-effort and must never fail the user's contact submission
  });
}

export async function createContactMessage(
  payload: CreateContactPayload,
): Promise<CreateContactResult> {
  const path = 'mensagens_contato';
  const safeName = sanitizeText(payload.name, 120);
  const safePhone = sanitizeText(payload.phone, 40);
  if (safeName.length < 2 || safePhone.length < 6) {
    return { ok: false, protocol: '', threadToken: '' };
  }

  const safeEmail = sanitizeText(payload.email || '', 140);
  const safeMessage = sanitizeText(payload.message || '', 1500);
  const safeProfession: TrackedViewKey = isTrackedViewKey(payload.profession)
    ? payload.profession
    : 'advogado';
  const safeSource = sanitizeText(payload.source || 'direto', 64) || 'direto';
  const safeDevice: DeviceType = payload.deviceType === 'mobile' ? 'mobile' : 'desktop';
  const contactChannel: ContactChannel =
    payload.contactChannel === 'ligacao' || payload.contactChannel === 'email'
      ? payload.contactChannel
      : 'chat_site';
  const packageInterest: PackageInterest =
    payload.packageInterest === 'essencial' ||
    payload.packageInterest === 'profissional' ||
    payload.packageInterest === 'completo'
      ? payload.packageInterest
      : 'nao_definido';
  const bestTime: BestTimeWindow =
    payload.bestTime === 'manha' || payload.bestTime === 'tarde' || payload.bestTime === 'noite'
      ? payload.bestTime
      : 'qualquer';

  const protocol = generateProtocolCode();
  const threadToken = generateThreadToken();
  const visitorAlias = sanitizeText(safeName.split(' ')[0] || safeName, 40) || 'Visitante';
  const topicText = sanitizeText(
    payload.topic || `Contato · ${PROFESSION_LABELS[safeProfession] || safeProfession}`,
    80,
  );
  const initialThreadText =
    safeMessage.slice(0, 1000) ||
    `Solicitou atendimento (${topicText}) — retorno preferido: ${contactChannel}.`;

  try {
    await addDoc(collection(db, path), {
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      name: safeName,
      phone: safePhone,
      email: safeEmail,
      message: safeMessage,
      profession: safeProfession,
      source: safeSource,
      deviceType: safeDevice,
      protocol,
      threadToken,
      contactChannel,
      packageInterest,
      bestTime,
      status: 'novo',
      adminNote: '',
    });

    await setDoc(doc(db, 'atendimentos', threadToken), {
      protocol,
      visitorAlias,
      profession: safeProfession,
      topic: topicText,
      status: 'novo',
      messages: [
        {
          sender: 'visitante',
          text: initialThreadText,
          at: new Date().toISOString(),
        },
      ],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    triggerBackgroundServerAlert({
      protocol,
      name: safeName,
      phone: safePhone,
      email: safeEmail,
      profession: PROFESSION_LABELS[safeProfession] || safeProfession,
      topic: topicText,
      preferredChannel: contactChannel,
      bestTime,
      message: initialThreadText,
      isFollowUp: false,
    });

    return { ok: true, protocol, threadToken };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function tsToMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function parseThreadMessages(raw: unknown): ThreadMessageItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ThreadMessageItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const sender = obj.sender === 'equipe' ? 'equipe' : 'visitante';
    const text = typeof obj.text === 'string' ? obj.text : '';
    const at = typeof obj.at === 'string' ? obj.at : new Date().toISOString();
    if (text) items.push({ sender, text, at });
  }
  return items;
}

function normalizeStatus(raw: unknown): ContactStatus {
  const s = String(raw || 'novo');
  if (s === 'em_atendimento' || s === 'respondido' || s === 'arquivado') return s;
  return 'novo';
}

export function subscribeDirectThread(
  threadToken: string,
  onData: (thread: DirectThreadRecord | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `atendimentos/${threadToken}`;
  return onSnapshot(
    doc(db, 'atendimentos', threadToken),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        token: snap.id,
        protocol: String(d.protocol || ''),
        visitorAlias: String(d.visitorAlias || 'Visitante'),
        profession: isTrackedViewKey(String(d.profession || ''))
          ? (d.profession as TrackedViewKey)
          : 'advogado',
        topic: String(d.topic || ''),
        status: normalizeStatus(d.status),
        messages: parseThreadMessages(d.messages),
        createdAtMs: tsToMs(d.createdAt),
        updatedAtMs: tsToMs(d.updatedAt),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    },
  );
}

export async function appendThreadReply(
  threadToken: string,
  sender: 'visitante' | 'equipe',
  textRaw: string,
  nextStatus?: ContactStatus,
): Promise<void> {
  const cleanText = sanitizeText(textRaw, 1000);
  if (!cleanText) {
    throw new Error('Digite uma mensagem antes de enviar.');
  }
  const path = `atendimentos/${threadToken}`;
  try {
    const snap = await getDoc(doc(db, 'atendimentos', threadToken));
    if (!snap.exists()) {
      throw new Error('Atendimento não encontrado.');
    }
    const existingData = snap.data();
    const existingMessages = parseThreadMessages(existingData.messages);
    if (existingMessages.length >= 25) {
      throw new Error('Limite de mensagens deste protocolo atingido. Envie um novo contato.');
    }
    const nextMessages = [
      ...existingMessages,
      {
        sender,
        text: cleanText,
        at: new Date().toISOString(),
      },
    ];
    const resolvedStatus: ContactStatus =
      sender === 'visitante' ? 'novo' : nextStatus || 'respondido';

    await updateDoc(doc(db, 'atendimentos', threadToken), {
      messages: nextMessages,
      status: resolvedStatus,
      updatedAt: serverTimestamp(),
    });

    if (sender === 'visitante') {
      triggerBackgroundServerAlert({
        protocol: String(existingData.protocol || 'ATD'),
        name: String(existingData.visitorAlias || 'Visitante'),
        phone: '',
        email: '',
        profession:
          PROFESSION_LABELS[
            isTrackedViewKey(String(existingData.profession || ''))
              ? (existingData.profession as TrackedViewKey)
              : 'advogado'
          ] || String(existingData.profession || ''),
        topic: String(existingData.topic || 'Continuação de conversa'),
        preferredChannel: 'chat_site',
        bestTime: 'qualquer',
        message: cleanText,
        isFollowUp: true,
      });
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function sanitizeWithBounds(
  raw: string,
  minLen: number,
  maxLen: number,
  fallback: string,
): string {
  const cleaned = sanitizeText(raw, maxLen);
  return cleaned.length >= minLen ? cleaned : fallback;
}

export function subscribeContactPublicConfig(
  onData: (config: ContactPublicConfig) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'config_atendimento', 'publico'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_CONTACT_PUBLIC_CONFIG);
        return;
      }
      const d = snap.data();
      onData({
        responseSla: String(d.responseSla || DEFAULT_CONTACT_PUBLIC_CONFIG.responseSla),
        welcomeHeadline: String(
          d.welcomeHeadline || DEFAULT_CONTACT_PUBLIC_CONFIG.welcomeHeadline,
        ),
        welcomeDescription: String(
          d.welcomeDescription || DEFAULT_CONTACT_PUBLIC_CONFIG.welcomeDescription,
        ),
        serviceHours: String(d.serviceHours || DEFAULT_CONTACT_PUBLIC_CONFIG.serviceHours),
        directContactEnabled:
          typeof d.directContactEnabled === 'boolean' ? d.directContactEnabled : true,
        deliveryEstimate: String(
          d.deliveryEstimate || DEFAULT_CONTACT_PUBLIC_CONFIG.deliveryEstimate,
        ),
        maintenanceSingleRef: String(
          d.maintenanceSingleRef || DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceSingleRef,
        ),
        maintenanceMonthlyRef: String(
          d.maintenanceMonthlyRef || DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceMonthlyRef,
        ),
        updatedAtMs: tsToMs(d.updatedAt),
      });
    },
    () => {
      onData(DEFAULT_CONTACT_PUBLIC_CONFIG);
    },
  );
}

export async function saveContactPublicConfig(
  input: Omit<ContactPublicConfig, 'updatedAtMs'>,
): Promise<void> {
  const path = 'config_atendimento/publico';
  try {
    await setDoc(doc(db, 'config_atendimento', 'publico'), {
      responseSla: sanitizeWithBounds(
        input.responseSla,
        4,
        100,
        DEFAULT_CONTACT_PUBLIC_CONFIG.responseSla,
      ),
      welcomeHeadline: sanitizeWithBounds(
        input.welcomeHeadline,
        4,
        120,
        DEFAULT_CONTACT_PUBLIC_CONFIG.welcomeHeadline,
      ),
      welcomeDescription: sanitizeWithBounds(
        input.welcomeDescription,
        4,
        240,
        DEFAULT_CONTACT_PUBLIC_CONFIG.welcomeDescription,
      ),
      serviceHours: sanitizeWithBounds(
        input.serviceHours,
        4,
        120,
        DEFAULT_CONTACT_PUBLIC_CONFIG.serviceHours,
      ),
      directContactEnabled: Boolean(input.directContactEnabled),
      deliveryEstimate: sanitizeWithBounds(
        input.deliveryEstimate,
        4,
        140,
        DEFAULT_CONTACT_PUBLIC_CONFIG.deliveryEstimate,
      ),
      maintenanceSingleRef: sanitizeWithBounds(
        input.maintenanceSingleRef,
        4,
        140,
        DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceSingleRef,
      ),
      maintenanceMonthlyRef: sanitizeWithBounds(
        input.maintenanceMonthlyRef,
        4,
        140,
        DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceMonthlyRef,
      ),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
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

export function subscribeContactMessages(
  onData: (messages: ContactRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = 'mensagens_contato';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(300));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: ContactRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const chRaw = String(d.contactChannel || 'chat_site');
        const contactChannel: ContactChannel =
          chRaw === 'ligacao' || chRaw === 'email' ? chRaw : 'chat_site';
        const pkgRaw = String(d.packageInterest || 'nao_definido');
        const packageInterest: PackageInterest =
          pkgRaw === 'essencial' || pkgRaw === 'profissional' || pkgRaw === 'completo'
            ? pkgRaw
            : 'nao_definido';
        const timeRaw = String(d.bestTime || 'qualquer');
        const bestTime: BestTimeWindow =
          timeRaw === 'manha' || timeRaw === 'tarde' || timeRaw === 'noite'
            ? timeRaw
            : 'qualquer';

        return {
          id: docSnap.id,
          createdAtMs: tsToMs(d.createdAt),
          updatedAtMs: tsToMs(d.updatedAt),
          name: String(d.name || ''),
          phone: String(d.phone || ''),
          email: String(d.email || ''),
          message: String(d.message || ''),
          profession: isTrackedViewKey(String(d.profession || ''))
            ? (d.profession as TrackedViewKey)
            : 'advogado',
          source: String(d.source || 'direto'),
          deviceType: d.deviceType === 'mobile' ? 'mobile' : 'desktop',
          protocol: String(d.protocol || 'MSG'),
          threadToken: String(d.threadToken || ''),
          contactChannel,
          packageInterest,
          bestTime,
          status: normalizeStatus(d.status),
          adminNote: String(d.adminNote || ''),
        };
      });
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    },
  );
}

export async function updateContactMessage(
  messageId: string,
  updates: { status: ContactStatus; adminNote?: string },
): Promise<void> {
  const path = `mensagens_contato/${messageId}`;
  try {
    const payload: Record<string, unknown> = {
      status: updates.status,
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.adminNote === 'string') {
      payload.adminNote = sanitizeText(updates.adminNote, 500);
    }
    await updateDoc(doc(db, 'mensagens_contato', messageId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function replyToContactThreadFromAdmin(
  message: ContactRecord,
  replyText: string,
): Promise<void> {
  if (message.threadToken) {
    await appendThreadReply(message.threadToken, 'equipe', replyText, 'respondido');
  }
  await updateContactMessage(message.id, {
    status: 'respondido',
    adminNote: message.adminNote,
  });
}

export async function deleteContactMessage(messageId: string, threadToken?: string): Promise<void> {
  const path = `mensagens_contato/${messageId}`;
  try {
    await deleteDoc(doc(db, 'mensagens_contato', messageId));
    if (threadToken && threadToken.length >= 24) {
      await deleteDoc(doc(db, 'atendimentos', threadToken)).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAuthorizedAdmins(
  onData: (admins: AuthorizedAdminRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = 'admins_autorizados';
  const q = query(collection(db, path), orderBy('createdAt', 'asc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const dbMap = new Map<string, AuthorizedAdminRecord>();
      for (const docSnap of snapshot.docs) {
        const d = docSnap.data();
        const email = String(d.email || docSnap.id).toLowerCase();
        dbMap.set(email, {
          email,
          label: String(d.label || ''),
          active: Boolean(d.active),
          addedBy: String(d.addedBy || ''),
          createdAtMs: tsToMs(d.createdAt),
          updatedAtMs: tsToMs(d.updatedAt),
          isBootstrapped: isBootstrappedAdminEmail(email),
        });
      }

      for (const bootEmail of BOOTSTRAPPED_ADMIN_EMAILS) {
        if (!dbMap.has(bootEmail)) {
          dbMap.set(bootEmail, {
            email: bootEmail,
            label: 'Administrador principal',
            active: true,
            addedBy: 'sistema',
            createdAtMs: 0,
            updatedAtMs: 0,
            isBootstrapped: true,
          });
        }
      }

      const list = Array.from(dbMap.values()).sort((a, b) => {
        if (a.isBootstrapped && !b.isBootstrapped) return -1;
        if (!a.isBootstrapped && b.isBootstrapped) return 1;
        return a.email.localeCompare(b.email);
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    },
  );
}

export async function addAuthorizedAdmin(
  emailRaw: string,
  labelRaw: string,
): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) || email.length > 128) {
    throw new Error('Informe um endereço de e-mail Google válido.');
  }
  const currentEmail = auth.currentUser?.email?.trim().toLowerCase();
  if (!currentEmail) {
    throw new Error('Sessão expirada. Faça login novamente.');
  }
  const path = `admins_autorizados/${email}`;
  try {
    await setDoc(doc(db, 'admins_autorizados', email), {
      email,
      label: sanitizeText(labelRaw || 'Equipe', 80),
      active: true,
      addedBy: currentEmail,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleAuthorizedAdminActive(
  email: string,
  active: boolean,
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const path = `admins_autorizados/${normalized}`;
  try {
    await updateDoc(doc(db, 'admins_autorizados', normalized), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeAuthorizedAdmin(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (isBootstrappedAdminEmail(normalized)) {
    throw new Error('Os administradores principais não podem ser removidos.');
  }
  const path = `admins_autorizados/${normalized}`;
  try {
    await deleteDoc(doc(db, 'admins_autorizados', normalized));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function docToProjectBriefing(id: string, d: Record<string, unknown>): ProjectBriefing {
  const sanitized = sanitizeProjectBriefing({
    requestCode: String(d.requestCode || ''),
    ownerUid: String(d.ownerUid || ''),
    ownerEmail: String(d.ownerEmail || ''),
    ownerName: String(d.ownerName || ''),
    originMode: d.originMode as ProjectBriefingInput['originMode'],
    status: d.status as ProjectBriefingInput['status'],
    submittedAtIso: String(d.submittedAtIso || ''),
    approvedAtIso: String(d.approvedAtIso || ''),
    deliveredUrl: String(d.deliveredUrl || ''),
    stagingSlug: String(d.stagingSlug || ''),
    stagingShareToken: String(d.stagingShareToken || ''),
    adminReviewNote: String(d.adminReviewNote || ''),
    clientRevisionNote: String(d.clientRevisionNote || ''),
    professionKey: d.professionKey as ProjectBriefingInput['professionKey'],
    customProfessionLabel: String(d.customProfessionLabel || ''),
    serviceModality: d.serviceModality as ProjectBriefingInput['serviceModality'],
    cityState: String(d.cityState || ''),
    displayName: String(d.displayName || ''),
    shortBrand: String(d.shortBrand || ''),
    specialtyHeadline: String(d.specialtyHeadline || ''),
    councilCode: String(d.councilCode || ''),
    heroTitle: String(d.heroTitle || ''),
    heroSubtitle: String(d.heroSubtitle || ''),
    statIndicators: Array.isArray(d.statIndicators)
      ? (d.statIndicators as ProjectBriefingInput['statIndicators'])
      : [],
    aboutTitle: String(d.aboutTitle || ''),
    aboutBio: String(d.aboutBio || ''),
    aboutHighlights: Array.isArray(d.aboutHighlights)
      ? (d.aboutHighlights as string[])
      : [],
    whatsappNumber: String(d.whatsappNumber || ''),
    whatsappPrefill: String(d.whatsappPrefill || ''),
    phoneNumber: String(d.phoneNumber || ''),
    contactEmail: String(d.contactEmail || ''),
    fullAddress: String(d.fullAddress || ''),
    hideExactAddress: Boolean(d.hideExactAddress),
    serviceHours: String(d.serviceHours || ''),
    instagramUrl: String(d.instagramUrl || ''),
    linkedinUrl: String(d.linkedinUrl || ''),
    otherSocialUrl: String(d.otherSocialUrl || ''),
    domainPreference: d.domainPreference as ProjectBriefingInput['domainPreference'],
    desiredDomain: String(d.desiredDomain || ''),
    formBehavior: d.formBehavior as ProjectBriefingInput['formBehavior'],
    servicesIntro: String(d.servicesIntro || ''),
    services: Array.isArray(d.services)
      ? (d.services as ProjectBriefingInput['services'])
      : [],
    steps: Array.isArray(d.steps)
      ? (d.steps as ProjectBriefingInput['steps'])
      : [],
    proofSectionMode: d.proofSectionMode as ProjectBriefingInput['proofSectionMode'],
    testimonials: Array.isArray(d.testimonials)
      ? (d.testimonials as ProjectBriefingInput['testimonials'])
      : [],
    ethicalBlockTitle: String(d.ethicalBlockTitle || ''),
    ethicalItems: Array.isArray(d.ethicalItems)
      ? (d.ethicalItems as string[])
      : [],
    faqs: Array.isArray(d.faqs)
      ? (d.faqs as ProjectBriefingInput['faqs'])
      : [],
    needsCopyHelp:
      d.needsCopyHelp && typeof d.needsCopyHelp === 'object'
        ? (d.needsCopyHelp as ProjectBriefingInput['needsCopyHelp'])
        : undefined,
    initialColorMode: d.initialColorMode as ProjectBriefingInput['initialColorMode'],
    allowThemeToggle: d.allowThemeToggle !== false,
    accentColorHex: String(d.accentColorHex || '#0369A1'),
    fontStyle: d.fontStyle as ProjectBriefingInput['fontStyle'],
    heroFxMode: d.heroFxMode as ProjectBriefingInput['heroFxMode'],
    showHeroEmblem: d.showHeroEmblem !== false,
    emblemOpacity: typeof d.emblemOpacity === 'number' ? d.emblemOpacity : 50,
    photoStatus: d.photoStatus as ProjectBriefingInput['photoStatus'],
    photoUrl: String(d.photoUrl || ''),
    packageInterest: d.packageInterest as ProjectBriefingInput['packageInterest'],
    extraFeatures: Array.isArray(d.extraFeatures)
      ? (d.extraFeatures as string[])
      : [],
    acceptFooterCredit: d.acceptFooterCredit !== false,
    additionalNotes: String(d.additionalNotes || ''),
  });

  return {
    ...sanitized,
    id,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function toFirestoreProjectSections(input: ProjectBriefingInput): {
  parent: Record<string, unknown>;
  content: Record<string, unknown>;
  visual: Record<string, unknown>;
} {
  const s = sanitizeProjectBriefing(input);
  return {
    parent: {
      requestCode: s.requestCode,
      ownerUid: s.ownerUid,
      ownerEmail: s.ownerEmail,
      ownerName: s.ownerName,
      originMode: s.originMode,
      status: s.status,
      submittedAtIso: s.submittedAtIso,
      approvedAtIso: s.approvedAtIso,
      deliveredUrl: s.deliveredUrl,
      stagingSlug: s.stagingSlug,
      stagingShareToken: s.stagingShareToken,
      adminReviewNote: s.adminReviewNote,
      clientRevisionNote: s.clientRevisionNote,
      professionKey: s.professionKey,
      customProfessionLabel: s.customProfessionLabel,
      serviceModality: s.serviceModality,
      cityState: s.cityState,
      displayName: s.displayName,
      packageInterest: s.packageInterest,
      acceptFooterCredit: s.acceptFooterCredit,
    },
    content: {
      heroTitle: s.heroTitle,
      heroSubtitle: s.heroSubtitle,
      statIndicators: s.statIndicators,
      aboutTitle: s.aboutTitle,
      aboutBio: s.aboutBio,
      aboutHighlights: s.aboutHighlights,
      servicesIntro: s.servicesIntro,
      services: s.services,
      steps: s.steps,
      proofSectionMode: s.proofSectionMode,
      testimonials: s.testimonials,
      ethicalBlockTitle: s.ethicalBlockTitle,
      ethicalItems: s.ethicalItems,
      faqs: s.faqs,
      needsCopyHelp: s.needsCopyHelp,
      extraFeatures: s.extraFeatures,
      additionalNotes: s.additionalNotes,
    },
    visual: {
      shortBrand: s.shortBrand,
      specialtyHeadline: s.specialtyHeadline,
      councilCode: s.councilCode,
      whatsappNumber: s.whatsappNumber,
      whatsappPrefill: s.whatsappPrefill,
      phoneNumber: s.phoneNumber,
      contactEmail: s.contactEmail,
      fullAddress: s.fullAddress,
      hideExactAddress: s.hideExactAddress,
      serviceHours: s.serviceHours,
      instagramUrl: s.instagramUrl,
      linkedinUrl: s.linkedinUrl,
      otherSocialUrl: s.otherSocialUrl,
      domainPreference: s.domainPreference,
      desiredDomain: s.desiredDomain,
      formBehavior: s.formBehavior,
      initialColorMode: s.initialColorMode,
      allowThemeToggle: s.allowThemeToggle,
      accentColorHex: s.accentColorHex,
      fontStyle: s.fontStyle,
      heroFxMode: s.heroFxMode,
      showHeroEmblem: s.showHeroEmblem,
      emblemOpacity: s.emblemOpacity,
      photoStatus: s.photoStatus,
      photoUrl: s.photoUrl,
    },
  };
}

export async function loadProjectBriefingDetails(
  base: ProjectBriefing,
): Promise<ProjectBriefing> {
  const path = `solicitacoes_projeto/${base.id}/briefing`;
  try {
    const [contentSnap, visualSnap] = await Promise.all([
      getDoc(doc(db, 'solicitacoes_projeto', base.id, 'briefing', 'conteudo')),
      getDoc(doc(db, 'solicitacoes_projeto', base.id, 'briefing', 'visual')),
    ]);
    const contentData = contentSnap.exists()
      ? (contentSnap.data() as Record<string, unknown>)
      : {};
    const visualData = visualSnap.exists()
      ? (visualSnap.data() as Record<string, unknown>)
      : {};
    const merged = docToProjectBriefing(base.id, {
      ...base,
      ...contentData,
      ...visualData,
    });
    return {
      ...merged,
      createdAtMs: base.createdAtMs,
      updatedAtMs: Math.max(
        base.updatedAtMs,
        tsToMs(contentData.updatedAt),
        tsToMs(visualData.updatedAt),
      ),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function dispatchProjectAlert(params: {
  requestCode: string;
  event: 'submitted' | 'approved' | 'revision_requested';
  professionLabel: string;
  displayName: string;
  cityState: string;
  packageInterest: string;
  note?: string;
}): Promise<void> {
  try {
    const token = await getCurrentIdToken();
    if (!token) return;
    await fetch('/api/alerts/project-request', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
  } catch {
    // Alert failure must never block persisted project save
  }
}

export function subscribeUserProjectRequests(
  uid: string,
  onData: (items: ProjectBriefing[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = 'solicitacoes_projeto';
  const q = query(collection(db, path), where('ownerUid', '==', uid), limit(25));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs
        .map((docSnap) => docToProjectBriefing(docSnap.id, docSnap.data()))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    },
  );
}

export function subscribeAllProjectRequests(
  onData: (items: ProjectBriefing[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = 'solicitacoes_projeto';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((docSnap) =>
        docToProjectBriefing(docSnap.id, docSnap.data()),
      );
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    },
  );
}

export async function saveClientProjectDraft(
  existingId: string | null,
  input: ProjectBriefingInput,
): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Faça login com sua conta Google para salvar o rascunho.');
  }
  const normalized = sanitizeProjectBriefing({
    ...input,
    ownerUid: user.uid,
    ownerEmail: user.email,
    ownerName: user.displayName || input.ownerName || user.email,
    originMode: 'solicitacao_cliente',
    status: 'rascunho',
    deliveredUrl: existingId ? input.deliveredUrl : '',
    stagingSlug: existingId ? input.stagingSlug : '',
    stagingShareToken: existingId ? input.stagingShareToken : '',
    adminReviewNote: existingId ? input.adminReviewNote : '',
  });
  const { parent, content, visual } = toFirestoreProjectSections(normalized);
  const path = existingId ? `solicitacoes_projeto/${existingId}` : 'solicitacoes_projeto';

  try {
    const docRef = existingId
      ? doc(db, 'solicitacoes_projeto', existingId)
      : doc(collection(db, 'solicitacoes_projeto'));
    const batch = writeBatch(db);
    if (existingId) {
      batch.update(docRef, { ...parent, updatedAt: serverTimestamp() });
    } else {
      batch.set(docRef, {
        ...parent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(docRef, 'briefing', 'conteudo'), {
      ...content,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(docRef, 'briefing', 'visual'), {
      ...visual,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return docRef.id;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function submitClientProjectRequest(
  existingId: string | null,
  input: ProjectBriefingInput,
): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Faça login com sua conta Google para enviar sua solicitação.');
  }
  const submittedAtIso = input.submittedAtIso || new Date().toISOString();
  const normalized = sanitizeProjectBriefing({
    ...input,
    ownerUid: user.uid,
    ownerEmail: user.email,
    ownerName: user.displayName || input.ownerName || user.email,
    originMode: 'solicitacao_cliente',
    status: 'enviado',
    submittedAtIso,
    deliveredUrl: existingId ? input.deliveredUrl : '',
    stagingSlug: existingId ? input.stagingSlug : '',
    stagingShareToken: existingId ? input.stagingShareToken : '',
    adminReviewNote: existingId ? input.adminReviewNote : '',
  });
  const { parent, content, visual } = toFirestoreProjectSections(normalized);
  const path = existingId ? `solicitacoes_projeto/${existingId}` : 'solicitacoes_projeto';

  try {
    const docRef = existingId
      ? doc(db, 'solicitacoes_projeto', existingId)
      : doc(collection(db, 'solicitacoes_projeto'));
    const batch = writeBatch(db);
    if (existingId) {
      batch.update(docRef, { ...parent, updatedAt: serverTimestamp() });
    } else {
      batch.set(docRef, {
        ...parent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(docRef, 'briefing', 'conteudo'), {
      ...content,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(docRef, 'briefing', 'visual'), {
      ...visual,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    void dispatchProjectAlert({
      requestCode: normalized.requestCode,
      event: 'submitted',
      professionLabel: getEffectiveProfessionLabel(normalized),
      displayName: normalized.displayName || normalized.ownerName || 'Cliente',
      cityState: normalized.cityState || 'Não informada',
      packageInterest: normalized.packageInterest,
      note: normalized.additionalNotes,
    });

    return docRef.id;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function submitClientProjectReview(params: {
  briefing: ProjectBriefing;
  decision: 'aprovado' | 'em_analise';
  revisionNote: string;
}): Promise<void> {
  const path = `solicitacoes_projeto/${params.briefing.id}`;
  const cleanNote = sanitizeText(params.revisionNote, 600);
  const approvedAtIso =
    params.decision === 'aprovado' ? new Date().toISOString() : '';

  try {
    await updateDoc(doc(db, 'solicitacoes_projeto', params.briefing.id), {
      status: params.decision,
      clientRevisionNote: cleanNote,
      approvedAtIso,
      updatedAt: serverTimestamp(),
    });

    void dispatchProjectAlert({
      requestCode: params.briefing.requestCode,
      event: params.decision === 'aprovado' ? 'approved' : 'revision_requested',
      professionLabel: getEffectiveProfessionLabel(params.briefing),
      displayName: params.briefing.displayName || params.briefing.ownerName || 'Cliente',
      cityState: params.briefing.cityState || 'Não informada',
      packageInterest: params.briefing.packageInterest,
      note: cleanNote,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveAdminProjectBriefing(
  existingId: string | null,
  input: ProjectBriefingInput,
): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Sessão administrativa expirada. Entre novamente.');
  }

  const normalized = sanitizeProjectBriefing({
    ...input,
    ownerUid: existingId && input.ownerUid ? input.ownerUid : user.uid,
    ownerEmail: existingId && input.ownerEmail ? input.ownerEmail : user.email,
    ownerName:
      existingId && input.ownerName
        ? input.ownerName
        : user.displayName || input.displayName || user.email,
  });
  const { parent, content, visual } = toFirestoreProjectSections(normalized);
  const path = existingId ? `solicitacoes_projeto/${existingId}` : 'solicitacoes_projeto';

  try {
    const docRef = existingId
      ? doc(db, 'solicitacoes_projeto', existingId)
      : doc(collection(db, 'solicitacoes_projeto'));
    const batch = writeBatch(db);
    if (existingId) {
      batch.update(docRef, { ...parent, updatedAt: serverTimestamp() });
    } else {
      batch.set(docRef, {
        ...parent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(docRef, 'briefing', 'conteudo'), {
      ...content,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(docRef, 'briefing', 'visual'), {
      ...visual,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return docRef.id;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function deleteProjectBriefing(requestId: string): Promise<void> {
  const path = `solicitacoes_projeto/${requestId}`;
  try {
    const docRef = doc(db, 'solicitacoes_projeto', requestId);
    const batch = writeBatch(db);
    batch.delete(doc(docRef, 'briefing', 'conteudo'));
    batch.delete(doc(docRef, 'briefing', 'visual'));
    batch.delete(docRef);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function generateStagingShareToken(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let token = 'hmg_';
  for (let i = 0; i < 28; i += 1) {
    token += chars[Math.floor(Math.random() * chars.length)];
  }
  return token;
}

export function subscribeStagingShareLink(
  shareToken: string,
  onData: (link: StagingShareLinkRecord | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const cleanToken = sanitizeShareToken(shareToken);
  if (!cleanToken) {
    onData(null);
    return () => {};
  }
  const path = `homologacao_links/${cleanToken}`;
  return onSnapshot(
    doc(db, 'homologacao_links', cleanToken),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        token: snap.id,
        requestId: String(d.requestId || ''),
        ownerUid: String(d.ownerUid || ''),
        stagingSlug: sanitizeStagingSlug(d.stagingSlug),
        active: Boolean(d.active),
        createdAtMs: tsToMs(d.createdAt),
        updatedAtMs: tsToMs(d.updatedAt),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    },
  );
}

export async function createOrToggleProjectShareLink(params: {
  briefing: ProjectBriefing;
  active?: boolean;
  rotate?: boolean;
}): Promise<{ token: string; active: boolean }> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Faça login com sua conta Google para gerenciar links compartilháveis.');
  }
  const safeSlug = sanitizeStagingSlug(params.briefing.stagingSlug);
  if (!safeSlug) {
    throw new Error('Este projeto ainda não possui uma pasta de homologação vinculada.');
  }

  const existingToken = sanitizeShareToken(params.briefing.stagingShareToken);
  const nextActive = params.active !== undefined ? params.active : true;

  if (existingToken && !params.rotate) {
    const linkPath = `homologacao_links/${existingToken}`;
    try {
      const existingSnap = await getDoc(doc(db, 'homologacao_links', existingToken));
      if (existingSnap.exists()) {
        const existingData = existingSnap.data();
        const updates: Record<string, unknown> = {
          active: nextActive,
          updatedAt: serverTimestamp(),
        };
        if (existingData.stagingSlug !== safeSlug) {
          updates.stagingSlug = safeSlug;
        }
        await updateDoc(doc(db, 'homologacao_links', existingToken), updates);
        return { token: existingToken, active: nextActive };
      }

      await setDoc(doc(db, 'homologacao_links', existingToken), {
        requestId: params.briefing.id,
        ownerUid: params.briefing.ownerUid,
        stagingSlug: safeSlug,
        active: nextActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { token: existingToken, active: nextActive };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, linkPath);
    }
  }

  const nextToken = generateStagingShareToken();
  const newLinkPath = `homologacao_links/${nextToken}`;
  const projectPath = `solicitacoes_projeto/${params.briefing.id}`;

  try {
    await setDoc(doc(db, 'homologacao_links', nextToken), {
      requestId: params.briefing.id,
      ownerUid: params.briefing.ownerUid,
      stagingSlug: safeSlug,
      active: nextActive,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'solicitacoes_projeto', params.briefing.id), {
      stagingShareToken: nextToken,
      updatedAt: serverTimestamp(),
    });

    if (existingToken && existingToken !== nextToken) {
      await deleteDoc(doc(db, 'homologacao_links', existingToken)).catch(() => {});
    }

    return { token: nextToken, active: nextActive };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('solicitacoes_projeto')) {
      handleFirestoreError(error, OperationType.UPDATE, projectPath);
    }
    handleFirestoreError(error, OperationType.WRITE, newLinkPath);
  }
}

interface ProvisionStagingResponse {
  ok?: boolean;
  slug?: string;
  created?: boolean;
  updatedFiles?: string[];
  error?: string;
}

export async function provisionAdminStagingFolder(
  stagingSlug: string,
  briefing: ProjectBriefingInput,
): Promise<{ ok: boolean; slug: string; created: boolean; updatedFiles: string[] }> {
  const token = await getCurrentIdToken();
  if (!token) {
    throw new Error('Faça login com sua conta Google administrativa para criar a pasta.');
  }
  const res = await fetch('/api/staging/provision', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ stagingSlug, briefing }),
  });
  let parsed: ProvisionStagingResponse | null = null;
  try {
    parsed = (await res.json()) as ProvisionStagingResponse;
  } catch {
    parsed = null;
  }
  if (!res.ok || !parsed?.ok) {
    throw new Error(
      parsed?.error || 'Não foi possível criar ou atualizar a pasta em clientes/.',
    );
  }
  return {
    ok: true,
    slug: parsed.slug || stagingSlug,
    created: Boolean(parsed.created),
    updatedFiles: Array.isArray(parsed.updatedFiles) ? parsed.updatedFiles : [],
  };
}

export async function fetchAuthenticatedStagingHtml(requestId: string): Promise<string> {
  const token = await getCurrentIdToken();
  if (!token) {
    throw new Error('Faça login com sua conta Google para abrir a homologação privada.');
  }
  const res = await fetch(`/api/staging/${encodeURIComponent(requestId)}/html`, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    let serverError = '';
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) serverError = body.error;
    } catch {
      serverError = '';
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(serverError || 'Acesso negado à homologação deste projeto.');
    }
    if (res.status === 404) {
      throw new Error(
        serverError || 'A pasta de homologação vinculada ainda não foi criada no repositório.',
      );
    }
    throw new Error(serverError || 'Não foi possível carregar a homologação agora.');
  }
  return res.text();
}
