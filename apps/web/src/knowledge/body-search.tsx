import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Search } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { advanceTrail, startTrail } from '../search/visited-pages';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { validBodyQuery, type BodyPosition, type BodyRead } from './body-read';
import type { KnowledgeNavigationOperations } from './navigation-page';
import type { KnowledgeNavigationRestoration, KnowledgeNavigationReturn } from './navigation-return';
import { knowledgeControl } from './workspace';

type Result = { position: BodyPosition; examined: number; read: BodyRead | { state: 'searching' | 'paused' } };
function first(q: string): BodyPosition {
  return { q, cursor: null, trail: startTrail(undefined) };
}

export function NotebookBodySearch({
  notebookId,
  locale,
  operations,
  binding,
  returning,
  restored,
  initial,
  close,
  conceal,
}: {
  notebookId: string;
  locale: string;
  operations: KnowledgeNavigationOperations;
  binding: string;
  returning: KnowledgeNavigationReturn | undefined;
  restored: KnowledgeNavigationRestoration | undefined;
  initial: string;
  close: () => void;
  conceal: (access: 'denied' | 'signed-out') => void;
}) {
  const options = { locale: locale as never };
  const label = m.knowledge_body_open({}, options);
  const id = useId();
  const [draft, setDraft] = useState(initial);
  const [request, setRequest] = useState<BodyPosition | undefined>(
    () => restored?.frontier?.bodies ?? (validBodyQuery(initial) ? first(initial) : undefined),
  );
  const [result, setResult] = useState<Result>();
  const visit = useRef<AbortController | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const boundary = useRef<HTMLDivElement>(null);
  const selected = useRef<HTMLAnchorElement>(null);
  const arriving = useRef(!!restored?.frontier?.bodies);
  const active = () => operations.current?.() ?? true;
  const state = result?.read.state;
  const searching = !!request && (!result || state === 'searching');
  useLoadingFeedback(searching);
  useLayoutEffect(() => {
    if (!arriving.current) field.current?.focus();
    const retire = () => {
      visit.current?.abort();
      restored?.orientation?.cancel();
      conceal('denied');
    };
    const stop = operations.subscribeRetirement?.(retire);
    window.addEventListener('pagehide', retire);
    return () => {
      stop?.();
      window.removeEventListener('pagehide', retire);
    };
  }, [operations, conceal, restored]);
  useLayoutEffect(() => {
    const find = operations.findBodies;
    if (!request || !find) return;
    const controller = new AbortController();
    visit.current = controller;
    const current = () => !controller.signal.aborted && active();
    async function scan(position: BodyPosition, read: NonNullable<typeof find>) {
      const seen = new Set(position.trail.prior);
      let examined = position.resume?.examined ?? 0;
      for (let step = (position.resume?.windows ?? 0) + 1; step <= 8 && current(); step++) {
        const cursor = position.resume?.cursor ?? position.cursor;
        seen.add(cursor ?? undefined);
        setResult({ position, examined, read: { state: 'searching' } });
        const page = await readWithin(
          (signal) => read({ q: position.q, cursor }, signal),
          controller.signal,
          20_000,
        ).catch(() => ({ state: 'unavailable' as const }));
        if (!current()) return;
        if (page.state === 'denied' || page.state === 'retired' || page.state === 'signed-out') {
          restored?.orientation?.cancel();
          conceal(page.state === 'signed-out' ? 'signed-out' : 'denied');
          return;
        }
        if (page.state !== 'ready') return setResult({ position, examined, read: page });
        if (
          (position.structureRevisionId && page.structureRevisionId !== position.structureRevisionId) ||
          (page.next && seen.has(page.next))
        )
          return setResult({ position, examined, read: { state: 'changed' } });
        examined += page.examined;
        position = { ...position, structureRevisionId: page.structureRevisionId };
        if (page.rows.length || !page.next || step === 8 || arriving.current)
          return setResult({ position, examined, read: page });
        position = { ...position, resume: { cursor: page.next, examined, windows: step } };
      }
    }
    queueMicrotask(() => void scan(request, find));
    return () => controller.abort();
  }, [request, operations, conceal, restored]);
  useLayoutEffect(() => {
    if (!arriving.current || searching || !result) return;
    arriving.current = false;
    const target = selected.current ?? boundary.current;
    if (restored?.orientation) restored.orientation.arrive(target);
    else target?.scrollIntoView({ block: 'nearest' });
  }, [result, searching, restored]);

  function change(next?: BodyPosition) {
    if (!active()) return;
    visit.current?.abort();
    arriving.current = false;
    restored?.orientation?.cancel();
    setResult(undefined);
    setRequest(next);
    if (next) boundary.current?.focus();
  }
  const page = result?.read.state === 'ready' ? result.read : undefined;
  const position = result?.position;
  const peers = page?.rows.map((row) => row.documentId);
  const long = !!page && page.rows.length > 5;
  const pager = (footer: boolean) =>
    page &&
    position && (
      <VisitedPageNavigation
        footer={footer}
        current={position.cursor ?? undefined}
        offered={page.next}
        trail={position.trail}
        section={label}
        locale={locale}
        onSelect={(cursor, move) => {
          change({
            q: position.q,
            cursor: cursor ?? null,
            structureRevisionId: page.structureRevisionId,
            trail: advanceTrail(position.trail, position.cursor ?? undefined, cursor, move),
          });
          field.current?.scrollIntoView({ block: 'center' });
        }}
      />
    );
  return (
    <section className="min-w-0 space-y-4" aria-label={label}>
      <Button type="button" variant="outline" className={knowledgeControl} onClick={close}>
        <ArrowLeft aria-hidden />
        {m.knowledge_navigation_outline({}, options)}
      </Button>
      <form
        role="search"
        aria-label={label}
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (validBodyQuery(draft) && !searching) change(first(draft.trim()));
        }}
      >
        <label htmlFor={id} className="block font-medium">
          {m.knowledge_body_scope({}, options)}
        </label>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Input
            id={id}
            ref={field}
            type="search"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={256}
            className="ui-control min-w-0 flex-1 basis-40"
            value={draft}
            onChange={(event) => {
              setDraft(event.currentTarget.value);
              change();
            }}
          />
          <Button type="submit" disabled={!validBodyQuery(draft) || searching} className={knowledgeControl}>
            <Search aria-hidden />
            {m.search_submit({}, options)}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          {draft.trim() && !validBodyQuery(draft)
            ? m.knowledge_body_invalid({}, options)
            : m.knowledge_body_hint({}, options)}
        </p>
      </form>
      <div
        ref={boundary}
        tabIndex={-1}
        className="min-w-0 space-y-3 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {position && result && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-sm text-muted-foreground">
                {m.knowledge_body_checked({ count: result.examined }, options)}
                {searching && <> · {m.notes_find_searching({}, options)}</>}
                {(state === 'paused' || page?.next) && <> · {m.notes_find_incomplete({}, options)}</>}
              </p>
              {searching && (
                <Button
                  type="button"
                  className={knowledgeControl}
                  variant="outline"
                  onClick={() => {
                    visit.current?.abort();
                    setResult({ ...result, read: { state: 'paused' } });
                    boundary.current?.focus();
                  }}
                >
                  {m.notes_find_pause({}, options)}
                </Button>
              )}
              {long && pager(false)}
            </div>
            {(state === 'paused' || state === 'changed' || state === 'unavailable') && (
              <>
                {state !== 'paused' && (
                  <p role="alert">
                    {state === 'changed'
                      ? m.knowledge_find_changed({}, options)
                      : m.knowledge_navigation_unavailable({}, options)}
                  </p>
                )}
                <Button
                  type="button"
                  className={knowledgeControl}
                  onClick={() => change(state === 'changed' ? first(position.q) : { ...position })}
                >
                  {state === 'paused'
                    ? m.notes_find_continue({}, options)
                    : state === 'changed'
                      ? m.knowledge_find_restart({}, options)
                      : m.knowledge_navigation_retry({}, options)}
                </Button>
              </>
            )}
            {page && (
              <>
                {'revisionId' in position &&
                  !page.rows.some(
                    (row) => row.documentId === restored?.documentId && row.revisionId === position.revisionId,
                  ) && <p role="status">{m.knowledge_body_refreshed({}, options)}</p>}
                {!page.rows.length && (
                  <p role="status">
                    {!position.cursor && !page.next
                      ? m.knowledge_body_none({}, options)
                      : m.knowledge_body_empty({}, options)}
                  </p>
                )}
                <ul className="min-w-0 divide-y divide-border border-y border-border empty:hidden">
                  {page.rows.map((row) => (
                    <li key={row.documentId} className="flex min-w-0 items-start gap-2">
                      <Link
                        to="/knowledge/notebooks/$notebookId/documents/$documentId"
                        params={{ notebookId, documentId: row.documentId }}
                        preload={false}
                        ref={restored?.documentId === row.documentId ? selected : undefined}
                        className="group min-w-0 flex-1 scroll-mt-20 space-y-1 rounded-sm py-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:px-2"
                        onClick={(event) => {
                          if (!active()) return event.preventDefault();
                          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                            return;
                          returning?.save(
                            binding,
                            { notebookId, documentId: row.documentId },
                            {
                              request: { kind: 'outline', notebookId, parentPlacementId: null },
                              breadcrumbs: [],
                              bodies: { ...position, revisionId: row.revisionId },
                            },
                          );
                        }}
                      >
                        <h2 className="font-semibold leading-snug group-hover:underline">
                          <bdi>{row.title}</bdi>
                        </h2>
                        <bdi className="block whitespace-pre-wrap leading-relaxed">
                          {row.before}
                          <mark className="rounded-sm bg-primary px-0.5 text-primary-foreground">{row.text}</mark>
                          {row.after}
                        </bdi>
                      </Link>
                      <ResourceIdentifier
                        value={row.documentId}
                        peers={peers}
                        locale={locale}
                        label={m.knowledge_private_document_id({}, options)}
                        className="mt-3 text-xs text-muted-foreground"
                      />
                    </li>
                  ))}
                </ul>
                {!page.next && (page.rows.length > 0 || position.cursor) && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {m.knowledge_find_end({}, options)}
                  </p>
                )}
                {pager(long)}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
