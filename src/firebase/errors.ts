export function formatFirestoreActionError(err: unknown, fallback: string): string {
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  let innerError = rawMessage;
  let contextTag = '';
  try {
    const parsed = JSON.parse(rawMessage) as {
      error?: unknown;
      operationType?: unknown;
      path?: unknown;
    };
    if (typeof parsed?.error === 'string' && parsed.error.trim()) {
      innerError = parsed.error;
    }
    const op = typeof parsed?.operationType === 'string' ? parsed.operationType : '';
    const docPath = typeof parsed?.path === 'string' ? parsed.path : '';
    if (op || docPath) {
      contextTag = ` [${[op, docPath].filter(Boolean).join(' · ')}]`;
    }
  } catch {
    // Keep rawMessage when error is not structured FirestoreErrorInfo JSON
  }

  const lower = innerError.toLowerCase();
  if (lower.includes('sessão administrativa expirada')) {
    return innerError;
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return `${fallback} Permissão negada no Firestore${contextTag} (verifique suas permissões e se as regras atualizadas de firestore.rules foram publicadas).`;
  }
  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return `${fallback} Cota gratuita diária do Firestore excedida${contextTag}.`;
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return `${fallback} Sem conexão com o Firestore no momento${contextTag}. Recarregue a página e tente novamente.`;
  }
  return innerError && innerError !== fallback
    ? `${fallback}${contextTag} (${innerError})`
    : `${fallback}${contextTag}`;
}
