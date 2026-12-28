import { useContext, useMemo, useRef, useSyncExternalStore } from 'react';
import { useQuery, QueryClientContext, QueryClient } from '@tanstack/react-query';
import { operationIsAdmitted } from '../../kernel/exposure';
import type { OperationAdmission } from '../../kernel/exposure';
import { viewerExposureQuery, type ViewerExposure } from '../../kernel/viewer-exposure';
import { browserObservation, type BrowserReader } from '../../reader/lifetime/index';
import { sessionQuery, useSession } from '../../session';
import { getLocale } from '../../paraglide/runtime.js';

type Session = { state?: string; subject?: string | null; csrfToken?: string | null };
type Identity = { subject: string | null; generation: number; lifetime: string; active: boolean };
type Snapshot = {
  identity: Identity;
  observation: BrowserReader | undefined;
  admissionState: OperationAdmission;
  csrfToken: string;
  admitted: boolean;
  canLabel: boolean;
  operations: readonly string[] | undefined;
};
let nextGeneration = 0;
const identity = (subject: string | null): Identity => ({
  subject,
  generation: ++nextGeneration,
  lifetime: crypto.randomUUID(),
  active: true,
});
const serverSnapshot: Snapshot = {
  identity: { subject: null, generation: 0, lifetime: '', active: false },
  observation: undefined,
  admissionState: 'unknown',
  csrfToken: '',
  admitted: false,
  canLabel: false,
  operations: undefined,
};

/** Owning composition only: the shared lifetime supplies the actual enrolled exposure observation. */
function ownerStore(client: QueryClient) {
  const exposure = browserObservation(client);
  let snapshot = { ...serverSnapshot, identity: identity(null) };
  let signature: readonly unknown[] = [];
  let mounted = false;
  let retired = false;
  let publicationQueued = false;
  const listeners = new Set<() => void>();

  function read() {
    if (retired) return snapshot;
    const session = client.getQueryState<Session>(sessionQuery.queryKey);
    const actual = session?.status === 'success' ? session.data : undefined;
    // A failed/removed authority read suspends work without discarding an uncertain command.
    // Only an observed successful identity change or sign-out replaces its owning intent.
    const subject = actual
      ? actual.state === 'signed-in' && typeof actual.subject === 'string' && actual.subject
        ? actual.subject
        : null
      : snapshot.identity.subject;
    if (subject !== snapshot.identity.subject || !snapshot.identity.active) {
      snapshot.identity.active = false;
      snapshot = { ...snapshot, identity: identity(subject), csrfToken: '' };
    }
    const csrf =
      actual?.state === 'signed-in' &&
      actual.subject === subject &&
      typeof actual.csrfToken === 'string' &&
      actual.csrfToken.trim().length > 0
        ? actual.csrfToken
        : null;
    const enrolled = exposure.getSnapshot();
    const observation =
      mounted &&
      actual?.state === 'signed-in' &&
      enrolled.state === 'signed-in' &&
      enrolled.observation.subject === subject
        ? enrolled.observation
        : undefined;
    const key = viewerExposureQuery(observation).queryKey;
    const query = client.getQueryCache().find({ queryKey: key, exact: true });
    const state = query?.state;
    const response = state?.status === 'success' ? (state.data as ViewerExposure | undefined) : undefined;
    const responseCurrent = !!observation && response?.subject === observation.subject;
    const exposureState: OperationAdmission = !observation
      ? 'unknown'
      : state?.status === 'error' || response?.state === 'unavailable'
        ? 'unavailable'
        : !responseCurrent
          ? 'unknown'
          : response?.state === 'denied'
            ? 'denied'
            : response
              ? 'available'
              : 'unknown';
    const groups =
      exposureState === 'available' && response && Array.isArray(response.admitted) ? response.admitted : undefined;
    const admissionState: OperationAdmission =
      exposureState === 'available'
        ? operationIsAdmitted('collection.create', groups)
          ? 'available'
          : 'denied'
        : exposureState;
    const next = [
      mounted,
      snapshot.identity,
      session?.status,
      csrf,
      observation,
      admissionState,
      query,
      state?.status,
      state?.data,
      state?.dataUpdatedAt,
    ];
    if (next.length !== signature.length || next.some((value, index) => value !== signature[index])) {
      signature = next;
      snapshot = {
        identity: snapshot.identity,
        observation,
        admissionState,
        csrfToken: csrf ?? '',
        admitted: !!subject && operationIsAdmitted('collection.get', groups),
        canLabel: !!subject && operationIsAdmitted('library_label.list', groups),
        operations: groups,
      };
    }
    return snapshot;
  }
  function publishLater() {
    if (publicationQueued) return;
    publicationQueued = true;
    queueMicrotask(() => {
      publicationQueued = false;
      listeners.forEach((notify) => notify());
    });
  }
  function changed() {
    const previous = snapshot;
    read();
    if (snapshot !== previous) publishLater();
  }
  return {
    read,
    retire() {
      retired = true;
      snapshot.identity.active = false;
    },
    subscribe(notify: () => void) {
      listeners.add(notify);
      mounted = true;
      // Subscribe to the lifetime first: cache listeners then see its replacement observation,
      // even during a synchronous A-to-B-to-A before React has committed anything.
      const stopLifetime = exposure.subscribe(changed);
      const stopCache = client.getQueryCache().subscribe(changed);
      // Publish the mounted observation after this subscription stack, outside React's render phase.
      const previous = snapshot;
      read();
      if (snapshot !== previous) publishLater();
      return () => {
        listeners.delete(notify);
        stopCache();
        stopLifetime();
        if (!listeners.size) {
          mounted = false;
          snapshot.identity.active = false;
        }
      };
    },
    current(origin: Snapshot) {
      return !retired && mounted && read() === origin && origin.identity.active && origin.admitted;
    },
    owns(origin: Snapshot) {
      return !retired && mounted && read().identity === origin.identity && origin.identity.active;
    },
  };
}

const previewClient = new QueryClient();

/** Authority episodes retire permanently; intent identity survives healthy refresh/admission churn. */
export function useCollectionOwnerCurrent(address: string, _withLabels = false) {
  useSession();
  const client = useContext(QueryClientContext) ?? previewClient;
  const locale = getLocale();
  const store = useMemo(() => ownerStore(client), [client, address, locale]);
  const previous = useRef(store);
  if (previous.current !== store) {
    previous.current.retire();
    previous.current = store;
  }
  const snapshot = useSyncExternalStore(store.subscribe, store.read, () => serverSnapshot);
  useQuery(viewerExposureQuery(snapshot.observation), client);
  const isCurrent = () => store.current(snapshot) && getLocale() === locale;
  return {
    subject: snapshot.identity.subject,
    observation: snapshot.observation,
    admissionState: snapshot.admissionState,
    admitted: snapshot.admitted,
    canLabel: snapshot.canLabel,
    isCurrent,
    isOwnerCurrent: () => store.owns(snapshot) && getLocale() === locale,
    canLabelCurrent: () => isCurrent() && snapshot.canLabel,
    operationCurrent: (operation: Parameters<typeof operationIsAdmitted>[0], write = false) =>
      isCurrent() && (!write || !!snapshot.csrfToken) && operationIsAdmitted(operation, snapshot.operations),
    credential: () => (isCurrent() ? snapshot.csrfToken || null : null),
    csrfToken: snapshot.csrfToken,
    generation: snapshot.identity.generation,
    lifetime: snapshot.identity.lifetime,
  };
}
