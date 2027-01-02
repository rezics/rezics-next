import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { readerSessionSource, sessionStateSnapshot, type ReaderSessionSource } from '../../reader/lifetime';
import { sessionQuery, useSession } from '../../session/query';
import { routedId } from '../reference';
import { readAccountErasure } from './actions';
import { ErasureProgressView } from './view';
import { ErasureReader } from './reader';

export function AccountErasurePage({ accountId }: { accountId: string }) {
  const session = useSession();
  const client = useQueryClient();
  const location = useLocation();
  // Observe the managed session without starting a second discovery request.
  const source = readerSessionSource(client);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const sessionRead = sessionStateSnapshot(client);
  const reading = sessionRead?.fetchStatus !== undefined && sessionRead.fetchStatus !== 'idle';
  const failed = sessionRead?.status === 'error' || sessionRead?.isInvalidated;
  const returnTo = location.publicHref;
  const viewerId = session.state === 'signed-in' && routedId(session.subject) ? session.subject : null;
  const binding = source.read();
  const current =
    routedId(accountId) && viewerId !== null && binding?.state === 'signed-in' && binding.subject === viewerId;
  const unavailable = failed || session.state === 'unavailable' || (session.state === 'signed-in' && !current);
  return current ? (
    <BoundErasure
      key={`${accountId}:${viewerId}:${revision}`}
      accountId={accountId}
      viewerId={viewerId}
      source={source}
      revision={revision}
      returnTo={returnTo}
    />
  ) : (
    <ErasureProgressView
      page={{
        status: reading
          ? 'loading'
          : unavailable
            ? 'unavailable'
            : session.state === 'signed-out'
              ? 'signed-out'
              : 'loading',
      }}
      returnTo={returnTo}
      sessionRecovery={unavailable || reading}
      reload={
        unavailable || reading
          ? () => {
              // Infinity freshness must not turn this deliberate retry into a cached unavailable result.
              // fetchQuery shares any in-flight session discovery; it never retries cleanup work.
              void client.fetchQuery({ ...sessionQuery, staleTime: 0 }).catch(() => {});
            }
          : undefined
      }
    />
  );
}
function BoundErasure({
  accountId,
  viewerId,
  source,
  revision,
  returnTo,
}: {
  accountId: string;
  viewerId: string;
  source: ReaderSessionSource;
  revision: number;
  returnTo: string;
}) {
  // Distinct providers can have the same viewer and revision. Never reuse a reader across sources.
  const { reader, lifetime } = useMemo(() => {
    const lifetime = { mount: AbortSignal.abort() };
    const reader = new ErasureReader(
      { accountId, viewerId },
      () => readAccountErasure({ data: { accountId, viewerId }, signal: lifetime.mount }),
      () => !lifetime.mount.aborted && source.snapshot() === revision && source.read()?.subject === viewerId,
    );
    return { reader, lifetime };
  }, [accountId, viewerId, source, revision]);
  useEffect(() => {
    const mount = new AbortController();
    lifetime.mount = mount.signal;
    // Invalidate immediately, including a session loss and recovery batched into one React render.
    const unsubscribe = source.subscribe(() => reader.clearIfStale());
    // Defer dispatch until a StrictMode effect reconnect has released its first mount.
    queueMicrotask(() => {
      if (!mount.signal.aborted) void reader.reload();
    });
    return () => {
      mount.abort();
      unsubscribe();
      reader.clear();
    };
  }, [source, reader, lifetime]);
  const page = useSyncExternalStore(reader.subscribe, reader.snapshot, reader.snapshot);
  const delay = reader.followDelay();
  useVisibleRead(page, delay, () => void reader.follow(page));
  const complete = page.status === 'ready' && page.value.state === 'complete';
  return (
    <ErasureProgressView
      page={page}
      returnTo={returnTo}
      following={delay !== null}
      reload={delay === null && !complete ? () => void reader.reload() : undefined}
    />
  );
}
