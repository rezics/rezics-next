import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import {
  advanceDirectoryScan,
  scanDirectory,
  startDirectoryScan,
  type DirectoryPosition,
  type DirectoryProgress,
} from './directory-scan';
import type { KnowledgeNavigationOperations } from './navigation-page';
import type { KnowledgeNavigationRestoration, KnowledgeNavigationReturn } from './navigation-return';
import { PassageLinks, PassageQuery } from './passage-results';
import { knowledgeControl } from './workspace';

type Result = DirectoryProgress & {
  read: Awaited<ReturnType<typeof scanDirectory>> | { state: 'searching' | 'paused' };
};

export function DirectorySearch({
  locale,
  operations,
  subjectId,
  filterText,
  binding,
  returning,
  restored,
  conceal,
}: {
  locale: string;
  operations: KnowledgeNavigationOperations;
  subjectId: string | undefined;
  filterText: string | undefined;
  binding: string;
  returning: KnowledgeNavigationReturn | undefined;
  restored: KnowledgeNavigationRestoration | undefined;
  conceal: (state: 'signed-out' | 'denied') => void;
}) {
  const saved = restored?.frontier?.directorySearch;
  const options = { locale: locale as never };
  const field = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const selected = useRef<HTMLAnchorElement>(null);
  const arriving = useRef(!!saved);
  const reopenWindow = useRef(!!saved);
  const [draft, setDraft] = useState(saved?.q ?? '');
  const [request, setRequest] = useState<DirectoryPosition | undefined>(saved);
  const [result, setResult] = useState<Result>();
  const visit = useRef<AbortController | null>(null);
  const active = () => operations.current?.() ?? true;
  const state = result?.read.state;
  const searching = !!request && (!result || state === 'searching');
  useLoadingFeedback(searching, 'activity');
  useLayoutEffect(() => {
    if (!saved) field.current?.focus();
    const retire = () => {
      visit.current?.abort();
      restored?.orientation?.cancel();
      conceal('denied');
    };
    const stop = operations.subscribeRetirement?.(retire);
    return () => {
      stop?.();
      visit.current?.abort();
    };
  }, [operations, restored, conceal, saved]);
  useLayoutEffect(() => {
    const find = operations.findAcross;
    if (!request || !find) return;
    const controller = new AbortController();
    visit.current = controller;
    const current = () => !controller.signal.aborted && (operations.current?.() ?? true);
    let step: DirectoryProgress = { position: request, examined: 0 };
    async function run(position: DirectoryPosition, read: NonNullable<typeof find>) {
      if (!current()) return;
      const outcome = await scanDirectory(
        position,
        subjectId,
        operations.read,
        read,
        controller.signal,
        reopenWindow.current,
        (progress) => {
          if (!current()) return controller.abort();
          step = progress;
          setResult({ ...step, read: { state: 'searching' } });
        },
      ).catch(() => ({ state: 'unavailable' as const }));
      if (!current()) return;
      if (outcome.state === 'denied' || outcome.state === 'retired' || outcome.state === 'signed-out') {
        restored?.orientation?.cancel();
        conceal(outcome.state === 'signed-out' ? 'signed-out' : 'denied');
        return;
      }
      setResult({ ...step, read: outcome });
    }
    queueMicrotask(() => void run(request, find));
    return () => controller.abort();
  }, [request, subjectId, operations, conceal, restored]);
  useLayoutEffect(() => {
    if (!arriving.current || !result || searching) return;
    arriving.current = false;
    const target = selected.current ?? results.current;
    if (restored?.orientation) restored.orientation.arrive(target);
    else target?.scrollIntoView({ block: 'nearest' });
  }, [result, searching, restored]);

  function change(next?: DirectoryPosition, reopen = false) {
    reopenWindow.current = reopen;
    if (!active()) return;
    visit.current?.abort();
    restored?.orientation?.cancel();
    arriving.current = false;
    setRequest(next);
    setResult(undefined);
    if (next) {
      results.current?.focus({ preventScroll: true });
      field.current?.scrollIntoView({ block: 'center' });
    }
  }
  const page = result?.read.state === 'ready' ? result.read : undefined;
  const notebook = result?.notebook;
  const position = result?.position;
  const scope = subjectId ? m.knowledge_directory_subject({}, options) : m.knowledge_directory_all({}, options);
  function pager(position: DirectoryPosition, next: DirectoryPosition['here'] | undefined) {
    // A group may span multiple notebook reads. Its rank indexes the retained native address in this visit only.
    const first = position.page - position.previous.length;
    return (
      <VisitedPageNavigation
        section={scope}
        locale={locale}
        current={position.page > 1 ? String(position.page) : undefined}
        offered={next ? String(position.page + 1) : null}
        trail={{ page: position.page, prior: position.previous.map((_, index) => String(first + index)) }}
        onSelect={(target, move) => {
          if (move === 'next') {
            if (next) change(advanceDirectoryScan(position, next));
            return;
          }
          const page = move === 'first' ? 1 : Number(target);
          const index = page - first;
          const here = position.previous[index];
          if (here) change({ ...position, page, here, previous: position.previous.slice(0, index) }, true);
          else if (move === 'first') change(startDirectoryScan(position.q));
        }}
      />
    );
  }
  const reopened = saved && saved === request;
  const priorGroups = !!position?.previous.length;
  return (
    <div className="min-w-0 space-y-4">
      <PassageQuery
        locale={locale}
        scope={scope}
        field={field}
        draft={draft}
        edit={(value) => {
          setDraft(value);
          change();
        }}
        searching={searching}
        submit={(q) => change(startDirectoryScan(q))}
      />
      <div
        ref={results}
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
                  variant="outline"
                  className={knowledgeControl}
                  onClick={() => {
                    visit.current?.abort();
                    setResult({ ...result, read: { state: 'paused' } });
                    results.current?.focus();
                  }}
                >
                  {m.notes_find_pause({}, options)}
                </Button>
              )}
            </div>
            {notebook && state !== 'changed' && (
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                <bdi className="font-semibold">{notebook.title}</bdi>
                <span className="text-muted-foreground">
                  {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
                    new Date(notebook.createdAt),
                  )}
                </span>
                <ResourceIdentifier
                  value={notebook.notebookId}
                  peers={result.peers}
                  locale={locale}
                  label={m.knowledge_private_notebook_id({}, options)}
                  className="text-xs text-muted-foreground"
                />
              </div>
            )}
            {(state === 'unavailable' || state === 'changed') && (
              <p role="alert">
                {state === 'changed'
                  ? m.knowledge_directory_changed({}, options)
                  : m.knowledge_navigation_unavailable({}, options)}
              </p>
            )}
            {page && (
              <>
                {reopened &&
                !page.rows.some(
                  (row) => row.documentId === restored?.documentId && row.revisionId === saved?.revisionId,
                ) ? (
                  <p role="status">{m.knowledge_body_refreshed({}, options)}</p>
                ) : (
                  !page.rows.length && (
                    <p role="status">
                      {!priorGroups && !page.next && !position.here.skipped
                        ? m.knowledge_directory_none({}, options)
                        : m.knowledge_body_empty({}, options)}
                    </p>
                  )
                )}
                {notebook && page.rows.length > 0 && (
                  <PassageLinks
                    notebookId={notebook.notebookId}
                    locale={locale}
                    rows={page.rows}
                    selected={selected}
                    selectedId={reopened ? restored?.documentId : undefined}
                    active={active}
                    open={(row) =>
                      returning?.save(
                        binding,
                        { notebookId: notebook.notebookId, documentId: row.documentId },
                        {
                          request: { kind: 'owned', ...(subjectId ? { subjectId } : {}) },
                          breadcrumbs: [],
                          directorySearch: {
                            ...position,
                            revisionId: row.revisionId,
                            ...(subjectId && filterText ? { filterText: filterText.slice(0, 512) } : {}),
                          },
                        },
                      )
                    }
                  />
                )}
                {!page.next && !position.here.skipped && (page.rows.length > 0 || priorGroups) && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {m.knowledge_find_end({}, options)}
                  </p>
                )}
              </>
            )}
            {position.here.skipped && <p className="text-sm">{m.knowledge_directory_skipped({}, options)}</p>}
            {!searching && (
              <div className="flex flex-wrap items-center gap-2">
                {page && pager(position, page.next)}
                {page?.skip && (
                  <Button
                    type="button"
                    variant="outline"
                    className={knowledgeControl}
                    onClick={() => change(advanceDirectoryScan(position, page.skip!))}
                  >
                    {m.knowledge_directory_skip({}, options)}
                  </Button>
                )}
                {(state === 'paused' || state === 'unavailable') && (
                  <Button type="button" className={knowledgeControl} onClick={() => change({ ...position })}>
                    {state === 'paused'
                      ? m.notes_find_continue({}, options)
                      : m.knowledge_navigation_retry({}, options)}
                  </Button>
                )}
                {(state === 'changed' || position.here.skipped || (!page && priorGroups)) && (
                  <Button
                    type="button"
                    variant={state === 'changed' ? 'default' : 'ghost'}
                    className={knowledgeControl}
                    onClick={() => change(startDirectoryScan(position.q))}
                  >
                    {m.knowledge_find_restart({}, options)}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
