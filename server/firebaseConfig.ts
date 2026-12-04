import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeSingleLine } from '../src/analytics/alertConfig.ts';

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(SERVER_DIR, '..');
export const CLIENTES_ROOT = path.resolve(PROJECT_ROOT, 'clientes');

export const STAGING_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SHARE_TOKEN_RE = /^[a-zA-Z0-9_-]{24,64}$/;
export const DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export const BOOTSTRAPPED_ADMINS = new Set([
  'pclpmarketing@gmail.com',
  'pclpedroso@gmail.com',
]);

export interface FirebaseConfigJson {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseConfigJson | null {
  try {
    const raw = fs.readFileSync(
      path.join(PROJECT_ROOT, 'firebase-applet-config.json'),
      'utf-8',
    );
    return JSON.parse(raw) as FirebaseConfigJson;
  } catch {
    return null;
  }
}

export const firebaseConfig = loadFirebaseConfig();

export function sanitizeLine(value: unknown, maxLen: number): string {
  return sanitizeSingleLine(value, maxLen);
}

export function sanitizeMultiline(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\r/g, '').trim().slice(0, maxLen);
}
