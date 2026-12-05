import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_CONTACT_PUBLIC_CONFIG,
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
  type ThreadMessageItem,
  type TrackedViewKey,
} from '../analytics/metrics';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAILS,
  db,
  handleFirestoreError,
  OperationType,
  tsToMs,
} from './app';
import { isBootstrappedAdminEmail } from './auth';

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
      const clampBrl = (v: unknown, min: number, max: number, fb: number) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fb;
      };
      const clampPct = (v: unknown, min: number, max: number, fb: number) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
      };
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
        referralEnabled:
          typeof d.referralEnabled === 'boolean'
            ? d.referralEnabled
            : DEFAULT_CONTACT_PUBLIC_CONFIG.referralEnabled,
        referralSiteBaseBrl: clampBrl(
          d.referralSiteBaseBrl,
          100,
          50000,
          DEFAULT_CONTACT_PUBLIC_CONFIG.referralSiteBaseBrl,
        ),
        referralMonthlyBaseBrl: clampBrl(
          d.referralMonthlyBaseBrl,
          5,
          5000,
          DEFAULT_CONTACT_PUBLIC_CONFIG.referralMonthlyBaseBrl,
        ),
        referralFreeMonthsCap: clampBrl(
          d.referralFreeMonthsCap,
          1,
          24,
          DEFAULT_CONTACT_PUBLIC_CONFIG.referralFreeMonthsCap,
        ),
        referralClientOverflowPct: clampPct(
          d.referralClientOverflowPct,
          1,
          50,
          DEFAULT_CONTACT_PUBLIC_CONFIG.referralClientOverflowPct,
        ),
        referralNonClientPct: clampPct(
          d.referralNonClientPct,
          1,
          50,
          DEFAULT_CONTACT_PUBLIC_CONFIG.referralNonClientPct,
        ),
        referralReferredBenefitText: String(
          d.referralReferredBenefitText ||
            DEFAULT_CONTACT_PUBLIC_CONFIG.referralReferredBenefitText,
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
  const clampInt = (v: unknown, min: number, max: number, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fb;
  };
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
      referralEnabled:
        typeof input.referralEnabled === 'boolean'
          ? input.referralEnabled
          : DEFAULT_CONTACT_PUBLIC_CONFIG.referralEnabled,
      referralSiteBaseBrl: clampInt(
        input.referralSiteBaseBrl,
        100,
        50000,
        DEFAULT_CONTACT_PUBLIC_CONFIG.referralSiteBaseBrl,
      ),
      referralMonthlyBaseBrl: clampInt(
        input.referralMonthlyBaseBrl,
        5,
        5000,
        DEFAULT_CONTACT_PUBLIC_CONFIG.referralMonthlyBaseBrl,
      ),
      referralFreeMonthsCap: clampInt(
        input.referralFreeMonthsCap,
        1,
        24,
        DEFAULT_CONTACT_PUBLIC_CONFIG.referralFreeMonthsCap,
      ),
      referralClientOverflowPct: clampInt(
        input.referralClientOverflowPct,
        1,
        50,
        DEFAULT_CONTACT_PUBLIC_CONFIG.referralClientOverflowPct,
      ),
      referralNonClientPct: clampInt(
        input.referralNonClientPct,
        1,
        50,
        DEFAULT_CONTACT_PUBLIC_CONFIG.referralNonClientPct,
      ),
      referralReferredBenefitText: sanitizeWithBounds(
        input.referralReferredBenefitText,
        6,
        180,
        DEFAULT_CONTACT_PUBLIC_CONFIG.referralReferredBenefitText,
      ),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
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
