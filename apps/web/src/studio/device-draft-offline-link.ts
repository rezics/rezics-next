import { deviceDraftAddress, type DeviceDraftScope } from './device-draft';

const shell = '/studio-offline/';
const script = shell + 'worker.js';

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

/** Report the usable scoped worker separately from the outcome of this installation or update. */
export function prepareDeviceDraftOffline(
  signal: AbortSignal,
  onAvailability: (available: boolean) => void,
  container?: Pick<ServiceWorkerContainer, 'getRegistration' | 'register'>,
): Promise<DeviceDraftOfflinePreparation> {
  if (signal.aborted) return Promise.resolve('cancelled');
  return new Promise((resolve) => {
    let registration: ServiceWorkerRegistration | undefined;
    let incumbent: ServiceWorker | null = null;
    let worker: ServiceWorker | undefined;
    let available: boolean | undefined;
    let finished = false;

    function reportAvailability(next: boolean) {
      if (available === next) return;
      available = next;
      onAvailability(next);
    }

    function finish(result: DeviceDraftOfflinePreparation) {
      if (finished) return;
      finished = true;
      registration?.removeEventListener('updatefound', updateFound);
      worker?.removeEventListener('statechange', changed);
      signal.removeEventListener('abort', cancelled);
      if (result === 'ready') reportAvailability(true);
      resolve(result);
    }

    function changed() {
      if (worker?.state === 'activated') finish('ready');
      if (worker?.state === 'redundant') finish('failed');
    }

    function cancelled() {
      finish('cancelled');
    }

    function watch(candidate: ServiceWorker | null | undefined) {
      if (!candidate || worker || finished) return;
      worker = candidate;
      worker.addEventListener('statechange', changed);
      changed();
    }

    function updateFound() {
      if (!registration) return;
      const { installing, waiting, active } = registration;
      watch(installing ?? waiting ?? (active !== incumbent ? active : null));
    }

    async function prepare() {
      try {
        const source = container ?? (typeof navigator === 'undefined' ? undefined : navigator.serviceWorker);
        if (!source) return finish('failed');
        const existing = await source.getRegistration(shell);
        if (finished) return;
        const existingWorker = existing?.installing ?? existing?.waiting ?? existing?.active;
        if (
          existing &&
          existing.scope === new URL(shell, existing.scope).href &&
          existingWorker?.scriptURL === new URL(script, existing.scope).href
        ) {
          registration = existing;
          incumbent = existing.active;
          reportAvailability(incumbent?.state === 'activated' && incumbent.scriptURL === existingWorker.scriptURL);
          registration.addEventListener('updatefound', updateFound);
          updateFound();
          if (worker) return;
          if (incumbent?.state === 'activating') return watch(incumbent);
          // Registering an unchanged address can return the incumbent after a failed update.
          await registration.update();
          if (finished || worker) return;
          updateFound();
          if (worker) return;
        } else {
          reportAvailability(false);
          const registered = await source.register(script, { scope: shell });
          if (finished) return;
          registration = registered;
          reportAvailability(registered.active?.state === 'activated');
        }
        const candidate = registration.installing ?? registration.waiting ?? registration.active;
        if (candidate) watch(candidate);
        else finish('failed');
      } catch {
        if (!worker) finish('failed');
      }
    }

    signal.addEventListener('abort', cancelled, { once: true });
    void prepare();
  });
}
