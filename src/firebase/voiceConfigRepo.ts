import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { sanitizeText } from '../analytics/metrics';
import {
  DEFAULT_VOICE_RUNTIME_CONFIG,
  sanitizeVoiceRuntimeConfig,
  type VoiceRuntimeConfig,
} from '../voice/voiceRuntimeConfig';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  tsToMs,
} from './app';
import { getCurrentIdToken } from './auth';

const CONFIG_PATH = 'config_voz/global';

export function subscribeVoiceRuntimeConfig(
  onData: (config: VoiceRuntimeConfig) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'config_voz', 'global'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_VOICE_RUNTIME_CONFIG);
        return;
      }
      const d = snap.data();
      onData(
        sanitizeVoiceRuntimeConfig(d, {
          updatedAtMs: tsToMs(d.updatedAt),
        }),
      );
    },
    () => {
      onData(DEFAULT_VOICE_RUNTIME_CONFIG);
    },
  );
}

export async function saveVoiceRuntimeConfig(
  input: Omit<VoiceRuntimeConfig, 'updatedAtMs' | 'updatedBy'>,
): Promise<VoiceRuntimeConfig> {
  const adminEmail =
    sanitizeText(auth.currentUser?.email?.trim().toLowerCase() || '', 128) || 'admin';
  const nextVersion = Math.max(1, Math.min(1_000_000, Math.round(Number(input.version || 1))));
  const normalized = sanitizeVoiceRuntimeConfig(
    {
      ...input,
      version: nextVersion,
      updatedBy: adminEmail,
    },
    { fallbackToDefaultGuide: false },
  );

  try {
    await setDoc(doc(db, 'config_voz', 'global'), {
      enabled: normalized.enabled,
      version: normalized.version,
      textReplacements: normalized.textReplacements.map((item) => ({
        id: item.id,
        enabled: item.enabled,
        context: item.context,
        from: item.from,
        to: item.to,
      })),
      customRules: normalized.customRules.map((item) => ({
        id: item.id,
        enabled: item.enabled,
        context: item.context,
        matchMode: item.matchMode,
        trigger: item.trigger,
        actionType: item.actionType,
        targetValue: item.targetValue,
        fixedValue: item.fixedValue,
        feedback: item.feedback,
      })),
      aiGuideMarkdown: normalized.aiGuideMarkdown,
      updatedBy: normalized.updatedBy,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, CONFIG_PATH);
  }

  // Best-effort refresh of server-side TTS/Gemini voice cache so updates apply immediately
  try {
    const token = await getCurrentIdToken();
    if (token && typeof fetch === 'function') {
      void fetch('/api/voice/cache-refresh', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  } catch {
    // Ignore non-critical cache refresh failure
  }

  return {
    ...normalized,
    updatedAtMs: Date.now(),
  };
}
