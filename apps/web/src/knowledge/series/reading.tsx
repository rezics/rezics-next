import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowLeft, ArrowRight, ListOrdered } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { KnowledgeCitation } from '../page';
import type { KnowledgeReadRequest } from '../public-address';
import { KnowledgeReferenceBody } from '../reference-view';
import { checkSource, sourceHref, type Source } from '../research/evidence';
import { knowledgeControl } from '../workspace';

export function PublicationLine({
  publishedAt,
  request,
  peers,
  publications,
}: {
  publishedAt: string;
  request: KnowledgeReadRequest;
  peers: string[];
  publications?: string[];
}) {
  return (
    <span className="text-sm text-muted-foreground">
      <time dateTime={publishedAt}>
        {new Intl.DateTimeFormat(request.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
          new Date(publishedAt),
        )}
      </time>
      {' · '}
      <bdi dir="ltr" className="font-mono text-xs">
        {shortenIdentifier(request.revisionId!, peers)}
      </bdi>
      {publications && request.citation?.publicationId && (
        <span className="block">
          {m.knowledge_publication_heading()} ·{' '}
          <bdi dir="ltr" className="font-mono text-xs">
            {shortenIdentifier(request.citation.publicationId, publications)}
          </bdi>
        </span>
      )}
    </span>
  );
}

// Keyed by the selected position. Only this entry can retain a disclosed body.
export function SeriesReading({
  request,
  index,
  count,
  navigate,
}: {
  request: KnowledgeReadRequest;
  index: number;
  count: number;
  navigate: (index: number | null) => void;
}) {
  const [read, setRead] = useState<Source | null>(null);
  const [attempt, setAttempt] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const resume = useRef<number | string | null>(null);
  const note = read?.document;
  const last = index === count - 1;

  function retry() {
    setRead(null);
    setAttempt((value) => value + 1);
  }

  useLayoutEffect(() => {
    let current = true;
    queueMicrotask(async () => {
      if (!current) return;
      const source = await checkSource({ request, comment: '' });
      if (current) setRead(source);
    });
    const recheck = () => {
      if (document.visibilityState !== 'visible') return;
      // The source tab may have been used for withdrawal. Keep only the scroll offset during the check.
      resume.current ??= window.scrollY;
      retry();
    };
    document.addEventListener('visibilitychange', recheck);
    return () => {
      current = false;
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [request, attempt]);

  useLayoutEffect(() => {
    const target = panel.current;
    const heading = target?.querySelector('h1');
    const position = resume.current;
    if (position !== null && !read) return;
    resume.current = null;
    if (read && document.activeElement !== document.body && document.activeElement !== heading) return;
    if (read?.document && typeof position === 'number') {
      window.scrollTo({ top: position, behavior: 'instant' });
      return;
    }
    if (read?.document && typeof position === 'string') {
      const row = target?.querySelector<HTMLElement>(`[data-reference-id="${CSS.escape(position)}"]`);
      if (row) {
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'center' });
        return;
      }
    }
    target?.scrollIntoView({ block: 'start' });
    heading?.focus({ preventScroll: true });
  }, [read]);

  return (
    <article
      ref={panel}
      className="mx-auto w-full min-w-0 max-w-2xl scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-6 [overflow-wrap:anywhere]"
    >
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-border pb-2">
          <Button type="button" variant="ghost" className={knowledgeControl} onClick={() => navigate(null)}>
            <ListOrdered aria-hidden />
            {m.knowledge_series_contents()}
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground">
            {m.knowledge_series_position({ current: index + 1, count })}
          </span>
        </div>
        <PageHeading
          tabIndex={-1}
          className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          {note ? <bdi>{note.title}</bdi> : m.knowledge_series_title()}
        </PageHeading>
        {note && (
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <PublicationLine
              publishedAt={note.publishedAt}
              request={request}
              peers={[note.revisionId]}
              publications={[note.publicationId]}
            />
            {note.language && <bdi>{note.language}</bdi>}
            <bdi>{note.licence}</bdi>
          </div>
        )}
      </header>
      {note ? (
        <>
          <KnowledgeReferenceBody
            document={note.body}
            references={note.references}
            inspectable={false}
            onRecheckReference={(id) => {
              resume.current = id;
              retry();
            }}
            locale={request.locale}
            mediaSelection={{
              representation: 'public',
              documentId: note.documentId,
              revisionId: note.revisionId,
              sourceSha256: note.sourceSha256,
              publicationId: note.publicationId,
            }}
          />
          <div className="min-w-0 [&_a]:min-h-11">
            <KnowledgeCitation href={sourceHref(request)} />
          </div>
        </>
      ) : read ? (
        <div className="space-y-3">
          <p role="status">{read.failure === 'missing' ? m.knowledge_series_missing() : m.knowledge_unavailable()}</p>
          <Button type="button" variant="outline" className={knowledgeControl} onClick={retry}>
            {m.content_edition_retry()}
          </Button>
        </div>
      ) : (
        <p role="status">{m.knowledge_reference_loading()}</p>
      )}
      <nav
        className="flex flex-wrap items-center gap-3 border-t border-border pt-4"
        aria-label={m.knowledge_series_title()}
      >
        {index > 0 && (
          <Button type="button" variant="outline" className={knowledgeControl} onClick={() => navigate(index - 1)}>
            <ArrowLeft aria-hidden />
            {m.knowledge_series_previous()}
          </Button>
        )}
        <Button
          type="button"
          className={knowledgeControl + ' ms-auto'}
          onClick={() => navigate(last ? null : index + 1)}
        >
          {last ? m.knowledge_series_contents() : m.knowledge_series_next()}
          {last ? <ListOrdered aria-hidden /> : <ArrowRight aria-hidden />}
        </Button>
      </nav>
    </article>
  );
}
