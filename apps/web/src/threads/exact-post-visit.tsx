import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session/query';
import { ExactRevisionCaller, readExactRevisionVisit, type ExactRevisionVisit } from './exact-revision-caller';
import { readExactRevision } from './exact-revision-read';
import { historicalReaderSource } from './historical-reader-provenance';
import type { ExactProseRead, ExactRevisionIdentity, ExactRevisionState } from './exact-revision';

type Props = {
  identity: ExactRevisionIdentity;
  locale: string;
  prose?: ExactProseRead;
  pending?: ReactNode;
  unavailable?: ReactNode;
  children: (article: {
    identity: ExactRevisionIdentity;
    page: Extract<ExactRevisionState, { state: 'ready' }>;
    readingIdentity: ExactRevisionVisit;
    isReadingCurrent: () => boolean;
  }) => ReactNode;
};

/** A placement and an expanded card share the same reader lifetime and exact retry target. */
export function ExactPostVisit(props: Props) {
  const session = useSession();
  const source = historicalReaderSource(useQueryClient());
  const generation = useSyncExternalStore(source.subscribe, source.revision, source.revision);
  if (session.state !== 'signed-in' && session.state !== 'signed-out') return props.pending ?? null;
  return (
    <ArticleVisit
      key={JSON.stringify([props.identity, props.locale, props.prose, session.state, session.subject, generation])}
      {...props}
      credentialMode={session.state === 'signed-in' ? 'session' : 'anonymous'}
    />
  );
}

function ArticleVisit({
  identity: { postId, revisionId },
  prose,
  pending,
  unavailable,
  children,
  locale,
  credentialMode,
}: Props & {
  credentialMode: 'session' | 'anonymous';
}) {
  const client = useQueryClient();
  const [failure, setFailure] = useState<Error>();
  const [attempt, retry] = useState(0);
  const [visit, setVisit] = useState<ExactRevisionVisit>();
  useEffect(() => {
    const abort = new AbortController();
    const identity = { postId, revisionId };
    void readExactRevisionVisit(client, identity, locale, credentialMode, (binding) =>
      readExactRevision({
        data: { ...identity, locale, credentialMode, binding, ...(prose ? { prose } : {}) },
        signal: abort.signal,
      }),
    ).then(
      (next) => {
        if (!abort.signal.aborted) setVisit(next);
      },
      (error) => {
        if (!abort.signal.aborted) setFailure(error);
      },
    );
    return () => abort.abort();
  }, [client, postId, revisionId, locale, credentialMode, prose, attempt]);
  const retryRead = () => {
    setVisit(undefined);
    setFailure(undefined);
    retry((n) => n + 1);
  };
  if (failure && isPlatformClosedError(failure)) throw failure;
  // A lost response may carry no usable provenance. Retry the same pin with a fresh reader binding.
  if (failure || visit?.page.state === 'problem')
    return (
      <div className="min-w-0 space-y-3">
        {!prose && pending}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="status">{m.exact_revision_problem()}</p>
          <Button type="button" className="ui-control" variant="outline" onClick={retryRead}>
            {m.exact_revision_retry()}
          </Button>
        </div>
      </div>
    );
  if (!visit) return pending ?? null;
  const identity = { postId, revisionId };
  return (
    <ExactRevisionCaller
      visit={visit}
      identity={identity}
      locale={locale}
      credentialMode={credentialMode}
      loading={false}
      onRetry={retryRead}
      render={(page, current) => {
        if (
          page.state !== 'ready' ||
          (page.revision.visibility !== 'published' && !(prose === true && page.revision.visibility === 'protected')) ||
          page.revision.id !== postId ||
          page.revision.revisionId !== revisionId ||
          (prose && prose !== true && !page.revision.subjectIds.includes(prose.subjectId))
        )
          return unavailable ?? null;
        return children({ identity, page, readingIdentity: visit, isReadingCurrent: current });
      }}
    />
  );
}
