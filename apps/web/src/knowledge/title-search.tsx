import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { advanceTrail, startTrail } from '../search/visited-pages';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import type { KnowledgeNavigationOperations } from './navigation-page';
import type { KnowledgeNavigationRestoration, KnowledgeNavigationReturn } from './navigation-return';
import type { TitlePosition, TitleRead } from './title-read';
import { knowledgeControl } from './workspace';

function first(titlePrefix: string): TitlePosition {
  return { titlePrefix, cursor: null, trail: startTrail(undefined) };
}

export function NotebookTitleSearch({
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
  const label = m.knowledge_find_open({}, options);
  const fieldId = useId();
  const [draft, setDraft] = useState(initial);
  const [position, setPosition] = useState<TitlePosition | undefined>(
    () => restored?.frontier?.titles ?? (initial ? first(initial) : undefined),
  );
  const [result, setResult] = useState<TitleRead>();
  const field = useRef<HTMLInputElement>(null);
  const boundary = useRef<HTMLDivElement>(null);
  const selected = useRef<HTMLAnchorElement>(null);
  const returningToPage = useRef(!!restored?.frontier?.titles);
  const pending = !!position && !result;
  useLoadingFeedback(pending);
  const active = () => operations.current?.() ?? true;
  useLayoutEffect(() => {
    if (!returningToPage.current) field.current?.focus();
    return operations.subscribeRetirement?.(() => conceal('denied'));
  }, [operations, conceal]);
  useLayoutEffect(() => {
    if (!position || !operations.findTitles || !active()) return;
    let live = true;
    const accept = (read: TitleRead) => {
      if (!live || !active()) return;
      const revision = position.revision;
      if (
        read.state === 'ready' &&
        ((revision &&
          (read.revision.titleRevisionId !== revision.titleRevisionId ||
            read.revision.structureRevisionId !== revision.structureRevisionId)) ||
          (read.next && position.trail.prior.includes(read.next)))
      )
        read = { state: 'changed' };
      if (read.state === 'denied' || read.state === 'retired' || read.state === 'signed-out') {
        restored?.orientation?.cancel();
        conceal(read.state === 'signed-out' ? 'signed-out' : 'denied');
        return;
      }
      setResult(read);
    };
    const { titlePrefix, cursor } = position;
    const find = operations.findTitles;
    queueMicrotask(() => {
      if (live && active()) void find({ titlePrefix, cursor }).then(accept, () => accept({ state: 'unavailable' }));
    });
    return () => {
      live = false;
    };
  }, [operations, position, conceal, restored]);
  useLayoutEffect(() => {
    if (!result || !returningToPage.current) return;
    returningToPage.current = false;
    const target = selected.current ?? boundary.current;
    if (restored?.orientation) restored.orientation.arrive(target);
    else target?.scrollIntoView({ block: 'nearest' });
  }, [result, restored]);

  const change = (next: TitlePosition | undefined) => {
    if (!active()) return;
    returningToPage.current = false;
    restored?.orientation?.cancel();
    setResult(undefined);
    setPosition(next);
  };
  const page = result?.state === 'ready' ? result : null;
  const peers = page?.rows.map((row) => row.documentId);
  const longPage = !!page && page.rows.length > 6;
  const pager = (footer: boolean) =>
    position &&
    page && (
      <VisitedPageNavigation
        footer={footer}
        current={position.cursor ?? undefined}
        offered={page.next}
        trail={position.trail}
        section={label}
        locale={locale}
        onSelect={(cursor, move) => {
          change({
            titlePrefix: position.titlePrefix,
            cursor: cursor ?? null,
            revision: page.revision,
            trail: advanceTrail(position.trail, position.cursor ?? undefined, cursor, move),
          });
          boundary.current?.focus({ preventScroll: true });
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
          if (draft.trim() && !pending) change(first(draft.trim()));
        }}
      >
        <label htmlFor={fieldId} className="block font-medium">
          {m.knowledge_find_prefix({}, options)}
        </label>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Input
            id={fieldId}
            ref={field}
            type="search"
            autoComplete="off"
            maxLength={512}
            className="ui-control min-w-0 flex-1 basis-40"
            value={draft}
            onChange={(event) => {
              setDraft(event.currentTarget.value);
              change(undefined);
            }}
          />
          <Button type="submit" disabled={!draft.trim() || pending} className={knowledgeControl}>
            <Search aria-hidden />
            {m.search_submit({}, options)}
          </Button>
        </div>
      </form>
      <div
        ref={boundary}
        aria-busy={pending}
        tabIndex={-1}
        className="min-w-0 space-y-3 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {pending && <p role="status">{m.knowledge_navigation_preparing({}, options)}</p>}
        {position && (result?.state === 'unavailable' || result?.state === 'changed') && (
          <>
            <p role="alert">
              {result.state === 'changed'
                ? m.knowledge_find_changed({}, options)
                : m.knowledge_navigation_unavailable({}, options)}
            </p>
            <Button
              type="button"
              className={knowledgeControl}
              onClick={() => {
                change(result.state === 'changed' ? first(position.titlePrefix) : { ...position });
                boundary.current?.focus();
              }}
            >
              {result.state === 'changed'
                ? m.knowledge_find_restart({}, options)
                : m.knowledge_navigation_retry({}, options)}
            </Button>
          </>
        )}
        {position && page && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <p role="status" className="text-sm text-muted-foreground">
                {!position.cursor && !page.next && !page.rows.length
                  ? m.knowledge_find_none({}, options)
                  : m.library_subject_page_rows({ count: page.rows.length }, options)}
                {page.next && <> · {m.knowledge_find_more({}, options)}</>}
              </p>
              {longPage && pager(false)}
            </div>
            <ul className="min-w-0 divide-y divide-border border-y border-border empty:hidden">
              {page.rows.map((row) => {
                const chosen = row.documentId === restored?.documentId;
                return (
                  <li key={row.documentId} className="flex min-w-0 items-center gap-2">
                    <Link
                      to="/knowledge/notebooks/$notebookId/documents/$documentId"
                      params={{ notebookId, documentId: row.documentId }}
                      preload={false}
                      ref={chosen ? selected : undefined}
                      className="group min-w-0 flex-1 scroll-mt-20 space-y-1 rounded-sm py-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:px-2"
                      onClick={(event) => {
                        if (!active()) {
                          event.preventDefault();
                          return;
                        }
                        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                          return;
                        returning?.save(
                          binding,
                          { notebookId, documentId: row.documentId },
                          {
                            request: { kind: 'outline', notebookId, parentPlacementId: null },
                            breadcrumbs: [],
                            titles: { ...position, revision: page.revision },
                          },
                          row.placementId,
                        );
                      }}
                    >
                      <h2 className="font-semibold leading-snug group-hover:underline">
                        <bdi>{row.title}</bdi>
                      </h2>
                      <span className="block text-sm text-muted-foreground">
                        {row.ancestors.length
                          ? row.ancestors.map((title, index) => (
                              <span key={index}>
                                {index > 0 && (
                                  <>
                                    <span className="sr-only"> / </span>
                                    <ChevronRight aria-hidden className="mx-1 inline size-3 rtl:rotate-180" />
                                  </>
                                )}
                                <bdi>{title}</bdi>
                              </span>
                            ))
                          : m.knowledge_navigation_root({}, options)}
                      </span>
                      <span className="sr-only">{row.documentId}</span>
                    </Link>
                    <ResourceIdentifier
                      value={row.documentId}
                      peers={peers}
                      locale={locale}
                      label={m.knowledge_private_document_id({}, options)}
                      className="text-xs text-muted-foreground"
                    />
                  </li>
                );
              })}
            </ul>
            {!page.next && (page.rows.length > 0 || position.cursor) && (
              <p role="status" className="text-sm text-muted-foreground">
                {m.knowledge_find_end({}, options)}
              </p>
            )}
            {pager(longPage)}
          </>
        )}
      </div>
    </section>
  );
}
