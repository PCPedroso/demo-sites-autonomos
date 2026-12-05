import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { sanitizeText } from '../analytics/metrics';
import {
  applyMonthlyConsumption,
  buildDeterministicReferralCode,
  calculateValidationReward,
  DEFAULT_REFERRAL_PARAMS,
  extractFirstName,
  formatBrlFromCents,
  maskEmailHint,
  type CalculatedReferralReward,
  type ReferralCodeRecord,
  type ReferralEconomicParams,
  type ReferralLedgerEntry,
  type ReferralLedgerType,
  type ReferralProfileRecord,
  type ReferralRecord,
  type ReferralRewardKind,
  type ReferralStatus,
  type ReferralTierType,
} from '../referrals/referralEngine';
import {
  clearStoredReferralAttribution,
  normalizeReferralCode,
} from '../referrals/referralStorage';
import { auth, db, handleFirestoreError, OperationType, tsToMs } from './app';
import { getCurrentIdToken } from './auth';

const OWNER_REFERRAL_CODES_STORAGE_KEY = 'demo_owner_referral_codes_v1';

interface LocalOwnedCodeEntry {
  code: string;
  uid: string;
}

function recordLocalOwnedReferralCode(code: string, uid: string): void {
  if (typeof window === 'undefined' || !code || !uid) return;
  try {
    const raw = window.localStorage.getItem(OWNER_REFERRAL_CODES_STORAGE_KEY);
    const list: LocalOwnedCodeEntry[] = raw ? (JSON.parse(raw) as LocalOwnedCodeEntry[]) : [];
    const safeList = Array.isArray(list) ? list : [];
    const filtered = safeList.filter(
      (item) => item && typeof item.code === 'string' && typeof item.uid === 'string' && item.uid !== uid,
    );
    filtered.unshift({ code, uid });
    window.localStorage.setItem(
      OWNER_REFERRAL_CODES_STORAGE_KEY,
      JSON.stringify(filtered.slice(0, 10)),
    );
  } catch {
    // Ignore storage errors
  }
}

export function hasOtherUidUsingCodeInBrowser(code: string, currentUid: string): boolean {
  if (typeof window === 'undefined' || !code || !currentUid) return false;
  try {
    const raw = window.localStorage.getItem(OWNER_REFERRAL_CODES_STORAGE_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw) as LocalOwnedCodeEntry[];
    if (!Array.isArray(list)) return false;
    const normalized = normalizeReferralCode(code);
    return list.some(
      (entry) =>
        entry &&
        normalizeReferralCode(entry.code) === normalized &&
        entry.uid &&
        entry.uid !== currentUid,
    );
  } catch {
    return false;
  }
}

function normalizeReferralTier(raw: unknown, hasActiveSite: boolean): ReferralTierType {
  if (hasActiveSite) return 'cliente';
  return raw === 'cliente' ? 'cliente' : 'nao_cliente';
}

function normalizeReferralStatus(raw: unknown): ReferralStatus {
  if (raw === 'briefing_enviado' || raw === 'validada' || raw === 'cancelada') return raw;
  return 'vinculada';
}

function normalizeRewardKind(raw: unknown): Exclude<ReferralRewardKind, null> | '' {
  if (raw === 'free_month' || raw === 'commission_10pct' || raw === 'commission_5pct') {
    return raw;
  }
  return '';
}

function normalizeLedgerType(raw: unknown): ReferralLedgerType {
  if (
    raw === 'month_earned' ||
    raw === 'month_consumed' ||
    raw === 'commission_10pct' ||
    raw === 'commission_5pct' ||
    raw === 'commission_paid' ||
    raw === 'adjustment'
  ) {
    return raw;
  }
  return 'adjustment';
}

