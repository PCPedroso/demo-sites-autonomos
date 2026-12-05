import {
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
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { sanitizeText } from '../analytics/metrics';
import {
  getEffectiveProfessionLabel,
  sanitizeProjectBriefing,
  sanitizeShareToken,
  sanitizeStagingSlug,
  type ProjectBriefing,
  type ProjectBriefingInput,
  type StagingShareLinkRecord,
} from '../projects/projectBriefing';
import { auth, db, handleFirestoreError, OperationType, tsToMs } from './app';
import { getCurrentIdToken } from './auth';
import {
  markReferralBriefingSubmitted,
  syncAdminClientSiteStatusFromProject,
} from './referralsRepo';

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

    void markReferralBriefingSubmitted({
      userUid: user.uid,
      projectId: docRef.id,
      requestCode: normalized.requestCode,
      referredName: normalized.displayName || normalized.ownerName || 'Cliente',
    });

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
    void syncAdminClientSiteStatusFromProject(normalized.ownerUid, normalized.status);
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
