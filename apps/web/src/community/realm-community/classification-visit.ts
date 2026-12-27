import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useEffect, useSyncExternalStore } from 'react';
import { useOperationAdmission } from '../../kernel/exposure';
import { viewerExposureLifetime, viewerExposureQuery } from '../../kernel/viewer-exposure';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import { hasSubjectAccess } from './linked-subject-trail';

const standaloneSubscribe = () => () => {};
const standaloneCurrent = () => true;
const serverCurrent = () => false;

type Operation = 'realm.discussion_subjects' | 'realm.discussion_classifications';

// Direct Thread reads and both directory sources must retire together with their audience.
export function useClassificationVisit<Result extends { kind: string }>(
  realmId: string,
  options: {
    operation: Operation;
    target?: string;
    isCurrent?(): boolean;
    expired?: boolean;
    read(request: { subject: string; locale: string; signal: AbortSignal }): Promise<Result>;
  },
) {
  const { publicHref: origin, state } = useLocation();
  const url = new URL(origin, 'https://rezics.invalid');
  const path = url.pathname;
  const router = useRouter();
  const client = useQueryClient();
  const session = useSession();
  const admission = useOperationAdmission(options.operation, undefined, true);
  const lifetime = useRealmPageLifetime();
  const pageCurrent = useSyncExternalStore(
    lifetime?.subscribe ?? standaloneSubscribe,
    lifetime?.current ?? standaloneCurrent,
    serverCurrent,
  );
  const readers = viewerExposureLifetime(client);
  const reader = useSyncExternalStore(readers.subscribe, readers.getSnapshot, readers.getServerSnapshot);
  const viewer =
    reader.state === 'signed-in' && session.state === 'signed-in' && session.subject === reader.observation.subject
      ? reader.observation
      : undefined;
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
    viewer?.id,
  ];

  function current() {
    const observed = readers.getSnapshot();
    if (
      !viewer ||
      (options.isCurrent && !options.isCurrent()) ||
      observed.state !== 'signed-in' ||
      observed.observation !== viewer ||
      getLocale() !== locale ||
      router.latestLocation.publicHref !== origin ||
      router.latestLocation.state.__TSR_key !== state.__TSR_key ||
      (lifetime && (!lifetime.current() || lifetime.admission.realmId !== realmId))
    )
      return false;
    return hasSubjectAccess(client, viewer, options.operation);
  }

  const admitted = admission === 'available' && pageCurrent && current();
  const enabled = admitted && !options.expired;
  const loaded = useQuery<Result | { kind: 'denied'; refreshExposure?: true }>({
    queryKey,
    queryFn: async ({ signal }) => {
      if (!viewer || !current()) return { kind: 'denied' as const };
      const result = await options.read({ subject: viewer.subject, locale, signal });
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
  useEffect(() => {
    if (result?.kind === 'denied' && 'refreshExposure' in result && result.refreshExposure && viewer)
      void client.invalidateQueries({ queryKey: viewerExposureQuery(viewer).queryKey, exact: true });
  }, [client, result, viewer]);

  function resultCurrent() {
    const active = client.getQueryState(queryKey);
    return current() && active?.data === result && active?.fetchStatus === 'idle' && !active.isInvalidated;
  }

  const owner = JSON.stringify([realmId, path, locale, viewer?.subject, viewer?.id]);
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
    path,
    result,
    resultCurrent,
    router,
    session,
    settled,
    state,
    viewer,
  };
}
