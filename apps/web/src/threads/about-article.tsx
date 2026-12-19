import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import type { AboutPlacement } from '../about-post';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { ExactRevisionCaller, readExactRevisionVisit, type ExactRevisionVisit } from './exact-revision-caller';
import { exactRevisionHref } from './exact-revision-href';
import { readExactRevision } from './exact-revision-read';
import { historicalReaderSource } from './historical-reader-provenance';
import { RevisionArticle } from './exact-revision-view';

type Props = { selection: AboutPlacement; title: string | undefined; children?: ReactNode };

export default function AboutArticle(props: Props) {
  const session = useSession();
  const source = historicalReaderSource(useQueryClient());
  const generation = useSyncExternalStore(source.subscribe, source.revision, source.revision);
  const locale = getLocale();
  if (session.state !== 'signed-in' && session.state !== 'signed-out') return props.children ?? null;
  return (
    <ArticleVisit
      key={JSON.stringify([locale, session.state, session.subject, generation])}
      {...props}
      locale={locale}
      credentialMode={session.state === 'signed-in' ? 'session' : 'anonymous'}
    />
  );
}

function ArticleVisit({
  selection,
  title,
  children,
  locale,
  credentialMode,
}: Props & {
  locale: string;
  credentialMode: 'session' | 'anonymous';
}) {
  const { postId, revisionId, owner, language } = selection;
  const client = useQueryClient();
  const [failure, setFailure] = useState<Error>();
  const [attempt, retry] = useState(0);
  const [visit, setVisit] = useState<ExactRevisionVisit>();
  useEffect(() => {
    const abort = new AbortController();
    const identity = { postId, revisionId };
    void readExactRevisionVisit(client, identity, locale, credentialMode, (binding) =>
      readExactRevision({ data: { ...identity, locale, credentialMode, binding }, signal: abort.signal }),
    ).then(
      (next) => {
        if (!abort.signal.aborted) setVisit(next);
      },
      (error) => {
        if (!abort.signal.aborted) setFailure(error);
      },
    );
    return () => abort.abort();
  }, [client, postId, revisionId, locale, credentialMode, attempt]);
  if (failure) throw failure;
  if (!visit) return null;
  const identity = { postId, revisionId };
  return (
    <ExactRevisionCaller
      visit={visit}
      identity={identity}
      locale={locale}
      credentialMode={credentialMode}
      loading={false}
      onRetry={() => {
        setVisit(undefined);
        retry((n) => n + 1);
      }}
      render={(page, current, onRetry) => {
        if (page.state === 'problem')
          return (
            <div className="space-y-2">
              {children}
              <Button variant="outline" onClick={onRetry}>
                {m.exact_revision_retry()}
              </Button>
            </div>
          );
        if (
          page.state !== 'ready' ||
          page.revision.visibility !== 'published' ||
          page.revision.id !== postId ||
          page.revision.revisionId !== revisionId ||
          (owner.kind === 'subject' && !page.revision.subjectIds.includes(owner.id))
        )
          return children ?? null;
        return (
          <article data-slot="about-post" className="min-w-0 space-y-4 wrap-anywhere">
            {title && <h2 className="text-2xl font-semibold">{title}</h2>}
            <RevisionArticle
              identity={identity}
              page={page}
              readingIdentity={visit}
              isReadingCurrent={current}
              language={language}
            />
            <a
              className="inline-flex ui-control text-sm text-primary underline-offset-4 hover:underline"
              href={exactRevisionHref(identity, locale)}
            >
              {m.exact_revision_heading()}
            </a>
          </article>
        );
      }}
    />
  );
}
