import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import {
  publicDiscussionExposureKey,
  publicDiscussionOpen,
  usePublicDiscussionAdmission,
  useOperationAdmission,
} from '../../kernel/exposure';
import { viewerExposureQuery } from '../../kernel/viewer-exposure';
import { browserObservation } from '../../reader/lifetime/index';
import { getLocale } from '../../paraglide/runtime.js';
import { browserSessionOwner } from '../../session/browser-state';
import { useSession } from '../../session/query';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import { hasSubjectAccess } from './linked-subject-trail';

const standaloneSubscribe = () => () => {};
const standaloneCurrent = () => true;
const serverCurrent = () => false;

export type PrivateSelection = { onPrivateRead?: ((href: string | undefined) => void) | undefined };

type Operation = 'realm.discussion_subjects' | 'realm.discussion_classifications' | 'realm.discussion_links';

// Direct Thread reads and both directory sources must retire together with their audience.
export function useClassificationVisit<Private extends { kind: string }, Public extends { kind: string }>(
  realmId: string,
  options: PrivateSelection & {
    operation: Operation;
    publicRealm: boolean;
    target?: string;
    position?: { owner: string; cursor: string } | undefined;
    isCurrent?(): boolean;
    expired?: boolean;
    read(request: { subject: string; locale: string; signal: AbortSignal }, cursor?: string): Promise<Private>;
    readPublic(
      request: { subject: string | null; locale: string; signal: AbortSignal },
      cursor?: string,
    ): Promise<Public>;
  },
) {
  const { publicHref: origin, state } = useLocation();
  const url = new URL(origin, 'https://rezics.invalid');
  const path = url.pathname;
  const router = useRouter();
  const client = useQueryClient();
  const session = useSession();
  const privateAdmission = useOperationAdmission(options.operation, undefined, true);
  const lifetime = useRealmPageLifetime();
  const pageCurrent = useSyncExternalStore(
    lifetime?.subscribe ?? standaloneSubscribe,
    lifetime?.current ?? standaloneCurrent,
    serverCurrent,
  );
  const readers = browserObservation(client);
  const reader = useSyncExternalStore(readers.subscribe, readers.getSnapshot, readers.getServerSnapshot);
  const viewer =
    reader.state === 'signed-in' && session.state === 'signed-in' && session.subject === reader.observation.subject
      ? reader.observation
      : undefined;
  // Select an endpoint once from current admission. A refused request never switches credentials or routes.
  const publicRead =
    options.publicRealm &&
    ((reader.state === 'signed-out' && session.state === 'signed-out') || (!!viewer && privateAdmission === 'denied'));
  const publicAdmission = usePublicDiscussionAdmission(publicRead);
  const admission = publicRead ? publicAdmission : privateAdmission;
  const ownerState = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const incarnation = viewer?.id ?? ownerState.revision;
  const locale = getLocale();
  const queryKey = [
    options.operation,
    options.target,
    realmId,
    locale,
    origin,
    state.__TSR_key,
    lifetime?.admission.readId,
    viewer?.subject,
    options.publicRealm,
    publicRead,
    incarnation,
  ];
  // A composer can advance privately within this visit, without borrowing a cursor from the return URL.
  const positionOwner = JSON.stringify(queryKey);
  const cursor = options.position?.owner === positionOwner ? options.position.cursor : undefined;
  if (cursor) queryKey.push(cursor);

  function current() {
    const observed = readers.getSnapshot();
    if (
      observed !== reader ||
      (!viewer && (reader.state !== 'signed-out' || browserSessionOwner.getSnapshot() !== ownerState)) ||
      (options.isCurrent && !options.isCurrent()) ||
      getLocale() !== locale ||
      router.latestLocation.publicHref !== origin ||
      router.latestLocation.state.__TSR_key !== state.__TSR_key ||
      (lifetime && (!lifetime.current() || lifetime.admission.realmId !== realmId))
    )
      return false;
    if (publicRead)
      return publicDiscussionOpen(client) && (!viewer || !hasSubjectAccess(client, viewer, options.operation));
    return !!viewer && hasSubjectAccess(client, viewer, options.operation);
  }

  const admitted = admission === 'available' && pageCurrent && current();
  const enabled = admitted && !options.expired;
  const loaded = useQuery<Private | Public | { kind: 'denied'; refreshExposure?: true }>({
    queryKey,
    queryFn: async ({ signal }) => {
      if (!current()) return { kind: 'denied' as const };
      const result = publicRead
        ? await options.readPublic({ subject: viewer?.subject ?? null, locale, signal }, cursor)
        : await options.read({ subject: viewer!.subject, locale, signal }, cursor);
      signal.throwIfAborted();
      return current() ? result : { kind: 'denied' as const };
    },
    enabled,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const result = loaded.data;
  const ownerForPath = (directory: string) =>
    JSON.stringify([realmId, directory, locale, viewer?.subject, options.publicRealm, publicRead, incarnation]);
  const owner = ownerForPath(path);
  const refreshed = useRef<string | null>(null);
  useEffect(() => {
    if (
      result?.kind !== 'denied' ||
      !('refreshExposure' in result) ||
      !result.refreshExposure ||
      refreshed.current === owner
    )
      return;
    refreshed.current = owner;
    if (viewer) void client.invalidateQueries({ queryKey: viewerExposureQuery(viewer).queryKey, exact: true });
    if (publicRead) void client.invalidateQueries({ queryKey: publicDiscussionExposureKey, exact: true });
  }, [client, result, viewer, publicRead, owner]);

  function resultCurrent() {
    const active = client.getQueryState(queryKey);
    return (
      current() &&
      active?.data === result &&
      active?.fetchStatus === 'idle' &&
      active.dataUpdatedAt === loaded.dataUpdatedAt &&
      !active.isInvalidated
    );
  }

  // After an uncertain command one fresh private snapshot can establish
  // the visible state, never the receipt. A transient read failure must
  // not unmount the pending editor or erase its exact retry key.
  const observing = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => observing.current?.abort(), [enabled, positionOwner, cursor]);
  async function observePrivate() {
    if (!enabled || publicRead || !viewer || !resultCurrent() || document.hidden || !navigator.onLine) return;
    const controller = new AbortController();
    observing.current?.abort();
    observing.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    const fresh = await options.read({ subject: viewer.subject, locale, signal }, cursor).catch(() => undefined);
    if (!fresh || signal.aborted || !resultCurrent() || (fresh.kind !== 'ready' && fresh.kind !== 'denied')) return;
    client.setQueryData(queryKey, fresh);
    return fresh;
  }

  // Keep protected filters out of the header's composer and management links until the list confirms them.
  const { onPrivateRead } = options;
  const confirmed = !options.publicRealm && enabled && loaded.isSuccess && result?.kind === 'ready' && resultCurrent();
  useLayoutEffect(() => {
    if (!onPrivateRead || !confirmed) return;
    onPrivateRead(origin);
    return () => onPrivateRead(undefined);
  }, [confirmed, onPrivateRead, origin]);

  const closed = admission === 'denied' || admission === 'unavailable' || !!options.expired;
  const settled = closed || (enabled && !loaded.isPending && !loaded.isFetching);
  return {
    admitted,
    admission,
    client,
    closed,
    current,
    enabled,
    loaded,
    locale,
    origin,
    owner,
    observePrivate,
    ownerForPath,
    positionOwner,
    publicRead,
    reader,
    path,
    result,
    resultCurrent,
    readVersion: () => client.getQueryState(queryKey)?.dataUpdateCount ?? 0,
    router,
    session,
    sessionOwner: ownerState,
    settled,
    state,
    viewer,
  };
}
