import type { Response } from 'express';
import path from 'node:path';
import {
  sanitizeProjectBriefing,
  type ProjectBriefingInput,
} from '../../src/projects/projectBriefing.ts';
import { decodeFirestoreRestFields } from '../../src/projects/stagingHydrator.ts';
import {
  CLIENTES_ROOT,
  DOC_ID_RE,
  SHARE_TOKEN_RE,
  STAGING_SLUG_RE,
  firebaseConfig,
} from '../firebaseConfig.ts';

export function resolveSafeStagingFile(slug: string, relativeFilePath: string): string | null {
  if (!slug || slug.length > 80 || !STAGING_SLUG_RE.test(slug)) {
    return null;
  }
  const normalizedRel = relativeFilePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalizedRel || normalizedRel.includes('..') || normalizedRel.includes('\0')) {
    return null;
  }
  const slugDir = path.resolve(CLIENTES_ROOT, slug);
  if (!slugDir.startsWith(CLIENTES_ROOT + path.sep)) {
    return null;
  }
  const resolved = path.resolve(slugDir, normalizedRel);
  if (!resolved.startsWith(slugDir + path.sep)) {
    return null;
  }
  return resolved;
}

export function getStagingAssetMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.js':
    case '.mjs':
      return 'application/javascript; charset=utf-8';
    case '.json':
      return 'application/json; charset=utf-8';
    case '.svg':
      return 'image/svg+xml';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.ico':
      return 'image/x-icon';
    case '.woff2':
      return 'font/woff2';
    default:
      return 'application/octet-stream';
  }
}

export function setStagingSecurityHeaders(res: Response): void {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

export function rewriteRelativeStagingAssets(html: string, assetPrefix: string): string {
  return html.replace(/(href|src)=(["'])\.\/assets\//gi, `$1=$2${assetPrefix}/assets/`);
}

async function fetchFirestoreDocumentFields(
  relativeDocPath: string,
  idToken: string,
): Promise<{ ok: boolean; status: number; fields: Record<string, unknown> }> {
  if (!firebaseConfig?.projectId) {
    return { ok: false, status: 500, fields: {} };
  }
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/${relativeDocPath}`;
  try {
    const fsRes = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!fsRes.ok) {
      return { ok: false, status: fsRes.status, fields: {} };
    }
    const docData = (await fsRes.json()) as {
      fields?: Record<string, never>;
    };
    return {
      ok: true,
      status: 200,
      fields: decodeFirestoreRestFields(docData.fields),
    };
  } catch {
    return { ok: false, status: 502, fields: {} };
  }
}

export async function fetchStagingSlugForRequest(
  requestId: string,
  idToken: string,
  includeBriefing = false,
): Promise<{
  status: number;
  stagingSlug: string;
  briefing: ProjectBriefingInput | null;
  partnerReferralCode: string;
}> {
  if (!firebaseConfig?.projectId || !DOC_ID_RE.test(requestId)) {
    return { status: 400, stagingSlug: '', briefing: null, partnerReferralCode: '' };
  }
  const basePath = `solicitacoes_projeto/${encodeURIComponent(requestId)}`;
  const parentDoc = await fetchFirestoreDocumentFields(basePath, idToken);
  if (!parentDoc.ok) {
    return {
      status: parentDoc.status === 404 ? 404 : parentDoc.status === 502 ? 502 : 403,
      stagingSlug: '',
      briefing: null,
      partnerReferralCode: '',
    };
  }
  const rawSlug =
    typeof parentDoc.fields.stagingSlug === 'string'
      ? parentDoc.fields.stagingSlug.trim()
      : '';
  if (!rawSlug || !STAGING_SLUG_RE.test(rawSlug)) {
    return { status: 404, stagingSlug: '', briefing: null, partnerReferralCode: '' };
  }
  if (!includeBriefing) {
    return { status: 200, stagingSlug: rawSlug, briefing: null, partnerReferralCode: '' };
  }
  const ownerUid =
    typeof parentDoc.fields.ownerUid === 'string' ? parentDoc.fields.ownerUid.trim() : '';
  const [contentDoc, visualDoc, referralProfileDoc] = await Promise.all([
    fetchFirestoreDocumentFields(`${basePath}/briefing/conteudo`, idToken),
    fetchFirestoreDocumentFields(`${basePath}/briefing/visual`, idToken),
    ownerUid && DOC_ID_RE.test(ownerUid)
      ? fetchFirestoreDocumentFields(`perfis_indicacao/${encodeURIComponent(ownerUid)}`, idToken)
      : Promise.resolve({ ok: false, status: 404, fields: {} as Record<string, unknown> }),
  ]);
  const partnerReferralCode =
    referralProfileDoc.ok && typeof referralProfileDoc.fields.myCode === 'string'
      ? referralProfileDoc.fields.myCode.trim()
      : '';
  const merged = {
    ...parentDoc.fields,
    ...(contentDoc.ok ? contentDoc.fields : {}),
    ...(visualDoc.ok ? visualDoc.fields : {}),
  } as Partial<ProjectBriefingInput>;
  return {
    status: 200,
    stagingSlug: rawSlug,
    briefing: sanitizeProjectBriefing(merged),
    partnerReferralCode,
  };
}

export async function fetchShareLinkDoc(
  shareToken: string,
): Promise<{ active: boolean; stagingSlug: string } | null> {
  if (!firebaseConfig?.projectId || !firebaseConfig?.apiKey || !SHARE_TOKEN_RE.test(shareToken)) {
    return null;
  }
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/homologacao_links/${encodeURIComponent(shareToken)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  try {
    const fsRes = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!fsRes.ok) return null;
    const docData = (await fsRes.json()) as {
      fields?: {
        active?: { booleanValue?: boolean };
        stagingSlug?: { stringValue?: string };
      };
    };
    const slug = docData.fields?.stagingSlug?.stringValue?.trim() || '';
    const active = docData.fields?.active?.booleanValue === true;
    if (!slug || !STAGING_SLUG_RE.test(slug)) return null;
    return { active, stagingSlug: slug };
  } catch {
    return null;
  }
}

export function buildUnavailableStagingPage(title: string, description: string): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${title}</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:1.5rem;background:#0B1120;color:#F1F5F9;font-family:system-ui,sans-serif}main{max-width:28rem;width:100%;background:#131C31;border:1px solid #334155;border-radius:1rem;padding:1.5rem}h1{margin:0 0 .5rem;font-size:1.15rem}p{margin:0;color:#CBD5E1;font-size:.92rem;line-height:1.5}</style></head><body><main><h1>${title}</h1><p>${description}</p></main></body></html>`;
}
