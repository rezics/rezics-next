const key = 'rezics:studio-device-viewer:v1';
type ViewerMarker = { accountId: string | null; authorizationEpoch: string | null; observedAt: number };

export function deviceViewerObservationTime() {
  return performance.timeOrigin + performance.now();
}

function marker(): ViewerMarker | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (
      !value ||
      typeof value !== 'object' ||
      !('observedAt' in value) ||
      typeof value.observedAt !== 'number' ||
      !Number.isFinite(value.observedAt) ||
      !('accountId' in value) ||
      (value.accountId !== null && typeof value.accountId !== 'string') ||
      !('authorizationEpoch' in value) ||
      (value.authorizationEpoch !== null && typeof value.authorizationEpoch !== 'string')
    )
      return null;
    return { accountId: value.accountId, authorizationEpoch: value.authorizationEpoch, observedAt: value.observedAt };
  } catch {
    return null;
  }
}

function store(value: ViewerMarker) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function observeDeviceDraftSession(accountId: string | null, observedAt: number) {
  const current = marker();
  if (!current || observedAt < current.observedAt) return;
  store({
    accountId,
    authorizationEpoch: current.accountId === accountId ? current.authorizationEpoch : null,
    observedAt,
  });
}

/** Call after fresh native admission to the exact current draft. */
export function admitDeviceDraftViewer(accountId: string, authorizationEpoch: string, observedAt: number) {
  const current = marker();
  if (
    current &&
    observedAt < current.observedAt &&
    (current.accountId !== accountId || current.authorizationEpoch !== authorizationEpoch)
  )
    return false;
  return store({ accountId, authorizationEpoch, observedAt: Math.max(observedAt, current?.observedAt ?? 0) });
}

export function deviceDraftViewerMatches(accountId: string, authorizationEpoch: string) {
  const current = marker();
  return current?.accountId === accountId && current.authorizationEpoch === authorizationEpoch;
}

export function observeDeviceDraftViewerChange(notify: () => void) {
  const changed = (event: StorageEvent) => {
    if (event.key === key || event.key === null) notify();
  };
  window.addEventListener('storage', changed);
  return () => window.removeEventListener('storage', changed);
}
