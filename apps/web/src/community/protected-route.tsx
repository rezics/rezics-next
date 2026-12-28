import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { isNotFound, notFound, useLocation, useRouter } from '@tanstack/react-router';
import { useEffect, useRef, type ReactElement } from 'react';
import { useSession } from '../session/query';
import { browserObservation } from '../reader/lifetime/index';
import { personalRead } from '../session/reading-policy';
import type { ReadCredentialMode } from '../reader/lifetime/contract';
import { NotFoundPage } from '../shell/route-state';
import { PendingPage } from '../shell/pending';

/** An anonymous miss can be retried once by the current browser reader. SSR stays anonymous. */
export async function readCommunityRoute<T>(
  client: QueryClient,
  mode: ReadCredentialMode,
  read: (credentialMode: ReadCredentialMode, expectedReaderSubject?: string) => Promise<T>,
): Promise<T> {
  if (!personalRead.enabled) return read(mode);
  const source = browserObservation(client);
  if (mode === 'anonymous') {
    try {
      return await read(mode);
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  }
  // The root can also start a session read directly after an anonymous document miss.
  // Both paths must finish a miss for this reader even if the router remounts the fallback.
  const before = source.getSnapshot();
  if (before.state !== 'signed-in') {
    if (mode === 'anonymous') throw notFound();
    return read(mode);
  }
  const current = () => {
    const after = source.getSnapshot();
    return after.state === 'signed-in' && after.observation.id === before.observation.id;
  };
  try {
    const value = await read('session', before.observation.subject);
    if (!current()) throw notFound();
    return value;
  } catch (error) {
    if (!current()) throw notFound();
    if (!isNotFound(error)) throw error;
    throw notFound({ data: { checkedReader: before.observation.id } });
  }
}

export function CommunityRouteNotFound({ data, children }: { data?: unknown; children?: ReactElement }) {
  const { state } = useSession();
  const client = useQueryClient();
  const router = useRouter();
  const { href } = useLocation();
  const source = browserObservation(client);
  const reader = source.getSnapshot();
  const checked = data && typeof data === 'object' && 'checkedReader' in data ? data.checkedReader : null;
  const readerId = state === 'signed-in' && reader.state === 'signed-in' ? reader.observation.id : null;
  const readKey = readerId === null || readerId === checked ? null : JSON.stringify([href, readerId]);
  const attempted = useRef<string | null>(null);
  useEffect(() => {
    if (!readKey || attempted.current === readKey || router.state.location.href !== href) return;
    // The root owns the initial switch to session credentials.
    if (router.options.context.credentialMode === 'anonymous') return;
    const current = source.getSnapshot();
    if (current.state !== 'signed-in' || current.observation.id !== readerId) return;
    attempted.current = readKey;
    void router.invalidate();
  }, [href, readKey, readerId, router, source]);
  return readKey && attempted.current !== readKey ? <PendingPage /> : (children ?? <NotFoundPage />);
}
