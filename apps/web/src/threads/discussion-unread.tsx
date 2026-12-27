import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useMemo, useSyncExternalStore } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, browserSessionOwner, sessionCsrfToken } from '../reader/lifetime';
import { ThreadUnread, ThreadUnreadProvider } from './thread-unread';

/** A result can offer a private point read. The list never loads the account's marker inventory. */
export function DiscussionUnread({
  thread,
  reader,
  origin,
  placeReturn,
  subjectReturn,
}: {
  thread: { id: string; title?: string | null };
  reader: string | null;
  origin: { key: string; isCurrent(): boolean };
  placeReturn?: string | undefined;
  subjectReturn?: string | undefined;
}) {
  const client = useContext(QueryClientContext);
  const session = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const source = client && client === session.client ? browserObservation(client) : null;
  const viewer = source?.getSnapshot();
  const csrfToken = viewer?.state === 'signed-in' && viewer.observation.subject === reader && sessionCsrfToken();
  const owner = useMemo(
    () => (reader && csrfToken ? { threadId: thread.id, viewerId: reader, csrfToken } : null),
    [reader, csrfToken, thread.id, session],
  );
  if (!owner || !source) return null;
  const locale = getLocale();
  const current = () =>
    browserSessionOwner.getSnapshot() === session &&
    source.getSnapshot() === viewer &&
    getLocale() === locale &&
    origin.isCurrent();
  return (
    <ThreadUnreadProvider key={JSON.stringify([origin.key, locale])} owner={owner} isCurrent={current} readOnly>
      <ThreadUnread target={{ thread, placeReturn, subjectReturn, pollReturn: undefined }} />
    </ThreadUnreadProvider>
  );
}
