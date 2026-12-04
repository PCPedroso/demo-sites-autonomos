import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAILS,
  db,
  handleFirestoreError,
  OperationType,
} from './app';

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
