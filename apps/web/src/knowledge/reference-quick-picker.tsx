import { documentTextOutsideSpoilers } from '@rezics/document';
import type { InlineQuery } from '@rezics/editor';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowLeft, CornerDownLeft, X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageMove } from '../search/visited-pages';
import type { LocalReferenceSource } from './reference-local';
import type { ReferenceInspector } from './reference-read';
import type { TitlePosition, TitleRead } from './title-read';

type Row = Extract<TitleRead, { state: 'ready' }>['rows'][number];
type Review = { row: Row; revisionId: string; sha256: string; excerpt: string };

export function QuickReferencePicker({
  query,
  source,
  inspect,
  locale,
  apply,
}: {
  query: InlineQuery;
  source: LocalReferenceSource;
  inspect: ReferenceInspector;
  locale: string;
  apply: (documentId: string, label: string) => boolean;
}) {
  const options = { locale: locale as never };
  const titlePrefix = query.text.trim();
  const first = (): TitlePosition => ({ titlePrefix, cursor: null, trail: startTrail(undefined) });
  const [position, move] = useState(first);
  const [page, setPage] = useState<TitleRead>();
  const [index, select] = useState(0);
  const [review, setReview] = useState<Review>();
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const current = useRef({ source, query, apply, inspect });
  current.current = { source, query, apply, inspect };
  const checking = useRef<AbortController | null>(null);
  const id = useId();
  const name = m.knowledge_outline_link({}, options);
  const title = m.knowledge_find_prefix({}, options);
  const rows = page?.state === 'ready' ? page.rows.filter((row) => row.documentId !== source.documentId) : [];
  const choice = rows[index];
  const active = (request: AbortController) =>
    !request.signal.aborted && current.current.source.current() && current.current.query.current();

  // This visit is keyed by the exact typed range. No late result can choose a page for another prefix.
  useLayoutEffect(() => {
    if (!titlePrefix) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      if (!active(controller)) return;
      const { source } = current.current;
      const result = await readWithin<TitleRead>(
        () => source.findTitles!({ titlePrefix, cursor: position.cursor }),
        controller.signal,
        20_000,
      ).catch(() => ({ state: 'unavailable' as const }));
      if (!active(controller)) return;
      if (result.state === 'retired' || result.state === 'signed-out') return source.retire(result.state);
      const previous = position.revision;
      if (
        result.state === 'ready' &&
        ((previous &&
          (previous.titleRevisionId !== result.revision.titleRevisionId ||
            previous.structureRevisionId !== result.revision.structureRevisionId)) ||
          (result.next && (result.next === position.cursor || position.trail.prior.includes(result.next))))
      )
        return setPage({ state: 'changed' });
      setPage(result);
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      checking.current?.abort();
    };
  }, [position, titlePrefix]);

  function changePage(cursor: string | undefined, action: PageMove) {
    if (busy) return;
    setPage(undefined);
    select(0);
    move(
      action === 'first' || page?.state !== 'ready'
        ? first()
        : {
            ...position,
            cursor: cursor ?? null,
            revision: page.revision,
            trail: advanceTrail(position.trail, position.cursor ?? undefined, cursor, action),
          },
    );
  }

  function back() {
    checking.current?.abort();
    checking.current = null;
    setBusy(false);
    setReview(undefined);
    query.field.focus({ preventScroll: true });
  }

  async function check(row: Row, confirmed?: Review) {
    if (checking.current || !query.current() || !source.current() || row.documentId === source.documentId) return;
    const request = new AbortController();
    checking.current = request;
    setBusy(true);
    const target = { kind: 'document' as const, documentId: row.documentId };
    const result = await readWithin(
      () => inspect({ locale, notebookId: source.notebookId, target }),
      request.signal,
      20_000,
    ).catch(() => ({ state: 'unavailable' as const }));
    if (request.signal.aborted) return;
    checking.current = null;
    setBusy(false);
    if (!active(request)) return;
    if (result.state === 'retired' || result.state === 'signed-out') return source.retire(result.state);
    const fail = (state: 'changed' | 'unavailable' | 'denied') => {
      current.current.query.field.focus({ preventScroll: true });
      setReview(undefined);
      setPage({ state });
    };
    if (result.state !== 'ready') return fail(result.state === 'denied' ? 'denied' : 'unavailable');
    const selection = result.mediaSelection;
    if (
      result.title !== row.title ||
      result.documentId !== row.documentId ||
      selection?.representation !== 'authoring' ||
      selection.documentId !== row.documentId ||
      selection.revisionId !== result.revisionId ||
      selection.sourceSha256 !== result.sha256
    )
      return fail('changed');
    if (confirmed) {
      if (confirmed.revisionId !== result.revisionId || confirmed.sha256 !== result.sha256) return fail('changed');
      if (!current.current.apply(row.documentId, label.trim())) fail('unavailable');
      return;
    }
    const text = documentTextOutsideSpoilers(result.body).join(' … ').trim();
    setReview({
      row,
      revisionId: result.revisionId,
      sha256: result.sha256,
      excerpt: text.length > 160 ? text.slice(0, 160).replace(/[\uD800-\uDBFF]$/, '') + '…' : text,
    });
    // Only the author's own words may become the literal label.
    setLabel(titlePrefix === row.title ? titlePrefix : '');
  }

  useLayoutEffect(() => {
    query.keys.current = (event) => {
      if (event.key === 'Enter') {
        if (review) void check(review.row, review);
        else if (choice) void check(choice);
        else if (page?.state === 'changed' || page?.state === 'unavailable') changePage(undefined, 'first');
        else if (!busy && (page || !titlePrefix)) {
          query.dismiss();
          return false;
        }
        return true;
      }
      if (event.key === 'Tab' && review) {
        document.getElementById(id + '-label')?.focus();
        return true;
      }
      if (busy || review || page?.state !== 'ready') return false;
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && rows.length) {
        select((index + rows.length + (event.key === 'ArrowDown' ? 1 : -1)) % rows.length);
        return true;
      }
      if (event.key === 'PageDown' && page.next) {
        changePage(page.next, 'next');
        return true;
      }
      if (event.key === 'PageUp' && position.cursor) {
        changePage(position.trail.prior.at(-1), 'previous');
        return true;
      }
      return false;
    };
    return () => {
      query.keys.current = null;
    };
  });

  useLayoutEffect(() => {
    if (!choice || review) return;
    const field = query.field;
    const attrs = ['aria-controls', 'aria-expanded', 'aria-activedescendant'];
    const saved = attrs.map((name) => field.getAttribute(name));
    field.setAttribute('aria-controls', id);
    field.setAttribute('aria-expanded', 'true');
    field.setAttribute('aria-activedescendant', id + '-' + index);
    document.getElementById(id + '-' + index)?.scrollIntoView({ block: 'nearest' });
    return () =>
      attrs.forEach((name, i) =>
        saved[i] === null ? field.removeAttribute(name) : field.setAttribute(name, saved[i]!),
      );
  }, [choice, query.field, review, id, index]);

  function item(row: Row) {
    const peers = rows.filter((o) => o.title === row.title).map((o) => o.documentId);
    return (
      <span className="block min-w-0">
        <span className="block font-medium">
          <bdi>{row.title}</bdi>
          {peers.length > 1 && (
            <bdi className="ms-2 font-mono text-xs text-muted-foreground">
              {shortenIdentifier(row.documentId, peers)}
            </bdi>
          )}
        </span>
        {row.ancestors.length > 0 && (
          <bdi className="block text-xs text-muted-foreground">{row.ancestors.join(' › ')}</bdi>
        )}
      </span>
    );
  }

  return (
    <div
      className="min-w-0 p-1"
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          query.dismiss();
        }
      }}
    >
      <div className="flex items-center gap-1 ps-2">
        {review && (
          <Button
            type="button"
            className="ui-touch-target"
            variant="ghost"
            size="icon"
            aria-label={m.knowledge_find_return({}, options)}
            onClick={back}
          >
            <ArrowLeft aria-hidden />
          </Button>
        )}
        <span className="me-auto text-xs text-muted-foreground">
          {review ? m.knowledge_reference_live({}, options) : title}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ui-touch-target"
          aria-label={m.knowledge_reference_localClose({}, options)}
          onClick={query.dismiss}
        >
          <X aria-hidden />
        </Button>
      </div>
      {review ? (
        <div className="space-y-2 px-2 pb-2">
          <div role="status">
            {item(review.row)}
            {review.excerpt && (
              <blockquote dir="auto" className="mt-1 border-s-2 ps-2">
                {review.excerpt}
              </blockquote>
            )}
          </div>
          <Input
            id={id + '-label'}
            autoComplete="off"
            maxLength={256}
            className="h-11"
            readOnly={busy}
            value={label}
            aria-label={m.knowledge_reference_label({}, options)}
            placeholder={m.knowledge_reference_label({}, options)}
            onChange={(event) => setLabel(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                event.preventDefault();
                event.stopPropagation();
                void check(review.row, review);
              }
            }}
          />
          <Button
            type="button"
            className="h-auto min-h-11 w-full whitespace-normal"
            disabled={busy}
            onClick={() => void check(review.row, review)}
          >
            {busy ? m.knowledge_reference_loading({}, options) : m.knowledge_reference_apply({}, options)}{' '}
            <CornerDownLeft aria-hidden />
          </Button>
        </div>
      ) : !titlePrefix ? (
        <p className="px-2 pb-2" role="status">
          {m.knowledge_reference_local({}, options)}
        </p>
      ) : busy || !page ? (
        <p className="px-2 pb-2" role="status">
          {m.knowledge_reference_loading({}, options)}
        </p>
      ) : page.state !== 'ready' ? (
        <div className="px-2 pb-2" role="alert">
          <p>
            {page.state === 'changed'
              ? m.knowledge_find_changed({}, options)
              : page.state === 'denied'
                ? m.knowledge_navigation_denied({}, options)
                : m.knowledge_navigation_unavailable({}, options)}
          </p>
          {page.state !== 'denied' && (
            <Button type="button" variant="outline" className="mt-2" onClick={() => changePage(undefined, 'first')}>
              {m.knowledge_find_restart({}, options)}
            </Button>
          )}
        </div>
      ) : (
        <>
          {rows.length ? (
            <div role="listbox" aria-label={name} id={id}>
              {rows.map((row, i) => (
                <button
                  key={row.documentId}
                  role="option"
                  aria-selected={index === i}
                  id={id + '-' + i}
                  type="button"
                  tabIndex={-1}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-start hover:bg-accent aria-selected:bg-accent aria-selected:text-accent-foreground"
                  onClick={() => {
                    select(i);
                    void check(row);
                  }}
                >
                  {item(row)}
                  {index === i && <CornerDownLeft className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                </button>
              ))}
            </div>
          ) : (
            <p className="px-2 pb-2" role="status">
              {page.next ? m.knowledge_navigation_sparse({}, options) : m.knowledge_find_none({}, options)}
            </p>
          )}
          <VisitedPageNavigation
            section={name}
            locale={locale}
            current={position.cursor ?? undefined}
            trail={position.trail}
            offered={page.next}
            onSelect={changePage}
          />
        </>
      )}
    </div>
  );
}
