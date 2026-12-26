import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useSession } from '../session/query';
import type { ReaderScope } from './contract';
import { narrataReaderClient, type Viewer } from './reader-client';
import { narrataReaderCopy } from './reader-copy';
import { GamebookSession } from './session';

type Props = {
  scope: ReaderScope;
  children: (session: GamebookSession) => ReactNode;
  allowGuest?: boolean;
};
export function useReading(session: GamebookSession) {
  return useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
}

export function BrowserSession({ scope, children, allowGuest = false }: Props) {
  const user = useSession();
  const copy = narrataReaderCopy(scope.locale);
  if (user.state === 'unknown') return <p role="status">{copy.loading}</p>;
  const viewer =
    user.state === 'signed-in' && user.subject && user.csrfToken
      ? { subject: user.subject, csrfToken: user.csrfToken }
      : undefined;
  if (!viewer && (!allowGuest || user.state !== 'signed-out')) return <p role="alert">{copy.denied}</p>;
  return (
    <Mounted
      key={JSON.stringify([
        scope.catalogueId,
        scope.release,
        scope.gamebookEntryId,
        scope.locale,
        scope.preference,
        viewer,
      ])}
      scope={scope}
      allowGuest={allowGuest}
      viewer={viewer}
    >
      {children}
    </Mounted>
  );
}

// A new publication, login or preference always creates an isolated lifetime. No save enters a shared query cache.
function Mounted({ scope, viewer, allowGuest, children }: Props & { viewer: Viewer | undefined }) {
  const [initial] = useState(() => ({ scope, viewer, allowGuest }));
  const [controller, setController] = useState<GamebookSession>();
  useEffect(() => {
    const lifetime = new AbortController();
    const source = narrataReaderClient(initial.scope, initial.viewer, lifetime.signal);
    const session = new GamebookSession(
      initial.scope,
      source,
      !initial.viewer ? 'guest' : initial.allowGuest ? 'contents' : 'play',
    );
    setController(session);
    void session.open();
    return () => {
      session.dispose();
      lifetime.abort();
    };
  }, [initial]);
  return controller ? children(controller) : <p role="status">{narrataReaderCopy(scope.locale).loading}</p>;
}
