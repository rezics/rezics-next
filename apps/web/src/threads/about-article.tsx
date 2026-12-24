import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { LanguageTag } from '../features/pages/values';
import type { AboutPlacement } from '../about-post';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { ExactRevisionCaller, readExactRevisionVisit, type ExactRevisionVisit } from './exact-revision-caller';
import { exactRevisionHref } from './exact-revision-href';
import { readExactRevision } from './exact-revision-read';
import { historicalReaderSource } from './historical-reader-provenance';
import { ReviewSummaryArticle } from './review-summary-article';
import { RevisionArticle } from './exact-revision-view';

type Props = {
  editorial?: { place: string; headingLevel: 2 | 3; onSettled: () => void };
  selection: AboutPlacement;
  title: string | undefined;
  children?: ReactNode;
};

export default function AboutArticle(props: Props) {
  const session = useSession();
  const source = historicalReaderSource(useQueryClient());
  const generation = useSyncExternalStore(source.subscribe, source.revision, source.revision);
  const locale = getLocale();
  if (props.editorial && props.selection.language !== locale) return null;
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
  editorial,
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
  const settled = useEffectEvent(() => editorial?.onSettled());
  useEffect(() => {
    if (visit || failure) settled();
  }, [visit, failure]);
  const retryRead = () => {
    setVisit(undefined);
    setFailure(undefined);
    retry((n) => n + 1);
  };
  if (failure && isPlatformClosedError(failure)) throw failure;
  // A lost response may carry no usable provenance. Retry the same pin with a fresh reader binding.
  if (editorial && (failure || visit?.page.state === 'problem')) return null;
  if (failure || visit?.page.state === 'problem')
    return (
      <div className="min-w-0 space-y-3">
        {children}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="status">{m.exact_revision_problem()}</p>
          <Button type="button" className="ui-control" variant="outline" onClick={retryRead}>
            {m.exact_revision_retry()}
          </Button>
        </div>
      </div>
    );
  if (!visit) return children ?? null;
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
          page.revision.visibility !== 'published' ||
          page.revision.id !== postId ||
          page.revision.revisionId !== revisionId ||
          (editorial && (owner.kind !== 'subject' || page.thread.placeId !== editorial.place)) ||
          (owner.kind === 'subject' && !page.revision.subjectIds.includes(owner.id))
        )
          return children ?? null;
        const article = { identity, page, readingIdentity: visit, isReadingCurrent: current, language };
        if (editorial) return <ReviewSummaryArticle {...article} headingLevel={editorial.headingLevel} />;
        return (
          <article data-slot="about-post" className="min-w-0 max-w-prose space-y-4 wrap-anywhere">
            {title && (
              <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="text-2xl font-semibold">{title}</h2>
                <LanguageTag lang={language} locale={locale} />
              </header>
            )}
            <RevisionArticle {...article} />
            <div className="flex flex-wrap items-center gap-x-3">
              <a
                className="inline-flex ui-control text-sm text-primary underline-offset-4 underline focus-visible:outline-2 focus-visible:outline-ring"
                href={exactRevisionHref(identity, locale)}
              >
                {m.exact_revision_heading()}
              </a>
            </div>
          </article>
        );
      }}
    />
  );
}
