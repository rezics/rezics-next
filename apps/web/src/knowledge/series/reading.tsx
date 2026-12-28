import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowLeft, ArrowRight, ListOrdered } from 'lucide-react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { blockCitationOptions } from '../block-citation-options';
import { focusPassage } from '../scroll-to-passage';
import { stillMatches, type Lookup } from './find';
import { PassageNavigation } from './passages';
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
  block,
  order,
  lookup,
  navigate,
}: {
  request: KnowledgeReadRequest;
  index: number;
  count: number;
  block: string | undefined;
  lookup: Lookup | null;
  order: readonly { request: KnowledgeReadRequest }[] | null;
  navigate: (index: number | null, block?: string) => void;
}) {
  const [read, setRead] = useState<Source | null>(null);
  const [attempt, setAttempt] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const waiting = useRef(true);
  const resume = useRef<number | string | null>(null);
  const note = read?.document;
  const bar = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const phrase = lookup?.selected?.index === index && lookup.selected.block === block ? lookup.phrase : null;
  const returnLabel = lookup ? m.knowledge_find_return() : m.knowledge_series_contents();
  const last = index === count - 1;

  const retry = useCallback(() => {
    setRead(null);
    setAttempt((value) => value + 1);
  }, []);

  const retireReading = useCallback(
    (source: Source) => {
      if (source.document) retry();
      else setRead(source);
    },
    [retry],
  );

  // A passage jump changes the controls. Keep the admitted body and its focused DOM node mounted.
  const body = useMemo(
    () =>
      note && (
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
      ),
    [note, request.locale, retry],
  );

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
  }, [request, attempt, retry]);

  useLayoutEffect(() => {
    const target = panel.current;
    const heading = target?.querySelector('h1');
    const position = resume.current;
    const arrived = waiting.current && !!read;
    waiting.current = !read;
    if (position !== null && !read) return;
    resume.current = null;
    // Locators belong to the rendered public body, never to an inspected source or the private outline.
    const index =
      target && note && block && (!phrase || stillMatches(note.body, block, phrase))
        ? blockCitationOptions(target, note).findIndex((item) => item.id === block)
        : -1;
    setSelected(note && block ? index : null);
    const marker =
      index >= 0 && block ? target?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(block)}"]`) : null;
    if (marker) marker.dataset.seriesPassage = '';
    function clear() {
      if (marker) delete marker.dataset.seriesPassage;
    }
    // A slow reading must not pull focus back from a control chosen during loading.
    if (arrived && document.activeElement !== document.body && document.activeElement !== heading) return clear;
    if (read?.document && typeof position === 'number') {
      window.scrollTo({ top: position, behavior: 'instant' });
      return clear;
    }
    if (read?.document && typeof position === 'string') {
      const row = target?.querySelector<HTMLElement>(`[data-reference-id="${CSS.escape(position)}"]`);
      if (row) {
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'center' });
        return clear;
      }
    }
    if (target && block && marker) {
      // Wait for the closing sheet and the final height of the passage controls.
      const frame = requestAnimationFrame(() => focusPassage(target, block, bar.current));
      return () => {
        cancelAnimationFrame(frame);
        clear();
      };
    }
    target?.scrollIntoView({ block: 'start' });
    heading?.focus({ preventScroll: true });
    return clear;
  }, [read, note, block, phrase]);

  return (
    <article
      ref={panel}
      className="mx-auto w-full min-w-0 max-w-2xl scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-5 [overflow-wrap:anywhere] [&_[data-series-passage]]:bg-accent [&_[data-series-passage]]:outline-none [&_[data-series-passage]]:ring-2 [&_[data-series-passage]]:ring-ring [&_[data-series-passage]]:ring-offset-2 [&_[data-series-passage]]:ring-offset-background"
    >
      <div
        ref={bar}
        className="sticky top-(--shell-header-height) z-10 flex flex-wrap items-center gap-x-1 gap-y-1 border-b border-border bg-background py-1"
      >
        <Button type="button" variant="ghost" className={knowledgeControl} onClick={() => navigate(null)}>
          <ListOrdered aria-hidden className={lookup ? 'hidden sm:block' : undefined} />
          {lookup && (
            <span aria-hidden className="sm:hidden">
              {m.search_results()}
            </span>
          )}
          <span className={lookup ? 'sr-only sm:not-sr-only' : undefined}>{returnLabel}</span>
        </Button>
        <span className="me-auto text-sm tabular-nums text-muted-foreground">
          {lookup && (
            <span aria-hidden className="sm:hidden">
              {index + 1} / {count}
            </span>
          )}
          <span className={lookup ? 'sr-only sm:not-sr-only' : undefined}>
            {m.knowledge_series_position({ current: index + 1, count })}
          </span>
        </span>
        {note && (
          <PassageNavigation
            key={block}
            note={note}
            locale={request.locale}
            order={order}
            index={index}
            onRetire={retireReading}
            selected={selected ?? -1}
            block={block}
            collect={() => (panel.current ? blockCitationOptions(panel.current, note) : [])}
            jump={(id) => {
              if (block !== id) navigate(index, id);
              else if (panel.current) focusPassage(panel.current, id, bar.current);
            }}
          />
        )}
      </div>
      <header className="space-y-3">
        {note && block && selected === -1 && (
          <p role="status">{phrase ? m.guide_stale_results() : m.knowledge_backlinks_missing()}</p>
        )}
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
          {body}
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
          {last ? returnLabel : m.knowledge_series_next()}
          {last ? <ListOrdered aria-hidden /> : <ArrowRight aria-hidden />}
        </Button>
      </nav>
    </article>
  );
}
