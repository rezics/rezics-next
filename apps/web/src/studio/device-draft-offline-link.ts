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

export type DeviceDraftOfflinePreparation = 'ready' | 'failed' | 'cancelled';

/** Observe the worker returned for this registration, independently of the Studio document's scope. */
export function prepareDeviceDraftOffline(
  signal: AbortSignal,
  container?: Pick<ServiceWorkerContainer, 'register'>,
): Promise<DeviceDraftOfflinePreparation> {
  if (signal.aborted) return Promise.resolve('cancelled');
  return new Promise((resolve) => {
    let worker: ServiceWorker | undefined;
    let finished = false;

    function finish(result: DeviceDraftOfflinePreparation) {
      if (finished) return;
      finished = true;
      worker?.removeEventListener('statechange', changed);
      signal.removeEventListener('abort', cancelled);
      resolve(result);
    }

    function changed() {
      if (worker?.state === 'activated') finish('ready');
      if (worker?.state === 'redundant') finish('failed');
    }

    function cancelled() {
      finish('cancelled');
    }

    async function register() {
      try {
        const source = container ?? (typeof navigator === 'undefined' ? undefined : navigator.serviceWorker);
        if (!source) return finish('failed');
        const registration = await source.register(shell + 'worker.js', { scope: shell });
        if (finished) return;
        worker = registration.installing ?? registration.waiting ?? registration.active ?? undefined;
        if (!worker) return finish('failed');
        worker.addEventListener('statechange', changed);
        changed();
      } catch {
        finish('failed');
      }
    }

    signal.addEventListener('abort', cancelled, { once: true });
    void register();
  });
}