function docToReferralCode(id: string, d: Record<string, unknown>): ReferralCodeRecord {
  return {
    code: normalizeReferralCode(d.code || id) || id,
    ownerUid: String(d.ownerUid || ''),
    ownerFirstName: String(d.ownerFirstName || 'Profissional'),
    active: Boolean(d.active),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function docToReferralProfile(id: string, d: Record<string, unknown>): ReferralProfileRecord {
  const hasActiveSite = Boolean(d.hasActiveSite);
  return {
    uid: String(d.uid || id),
    myCode: normalizeReferralCode(d.myCode || ''),
    ownerFirstName: String(d.ownerFirstName || 'Profissional'),
    ownerEmail: String(d.ownerEmail || ''),
    tierType: normalizeReferralTier(d.tierType, hasActiveSite),
    hasActiveSite,
    freeMonthsBalance: Math.max(0, Math.floor(Number(d.freeMonthsBalance) || 0)),
    freeMonthsEarnedTotal: Math.max(0, Math.floor(Number(d.freeMonthsEarnedTotal) || 0)),
    freeMonthsConsumedTotal: Math.max(0, Math.floor(Number(d.freeMonthsConsumedTotal) || 0)),
    lastMonthAppliedPeriod: String(d.lastMonthAppliedPeriod || ''),
    commissionPendingCents: Math.max(0, Math.floor(Number(d.commissionPendingCents) || 0)),
    commissionPaidCents: Math.max(0, Math.floor(Number(d.commissionPaidCents) || 0)),
    referredByCode: normalizeReferralCode(d.referredByCode || ''),
    referredByUid: String(d.referredByUid || ''),
    referredByFirstName: String(d.referredByFirstName || ''),
    attributedAtMs: Number(d.attributedAtMs) || 0,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function docToReferralRecord(id: string, d: Record<string, unknown>): ReferralRecord {
  return {
    referredUid: String(d.referredUid || id),
    referredFirstName: String(d.referredFirstName || 'Visitante'),
    referredEmailHint: String(d.referredEmailHint || ''),
    referrerUid: String(d.referrerUid || ''),
    referrerCode: normalizeReferralCode(d.referrerCode || ''),
    referrerFirstName: String(d.referrerFirstName || 'Parceiro'),
    status: normalizeReferralStatus(d.status),
    linkedProjectId: String(d.linkedProjectId || ''),
    linkedRequestCode: String(d.linkedRequestCode || ''),
    sameBrowserFlag: Boolean(d.sameBrowserFlag),
    attributionSource: d.attributionSource === 'manual' ? 'manual' : 'url',
    rewardKindGranted: normalizeRewardKind(d.rewardKindGranted),
    rewardValueCents: Math.max(0, Math.floor(Number(d.rewardValueCents) || 0)),
    rewardMonthsGranted: Math.max(0, Math.floor(Number(d.rewardMonthsGranted) || 0)),
    adminNote: String(d.adminNote || ''),
    validatedAtMs: Number(d.validatedAtMs) || 0,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

function docToLedgerEntry(id: string, d: Record<string, unknown>): ReferralLedgerEntry {
  return {
    id,
    uid: String(d.uid || ''),
    type: normalizeLedgerType(d.type),
    monthsDelta: Math.trunc(Number(d.monthsDelta) || 0),
    amountCents: Math.trunc(Number(d.amountCents) || 0),
    balanceAfterMonths: Math.max(0, Math.floor(Number(d.balanceAfterMonths) || 0)),
    cyclePeriod: String(d.cyclePeriod || ''),
    referralId: String(d.referralId || ''),
    note: String(d.note || ''),
    createdByAdminEmail: String(d.createdByAdminEmail || ''),
    createdAtMs: tsToMs(d.createdAt),
  };
}

async function dispatchReferralBackgroundAlert(payload: {
  event: 'attributed' | 'briefing_submitted' | 'validated';
  referrerCode: string;
  referrerName: string;
  referredName: string;
  requestCode?: string;
  rewardSummary?: string;
  sameBrowserFlag?: boolean;
}): Promise<void> {
  if (typeof fetch !== 'function') return;
  try {
    const token = await getCurrentIdToken();
    if (!token) return;
    await fetch('/api/alerts/referral', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Background alert must never block user/admin referral actions
  }
}

export async function ensureUserReferralProfile(user: User): Promise<ReferralProfileRecord> {
  if (!user?.uid || !user.email) {
    throw new Error('Faça login com uma conta Google verificada para acessar suas indicações.');
  }

  const profileRef = doc(db, 'perfis_indicacao', user.uid);
  const profilePath = `perfis_indicacao/${user.uid}`;

  try {
    const existingSnap = await getDoc(profileRef);
    if (existingSnap.exists()) {
      const profile = docToReferralProfile(existingSnap.id, existingSnap.data());
      recordLocalOwnedReferralCode(profile.myCode, user.uid);
      return profile;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  const cleanEmail = user.email.trim().toLowerCase().slice(0, 140);
  const firstName = extractFirstName(
    user.displayName,
    extractFirstName(cleanEmail.split('@')[0], 'Profissional'),
  );

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidateCode = buildDeterministicReferralCode(firstName, user.uid, attempt);
    const codeRef = doc(db, 'codigos_indicacao', candidateCode);
    const codePath = `codigos_indicacao/${candidateCode}`;

    try {
      const existingCodeSnap = await getDoc(codeRef);
      if (existingCodeSnap.exists() && existingCodeSnap.data().ownerUid !== user.uid) {
        continue;
      }

      const createdProfile = await runTransaction(db, async (tx) => {
        const pSnap = await tx.get(profileRef);
        if (pSnap.exists()) {
          return docToReferralProfile(pSnap.id, pSnap.data());
        }

        const cSnap = await tx.get(codeRef);
        if (cSnap.exists() && cSnap.data().ownerUid !== user.uid) {
          throw new Error('CODE_COLLISION');
        }

        tx.set(profileRef, {
          uid: user.uid,
          myCode: candidateCode,
          ownerFirstName: firstName,
          ownerEmail: cleanEmail,
          tierType: 'nao_cliente',
          hasActiveSite: false,
          freeMonthsBalance: 0,
          freeMonthsEarnedTotal: 0,
          freeMonthsConsumedTotal: 0,
          lastMonthAppliedPeriod: '',
          commissionPendingCents: 0,
          commissionPaidCents: 0,
          referredByCode: '',
          referredByUid: '',
          referredByFirstName: '',
          attributedAtMs: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.set(codeRef, {
          code: candidateCode,
          ownerUid: user.uid,
          ownerFirstName: firstName,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        return {
          uid: user.uid,
          myCode: candidateCode,
          ownerFirstName: firstName,
          ownerEmail: cleanEmail,
          tierType: 'nao_cliente' as ReferralTierType,
          hasActiveSite: false,
          freeMonthsBalance: 0,
          freeMonthsEarnedTotal: 0,
          freeMonthsConsumedTotal: 0,
          lastMonthAppliedPeriod: '',
          commissionPendingCents: 0,
          commissionPaidCents: 0,
          referredByCode: '',
          referredByUid: '',
          referredByFirstName: '',
          attributedAtMs: 0,
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
        };
      });

      recordLocalOwnedReferralCode(createdProfile.myCode, user.uid);
      return createdProfile;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg === 'CODE_COLLISION') {
        continue;
      }
      handleFirestoreError(error, OperationType.WRITE, codePath);
    }
  }

  throw new Error('Não foi possível gerar um código de indicação exclusivo no momento.');
}

export async function lookupReferralCode(rawCode: string): Promise<ReferralCodeRecord | null> {
  const code = normalizeReferralCode(rawCode);
  if (!code) return null;
  const path = `codigos_indicacao/${code}`;
  try {
    const snap = await getDoc(doc(db, 'codigos_indicacao', code));
    if (!snap.exists()) return null;
    return docToReferralCode(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export type BindAttributionOutcome =
  | {
      bound: true;
      referrerCode: string;
      referrerFirstName: string;
      sameBrowserFlag: boolean;
    }
  | {
      bound: false;
      reason: 'invalid_code' | 'not_found' | 'inactive' | 'self_referral' | 'already_bound';
    };

export async function bindReferralAttributionForUser(params: {
  user: User;
  rawCode: string;
  sameBrowserFlag?: boolean;
  source?: 'url' | 'manual';
}): Promise<BindAttributionOutcome> {
  const { user } = params;
  const code = normalizeReferralCode(params.rawCode);
  if (!code) {
    return { bound: false, reason: 'invalid_code' };
  }

  const codeRecord = await lookupReferralCode(code);
  if (!codeRecord) {
    clearStoredReferralAttribution();
    return { bound: false, reason: 'not_found' };
  }
  if (!codeRecord.active) {
    clearStoredReferralAttribution();
    return { bound: false, reason: 'inactive' };
  }
  if (codeRecord.ownerUid === user.uid) {
    clearStoredReferralAttribution();
    return { bound: false, reason: 'self_referral' };
  }

  const profile = await ensureUserReferralProfile(user);
  if (profile.referredByUid) {
    clearStoredReferralAttribution();
    return { bound: false, reason: 'already_bound' };
  }

  const detectedSameBrowser = Boolean(
    params.sameBrowserFlag || hasOtherUidUsingCodeInBrowser(code, user.uid),
  );
  const referredFirstName = extractFirstName(
    user.displayName,
    extractFirstName((user.email || '').split('@')[0], 'Profissional'),
  );
  const referredEmailHint = maskEmailHint(user.email);
  const attributionSource: 'url' | 'manual' = params.source === 'manual' ? 'manual' : 'url';

  const profileRef = doc(db, 'perfis_indicacao', user.uid);
  const referralRef = doc(db, 'indicacoes', user.uid);

  try {
    const result = await runTransaction(db, async (tx) => {
      const [pSnap, rSnap] = await Promise.all([tx.get(profileRef), tx.get(referralRef)]);
      if (!pSnap.exists()) {
        throw new Error('Perfil de indicação ainda não inicializado.');
      }
      const pData = pSnap.data();
      if (pData.referredByUid || rSnap.exists()) {
        return { bound: false as const, reason: 'already_bound' as const };
      }

      const nowMs = Date.now();
      tx.update(profileRef, {
        referredByCode: codeRecord.code,
        referredByUid: codeRecord.ownerUid,
        referredByFirstName: codeRecord.ownerFirstName,
        attributedAtMs: nowMs,
        updatedAt: serverTimestamp(),
      });

      tx.set(referralRef, {
        referredUid: user.uid,
        referredFirstName,
        referredEmailHint,
        referrerUid: codeRecord.ownerUid,
        referrerCode: codeRecord.code,
        referrerFirstName: codeRecord.ownerFirstName,
        status: 'vinculada',
        linkedProjectId: '',
        linkedRequestCode: '',
        sameBrowserFlag: detectedSameBrowser,
        attributionSource,
        rewardKindGranted: '',
        rewardValueCents: 0,
        rewardMonthsGranted: 0,
        adminNote: '',
        validatedAtMs: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return {
        bound: true as const,
        referrerCode: codeRecord.code,
        referrerFirstName: codeRecord.ownerFirstName,
        sameBrowserFlag: detectedSameBrowser,
      };
    });

    clearStoredReferralAttribution();
    if (result.bound) {
      void dispatchReferralBackgroundAlert({
        event: 'attributed',
        referrerCode: result.referrerCode,
        referrerName: result.referrerFirstName,
        referredName: referredFirstName,
        sameBrowserFlag: result.sameBrowserFlag,
      });
    }
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `indicacoes/${user.uid}`);
  }
}

export async function redeemManualReferralCodeForUser(params: {
  user: User;
  rawCode: string;
}): Promise<BindAttributionOutcome> {
  const { user, rawCode } = params;
  const projectsPath = 'solicitacoes_projeto';
  try {
    const snap = await getDocs(
      query(collection(db, projectsPath), where('ownerUid', '==', user.uid), limit(10)),
    );
    const hasSubmittedProject = snap.docs.some((docSnap) => docSnap.data().status !== 'rascunho');
    if (hasSubmittedProject) {
      throw new Error(
        'O resgate manual de código só fica disponível antes do envio do seu primeiro briefing.',
      );
    }
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('Missing or insufficient')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.LIST, projectsPath);
  }

  return bindReferralAttributionForUser({
    user,
    rawCode,
    source: 'manual',
  });
}

export async function markReferralBriefingSubmitted(params: {
  userUid: string;
  projectId: string;
  requestCode: string;
  referredName?: string;
}): Promise<boolean> {
  const { userUid, projectId, requestCode } = params;
  if (!userUid || !projectId || !requestCode) return false;

  const refPath = `indicacoes/${userUid}`;
  const referralRef = doc(db, 'indicacoes', userUid);
  try {
    const snap = await getDoc(referralRef);
    if (!snap.exists()) return false;
    const data = snap.data();
    if (data.status !== 'vinculada') return false;

    await updateDoc(referralRef, {
      status: 'briefing_enviado',
      linkedProjectId: projectId.slice(0, 128),
      linkedRequestCode: sanitizeText(requestCode, 20),
      updatedAt: serverTimestamp(),
    });

    void dispatchReferralBackgroundAlert({
      event: 'briefing_submitted',
      referrerCode: String(data.referrerCode || ''),
      referrerName: String(data.referrerFirstName || 'Parceiro'),
      referredName: params.referredName || String(data.referredFirstName || 'Visitante'),
      requestCode,
      sameBrowserFlag: Boolean(data.sameBrowserFlag),
    });

    return true;
  } catch {
    // Non-blocking enrichment on project submission
    return false;
  }
}

export function subscribeMyReferralProfile(
  uid: string,
  onData: (profile: ReferralProfileRecord | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `perfis_indicacao/${uid}`;
  return onSnapshot(
    doc(db, 'perfis_indicacao', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const profile = docToReferralProfile(snap.id, snap.data());
      recordLocalOwnedReferralCode(profile.myCode, uid);
      onData(profile);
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

export function subscribeMyReceivedReferral(
  uid: string,
  onData: (record: ReferralRecord | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `indicacoes/${uid}`;
  return onSnapshot(
    doc(db, 'indicacoes', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(docToReferralRecord(snap.id, snap.data()));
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

export function subscribeReferralsByReferrer(
  referrerUid: string,
  onData: (rows: ReferralRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = 'indicacoes';
  const q = query(collection(db, path), where('referrerUid', '==', referrerUid), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs
        .map((docSnap) => docToReferralRecord(docSnap.id, docSnap.data()))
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

export function subscribeMyReferralLedger(
  uid: string,
  onData: (entries: ReferralLedgerEntry[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = 'extrato_indicacoes';
  const q = query(collection(db, path), where('uid', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const entries = snapshot.docs
        .map((docSnap) => docToLedgerEntry(docSnap.id, docSnap.data()))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(entries);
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

export function subscribeAllReferralProfiles(
  onData: (profiles: ReferralProfileRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = 'perfis_indicacao';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(250));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => docToReferralProfile(d.id, d.data())));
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

export function subscribeAllReferrals(
  onData: (referrals: ReferralRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = 'indicacoes';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(250));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => docToReferralRecord(d.id, d.data())));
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

export function subscribeAllReferralLedger(
  onData: (entries: ReferralLedgerEntry[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = 'extrato_indicacoes';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(300));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => docToLedgerEntry(d.id, d.data())));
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

function getAuthenticatedAdminEmail(): string {
  const email = auth.currentUser?.email?.trim().toLowerCase() || '';
  if (!email) {
    throw new Error('Sessão administrativa expirada. Faça login novamente.');
  }
  return email;
}

export async function adminValidateReferral(params: {
  referredUid: string;
  economicParams?: ReferralEconomicParams;
  adminNote?: string;
}): Promise<CalculatedReferralReward> {
  const adminEmail = getAuthenticatedAdminEmail();
  const referralRef = doc(db, 'indicacoes', params.referredUid);
  const economicParams = params.economicParams || DEFAULT_REFERRAL_PARAMS;

  try {
    const outcome = await runTransaction(db, async (tx) => {
      const refSnap = await tx.get(referralRef);
      if (!refSnap.exists()) {
        throw new Error('Registro de indicação não encontrado.');
      }
      const refData = docToReferralRecord(refSnap.id, refSnap.data());
      if (refData.status === 'validada') {
        throw new Error('Esta indicação já foi validada anteriormente.');
      }
      if (refData.status === 'cancelada') {
        throw new Error('Não é possível validar uma indicação já cancelada.');
      }

      const profileRef = doc(db, 'perfis_indicacao', refData.referrerUid);
      const profileSnap = await tx.get(profileRef);
      if (!profileSnap.exists()) {
        throw new Error('Perfil do indicador não encontrado.');
      }
      const profile = docToReferralProfile(profileSnap.id, profileSnap.data());

      const reward = calculateValidationReward(profile, economicParams);
      const nowMs = Date.now();
      const safeAdminNote = sanitizeText(params.adminNote ?? refData.adminNote, 500);

      tx.update(referralRef, {
        status: 'validada',
        rewardKindGranted: reward.rewardKind,
        rewardValueCents: reward.rewardValueCents,
        rewardMonthsGranted: reward.monthsDelta,
        adminNote: safeAdminNote,
        validatedAtMs: nowMs,
        updatedAt: serverTimestamp(),
      });

      tx.update(profileRef, {
        freeMonthsBalance: reward.nextFreeMonthsBalance,
        freeMonthsEarnedTotal: profile.freeMonthsEarnedTotal + reward.monthsDelta,
        commissionPendingCents: profile.commissionPendingCents + reward.commissionAddedCents,
        updatedAt: serverTimestamp(),
      });

      const ledgerRef = doc(collection(db, 'extrato_indicacoes'));
      tx.set(ledgerRef, {
        uid: profile.uid,
        type: reward.ledgerType,
        monthsDelta: reward.monthsDelta,
        amountCents: reward.rewardValueCents,
        balanceAfterMonths: reward.nextFreeMonthsBalance,
        cyclePeriod: '',
        referralId: refData.referredUid,
        note: sanitizeText(reward.note, 260),
        createdByAdminEmail: adminEmail,
        createdAt: serverTimestamp(),
      });

      return { reward, refData };
    });

    void dispatchReferralBackgroundAlert({
      event: 'validated',
      referrerCode: outcome.refData.referrerCode,
      referrerName: outcome.refData.referrerFirstName,
      referredName: outcome.refData.referredFirstName,
      rewardSummary: outcome.reward.note,
    });

    return outcome.reward;
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{') && !error.message.includes('Missing')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `indicacoes/${params.referredUid}`);
  }
}

export async function adminCancelReferral(params: {
  referredUid: string;
  adminNote: string;
}): Promise<void> {
  getAuthenticatedAdminEmail();
  const referralRef = doc(db, 'indicacoes', params.referredUid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(referralRef);
      if (!snap.exists()) {
        throw new Error('Registro de indicação não encontrado.');
      }
      const current = docToReferralRecord(snap.id, snap.data());
      if (current.status === 'validada') {
        throw new Error('Indicações já validadas não podem ser canceladas por esta ação.');
      }
      if (current.status === 'cancelada') {
        throw new Error('Esta indicação já está cancelada.');
      }
      tx.update(referralRef, {
        status: 'cancelada',
        adminNote: sanitizeText(params.adminNote || 'Cancelada na triagem administrativa.', 500),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{') && !error.message.includes('Missing')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `indicacoes/${params.referredUid}`);
  }
}

export async function adminApplyMonthlyCycleConsumption(params: {
  uid: string;
  cyclePeriod: string;
  economicParams?: ReferralEconomicParams;
  customNote?: string;
}): Promise<{ nextBalance: number; cyclePeriod: string }> {
  const adminEmail = getAuthenticatedAdminEmail();
  const economicParams = params.economicParams || DEFAULT_REFERRAL_PARAMS;
  const profileRef = doc(db, 'perfis_indicacao', params.uid);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(profileRef);
      if (!snap.exists()) {
        throw new Error('Perfil do cliente não encontrado.');
      }
      const profile = docToReferralProfile(snap.id, snap.data());
      const res = applyMonthlyConsumption(profile, params.cyclePeriod, economicParams);

      tx.update(profileRef, {
        freeMonthsBalance: res.nextFreeMonthsBalance,
        freeMonthsConsumedTotal: res.nextFreeMonthsConsumedTotal,
        lastMonthAppliedPeriod: res.cyclePeriod,
        updatedAt: serverTimestamp(),
      });

      const ledgerRef = doc(collection(db, 'extrato_indicacoes'));
      tx.set(ledgerRef, {
        uid: profile.uid,
        type: 'month_consumed',
        monthsDelta: -1,
        amountCents: res.amountCents,
        balanceAfterMonths: res.nextFreeMonthsBalance,
        cyclePeriod: res.cyclePeriod,
        referralId: '',
        note: sanitizeText(params.customNote || res.note, 260),
        createdByAdminEmail: adminEmail,
        createdAt: serverTimestamp(),
      });

      return { nextBalance: res.nextFreeMonthsBalance, cyclePeriod: res.cyclePeriod };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{') && !error.message.includes('Missing')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `perfis_indicacao/${params.uid}`);
  }
}

export async function adminApplyMonthlyCycleBatch(params: {
  uids: string[];
  cyclePeriod: string;
  economicParams?: ReferralEconomicParams;
}): Promise<{ appliedCount: number; skippedCount: number }> {
  let appliedCount = 0;
  let skippedCount = 0;
  for (const uid of params.uids) {
    try {
      await adminApplyMonthlyCycleConsumption({
        uid,
        cyclePeriod: params.cyclePeriod,
        economicParams: params.economicParams,
      });
      appliedCount += 1;
    } catch {
      skippedCount += 1;
    }
  }
  return { appliedCount, skippedCount };
}

export async function adminMarkCommissionPaid(params: {
  uid: string;
  amountCents?: number;
  note?: string;
}): Promise<{ paidCents: number; remainingPendingCents: number }> {
  const adminEmail = getAuthenticatedAdminEmail();
  const profileRef = doc(db, 'perfis_indicacao', params.uid);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(profileRef);
      if (!snap.exists()) {
        throw new Error('Perfil de indicador não encontrado.');
      }
      const profile = docToReferralProfile(snap.id, snap.data());
      if (profile.commissionPendingCents <= 0) {
        throw new Error('Este participante não possui comissões pendentes para liquidar.');
      }

      const payoutCents =
        typeof params.amountCents === 'number' && params.amountCents > 0
          ? Math.min(profile.commissionPendingCents, Math.round(params.amountCents))
          : profile.commissionPendingCents;
      const remainingPendingCents = Math.max(0, profile.commissionPendingCents - payoutCents);

      tx.update(profileRef, {
        commissionPendingCents: remainingPendingCents,
        commissionPaidCents: profile.commissionPaidCents + payoutCents,
        updatedAt: serverTimestamp(),
      });

      const ledgerRef = doc(collection(db, 'extrato_indicacoes'));
      tx.set(ledgerRef, {
        uid: profile.uid,
        type: 'commission_paid',
        monthsDelta: 0,
        amountCents: payoutCents,
        balanceAfterMonths: profile.freeMonthsBalance,
        cyclePeriod: '',
        referralId: '',
        note: sanitizeText(
          params.note || `Baixa de comissão paga: ${formatBrlFromCents(payoutCents)}.`,
          260,
        ),
        createdByAdminEmail: adminEmail,
        createdAt: serverTimestamp(),
      });

      return { paidCents: payoutCents, remainingPendingCents };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{') && !error.message.includes('Missing')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `perfis_indicacao/${params.uid}`);
  }
}

export async function adminSetReferrerSiteStatus(params: {
  uid: string;
  hasActiveSite: boolean;
  note?: string;
}): Promise<void> {
  const adminEmail = getAuthenticatedAdminEmail();
  const profileRef = doc(db, 'perfis_indicacao', params.uid);
  const nextTier: ReferralTierType = params.hasActiveSite ? 'cliente' : 'nao_cliente';

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(profileRef);
      if (!snap.exists()) {
        throw new Error('Perfil de indicação não encontrado.');
      }
      const profile = docToReferralProfile(snap.id, snap.data());
      if (profile.hasActiveSite === params.hasActiveSite && profile.tierType === nextTier) {
        return;
      }

      tx.update(profileRef, {
        hasActiveSite: params.hasActiveSite,
        tierType: nextTier,
        updatedAt: serverTimestamp(),
      });

      const ledgerRef = doc(collection(db, 'extrato_indicacoes'));
      tx.set(ledgerRef, {
        uid: profile.uid,
        type: 'adjustment',
        monthsDelta: 0,
        amountCents: 0,
        balanceAfterMonths: profile.freeMonthsBalance,
        cyclePeriod: '',
        referralId: '',
        note: sanitizeText(
          params.note ||
            (params.hasActiveSite
              ? 'Perfil promovido para Cliente Ativo (tanque 0-6 meses + 10%).'
              : 'Perfil alterado para Não-Cliente (faixa 5%).'),
          260,
        ),
        createdByAdminEmail: adminEmail,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{') && !error.message.includes('Missing')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `perfis_indicacao/${params.uid}`);
  }
}

export async function syncAdminClientSiteStatusFromProject(
  ownerUid: string,
  projectStatus: string,
): Promise<void> {
  if (!ownerUid) return;
  if (
    projectStatus !== 'aguardando_aprovacao' &&
    projectStatus !== 'aprovado' &&
    projectStatus !== 'em_producao' &&
    projectStatus !== 'entregue'
  ) {
    return;
  }
  try {
    const snap = await getDoc(doc(db, 'perfis_indicacao', ownerUid));
    if (!snap.exists()) return;
    if (snap.data().hasActiveSite) return;
    await adminSetReferrerSiteStatus({
      uid: ownerUid,
      hasActiveSite: true,
      note: 'Promovido automaticamente para Cliente Ativo após avanço do projeto.',
    });
  } catch {
    // Best-effort promotion when admin advances project
  }
}
