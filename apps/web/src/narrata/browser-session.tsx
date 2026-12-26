import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { useSession } from '../session/query';
import type { ReaderScope } from './contract';
import { narrataReaderClient, type Viewer } from './reader-client';
import { narrataReaderCopy } from './reader-copy';
import { GamebookSession } from './session';
import { withTrial } from './trial';

type Props = {
  scope: ReaderScope;
  children: (session: GamebookSession) => ReactNode;
  contents?: boolean;
};
export function useReading(session: GamebookSession) {
  return useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
}

export function BrowserSession({ scope, children, contents = false }: Props) {
  const user = useSession();
  const copy = narrataReaderCopy(scope.locale);
  if (user.state === 'unknown') return <p role="status">{copy.loading}</p>;
  const viewer =
    user.state === 'signed-in' && user.subject && user.csrfToken
      ? { subject: user.subject, csrfToken: user.csrfToken }
      : undefined;
  if (!viewer && user.state !== 'signed-out') return <p role="alert">{copy.denied}</p>;
  return (
    <Mounted
      key={JSON.stringify([
        scope.catalogueId,
        scope.release,
        scope.gamebookEntryId,
        scope.locale,
        scope.preference,
        scope.readerOrigin,
        viewer,
      ])}
      scope={scope}
      contents={contents}
      viewer={viewer}
    >
      {children}
    </Mounted>
  );
}

// A new publication, login or preference always creates an isolated lifetime. No save enters a shared query cache.
function Mounted({ scope, viewer, contents, children }: Props & { viewer: Viewer | undefined }) {
  const [initial] = useState(() => ({ scope, viewer, contents }));
  const [controller, setController] = useState<GamebookSession>();
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    const lifetime = new AbortController();
    const source = narrataReaderClient(initial.scope, initial.viewer, lifetime.signal, () => {
      if (lifetime.signal.aborted) return;
      session.dispose();
      lifetime.abort();
      setDenied(true);
    });
    const session = new GamebookSession(
      initial.scope,
      withTrial(source, initial.scope, initial.viewer?.subject),
      initial.contents ? 'contents' : 'play',
    );
    setController(session);
    void session.open();
    return () => {
      session.dispose();
      lifetime.abort();
    };
  }, [initial]);
  if (denied) {
    const copy = narrataReaderCopy(scope.locale);
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3">
        <span>{copy.denied}</span>
        <Button type="button" variant="outline" className="ui-control" onClick={() => window.location.reload()}>
          {copy.reload}
        </Button>
      </div>
    );
  }
  return controller ? children(controller) : <p role="status">{narrataReaderCopy(scope.locale).loading}</p>;
}
