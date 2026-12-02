import { deviceDraftAddress, type DeviceDraftScope } from './device-draft';

const shell = '/studio-offline/';

export function deviceDraftOfflineHref(scope: DeviceDraftScope) {
  const { accountId, authorizationEpoch, projectId, postId } = scope;
  return shell + '#' + new URLSearchParams({ accountId, authorizationEpoch, projectId, postId });
}

export function deviceDraftOfflineScope(hash: string): DeviceDraftScope | null {
  if (hash.length > 2_048) return null;
  const params = new URLSearchParams(hash.slice(1));
  const names = ['accountId', 'authorizationEpoch', 'projectId', 'postId'] as const;
  if (params.size !== names.length || names.some((name) => params.getAll(name).length !== 1)) return null;
  const scope = {
    accountId: params.get('accountId')!,
    authorizationEpoch: params.get('authorizationEpoch')!,
    projectId: params.get('projectId')!,
    postId: params.get('postId')!,
  };
  return deviceDraftAddress(scope) ? scope : null;
}

export async function prepareDeviceDraftOffline(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  try {
    const registration = await navigator.serviceWorker.register(shell + 'worker.js', { scope: shell });
    const worker = registration.installing ?? registration.waiting ?? registration.active;
    if (!worker) return false;
    if (worker.state === 'activated') return true;
    // The online Studio document is outside the service worker scope.
    return await new Promise<boolean>((resolve) => {
      const finish = (ready: boolean) => {
        worker.removeEventListener('statechange', changed);
        window.clearTimeout(timer);
        resolve(ready);
      };
      const changed = () => {
        if (worker.state === 'activated') finish(true);
        if (worker.state === 'redundant') finish(false);
      };
      const timer = window.setTimeout(() => finish(false), 15_000);
      worker.addEventListener('statechange', changed);
      changed();
    });
  } catch {
    return false;
  }
}
