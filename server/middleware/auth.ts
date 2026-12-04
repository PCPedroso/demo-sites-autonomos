import type { NextFunction, Request, Response } from 'express';
import {
  BOOTSTRAPPED_ADMINS,
  firebaseConfig,
  sanitizeLine,
} from '../firebaseConfig.ts';

export interface SignedInUser {
  uid: string;
  email: string;
  name: string;
  idToken: string;
}

export async function verifySignedInUserBearer(
  authHeader: string | undefined,
): Promise<SignedInUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ') || !firebaseConfig?.apiKey) {
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!lookupRes.ok) return null;
    const data = (await lookupRes.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
      }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user?.email || !user.emailVerified) return null;
    return {
      uid: user.localId,
      email: user.email.trim().toLowerCase(),
      name: sanitizeLine(user.displayName || user.email, 120),
      idToken,
    };
  } catch {
    return null;
  }
}

export async function verifyAdminBearer(
  authHeader: string | undefined,
): Promise<string | null> {
  const signedUser = await verifySignedInUserBearer(authHeader);
  if (!signedUser || !firebaseConfig?.projectId) {
    return null;
  }
  if (BOOTSTRAPPED_ADMINS.has(signedUser.email)) {
    return signedUser.email;
  }

  try {
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const fsRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/admins_autorizados/${encodeURIComponent(signedUser.email)}`,
      {
        headers: { Authorization: `Bearer ${signedUser.idToken}` },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!fsRes.ok) return null;
    const docData = (await fsRes.json()) as {
      fields?: { active?: { booleanValue?: boolean } };
    };
    return docData.fields?.active?.booleanValue === true ? signedUser.email : null;
  } catch {
    return null;
  }
}

export function requireSignedInUser(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  void verifySignedInUserBearer(req.headers.authorization).then((signedUser) => {
    if (!signedUser) {
      res.status(401).json({ ok: false, error: 'Autenticação Google obrigatória.' });
      return;
    }
    res.locals.signedUser = signedUser;
    next();
  });
}

export function requireAdmin(
  forbiddenMessage = 'Acesso administrativo obrigatório.',
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    void verifyAdminBearer(req.headers.authorization).then((adminEmail) => {
      if (!adminEmail) {
        res.status(403).json({ ok: false, error: forbiddenMessage });
        return;
      }
      res.locals.adminEmail = adminEmail;
      next();
    });
  };
}

export function getSignedUser(res: Response): SignedInUser {
  return res.locals.signedUser as SignedInUser;
}

export function getAdminEmail(res: Response): string {
  return res.locals.adminEmail as string;
}
