import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation } from '../search/visited-pages';
import { Button } from '@rezics/ui/shadcn/button';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Link } from '@tanstack/react-router';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { BookOpen, ChevronRight, FileText, Search, X } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { searchContentSubjects } from '../threads/content-subject-search';
import { DirectorySearch } from './directory-search';
import { useKnowledgeNavigationOrientation } from './navigation-focus';
import type { KnowledgeNavigationReading } from './navigation-model';
import { knowledgeNavigationControl } from './navigation-return-link';
import { NotebookClue, NotebookInformation, notebookChoices } from './notebook-identity';

/** The flat owned-notebook directory deliberately keeps replacing native pages. */
export function KnowledgeNavigationRows({
  reading,
  locale,
  embedded,
  filterable,
  canOpenLinkedPages,
  directory,
}: {
  directory:
    | Pick<
        React.ComponentProps<typeof DirectorySearch>,
        'operations' | 'binding' | 'returning' | 'conceal' | 'restored'
      >
    | undefined;
  reading: KnowledgeNavigationReading;
  locale: string;
  embedded: boolean;
  filterable: boolean;
  canOpenLinkedPages: boolean;
}) {
  const snapshot = useSyncExternalStore(reading.subscribe, reading.getSnapshot, reading.getSnapshot);
  const options = { locale: locale as never };
  const search = directory?.operations.findAcross ? directory : undefined;
  const restored = directory?.restored;
  const { boundary, selected, activate } = useKnowledgeNavigationOrientation(snapshot, reading.getSnapshot, {
    embedded,
    restored: restored?.frontier?.directorySearch ? undefined : restored,
  });
  const visibleRequest = snapshot.retainedRequest ?? snapshot.frontier.request;
  const selectedId = visibleRequest === restored?.frontier?.request ? restored?.notebookId : undefined;
  const [subjects, setSubjects] = useState<EntityPickerSubject[]>(() => {
    // Only restore the search field. No suggestion detail, cover or notebook rows travel with it.
    const frontier = restored?.frontier;
    const id = frontier?.request.kind === 'owned' && frontier.request.subjectId;
    const title = frontier?.directorySearch?.filterText ?? restored?.filterText;
    return id && title ? [{ id, title, types: [], typeLabel: '', cover: null }] : [];
  });

  const [mode, setMode] = useState<'list' | 'find' | 'return'>(
    search?.restored?.frontier?.directorySearch ? 'return' : 'list',
  );
  const find = mode !== 'list';
  const subjectId = snapshot.frontier.request.kind === 'owned' ? snapshot.frontier.request.subjectId : undefined;
  const resetSearch = () => setMode('list');
  const actions = reading.actions(snapshot);
  const page = snapshot.page?.kind === 'owned' ? snapshot.page : undefined;
  const linked = snapshot.frontier.request.kind === 'owned' && snapshot.frontier.request.view === 'documents';
  const peers = identityPeers(
    page?.documents ?? [],
    (row) => row.documentId,
    (row) => [row.title, row.notebookTitle],
  );
  const RowHeading = embedded ? 'h3' : 'h2';
  const pending = snapshot.state === 'preparing' || snapshot.state === 'retired';
  useLoadingFeedback(snapshot.state === 'preparing', page ? 'activity' : 'cover');
  const denied = snapshot.state === 'denied' || snapshot.state === 'signed-out' || snapshot.state === 'retired';
  return (
    <section
      ref={boundary}
      tabIndex={-1}
      className="min-w-0 space-y-4 focus-visible:outline-2 focus-visible:outline-ring"
      aria-label={m.knowledge_navigation_reading({}, options)}
      aria-busy={pending}
    >
      {embedded && subjectId && canOpenLinkedPages && !denied && (
        <div className="flex flex-wrap gap-1" role="group" aria-label={m.rw_knowledge_writing({}, options)}>
          {[false, true].map((documents) => (
            <Button
              key={String(documents)}
              type="button"
              variant={linked === documents ? 'secondary' : 'ghost'}
              className={knowledgeNavigationControl}
              aria-pressed={linked === documents}
              onClick={() => actions.linkedPages(documents)}
            >
              {documents ? m.rw_knowledge_linked_pages({}, options) : m.rw_knowledge_notebooks({}, options)}
            </Button>
          ))}
        </div>
      )}
      {filterable && !denied && (mode !== 'return' || page) && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 grow basis-56 sm:max-w-80">
            <EntityPicker
              search={searchContentSubjects}
              src={coverSrc}
              placeholder={m.rw_knowledge_filter({}, options)}
              label={m.rw_knowledge_filter({}, options)}
              value={subjects}
              onValueChange={(next) => {
                if (reading.getSnapshot() !== snapshot) return;
                resetSearch();
                setSubjects(next);
                actions.filter(next[0]?.id);
              }}
            />
          </div>
          {search && (
            <Button
              type="button"
              variant="outline"
              disabled={snapshot.state !== 'ready'}
              className={knowledgeNavigationControl}
              onClick={() => setMode(find ? 'list' : 'find')}
            >
              {find ? (
                <>
                  <X aria-hidden />
                  <span className="sr-only sm:not-sr-only">{m.header_search_close({}, options)}</span>
                </>
              ) : (
                <>
                  <Search aria-hidden />
                  {m.knowledge_body_open({}, options)}
                </>
              )}
            </Button>
          )}
        </div>
      )}
      {find && search && snapshot.state === 'ready' && (
        <DirectorySearch
          {...search}
          locale={locale}
          subjectId={subjectId}
          filterText={subjects[0]?.title}
          restored={mode === 'return' ? search.restored : undefined}
        />
      )}
      {page && !find && (
        <>
          {!page.documents?.length && page.notebooks.length === 0 && (
            <p role="status" className="border-t border-border py-6 text-muted-foreground">
              {page.next
                ? m.knowledge_navigation_sparse({}, options)
                : linked
                  ? m.rw_knowledge_linked_empty({}, options)
                  : snapshot.frontier.request.kind === 'owned' && snapshot.frontier.request.subjectId
                    ? m.rw_knowledge_filtered_empty({}, options)
                    : m.knowledge_navigation_empty({}, options)}
            </p>
          )}
          <ul className="min-w-0 divide-y divide-border empty:hidden border-y border-border">
            {page.documents?.map((row) => (
              <li key={row.documentId}>
                <Link
                  to="/knowledge/notebooks/$notebookId/documents/$documentId"
                  params={{ notebookId: row.notebookId, documentId: row.documentId }}
                  preload={false}
                  className="group flex min-w-0 items-center gap-3 rounded-sm py-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:px-2"
                >
                  <FileText aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]">
                    <RowHeading className="font-medium leading-snug group-hover:underline">
                      <bdi>{row.title}</bdi>
                    </RowHeading>
                    <div className="text-sm text-muted-foreground">
                      <bdi>{row.notebookTitle}</bdi>
                      {peers.has(row.documentId) && (
                        <bdi className="ms-2 font-mono text-xs">
                          {shortenIdentifier(row.documentId, peers.get(row.documentId))}
                        </bdi>
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
            {notebookChoices(page.notebooks, locale).map((choice) => {
              const { row, detail } = choice;
              const current = selectedId === row.notebookId;
              return (
                <li
                  key={row.notebookId}
                  className="flex min-w-0 items-center gap-2 aria-current:bg-muted/60"
                  aria-current={current || undefined}
                >
                  <Link
                    ref={current ? selected : undefined}
                    to="/knowledge/notebooks/$notebookId"
                    activeOptions={{ exact: true }}
                    params={{ notebookId: row.notebookId }}
                    aria-label={[`${m.knowledge_navigation_open_notebook({}, options)}: ${row.title}`, detail]
                      .filter(Boolean)
                      .join(' · ')}
                    onClick={(event) => {
                      if (
                        !directory ||
                        directory.operations.current?.() === false ||
                        visibleRequest.kind !== 'owned' ||
                        snapshot !== reading.getSnapshot() ||
                        event.button !== 0 ||
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey
                      )
                        return;
                      directory.returning?.openNotebook(
                        directory.binding,
                        row.notebookId,
                        visibleRequest,
                        detail,
                        subjects[0]?.title,
                      );
                    }}
                    preload={false}
                    className="group flex min-w-0 flex-1 items-center gap-3 rounded-sm py-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:gap-5 sm:px-2"
                  >
                    <BookOpen aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
                      <RowHeading className="min-w-0 flex-1 font-semibold leading-snug group-hover:underline">
                        <bdi>{row.title}</bdi>
                      </RowHeading>
                      <NotebookClue choice={choice} locale={locale} />
                    </div>
                    <ChevronRight
                      aria-hidden
                      className="hidden size-4 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 sm:block"
                    />
                  </Link>
                  <NotebookInformation notebookId={row.notebookId} choice={choice} locale={locale} />
                </li>
              );
            })}
          </ul>
          <VisitedPageNavigation
            section={
              linked ? m.rw_knowledge_linked_pages({}, options) : m.knowledge_private_choose_notebook({}, options)
            }
            locale={locale}
            busy={pending}
            {...cursorPageNavigation(reading.positions, page.next, (pages, trigger, keyboard) =>
              activate({ trigger, keyboard }, () => actions.turnPage(pages)),
            )}
          />
        </>
      )}
      {filterable && snapshot.state === 'denied' && subjectId && (
        <Button
          variant="outline"
          className={knowledgeNavigationControl}
          onClick={() => {
            resetSearch();
            setSubjects([]);
            actions.filter();
          }}
        >
          {m.rw_knowledge_notebooks({}, options)}
        </Button>
      )}
      {pending ? (
        <div role="status" className="space-y-3 text-sm text-muted-foreground">
          {m.knowledge_navigation_preparing({}, options)}
          {!page && <Skeleton className="h-12 w-full" />}
        </div>
      ) : snapshot.state !== 'ready' ? (
        <NavigationFailure
          state={snapshot.state}
          locale={locale}
          retry={(event) => activate(event, actions.retry)}
          restart={(event) => activate(event, actions.restart)}
        />
      ) : null}
    </section>
  );
}

export function NavigationFailure({
  state,
  locale,
  retry,
  restart,
}: {
  state: string;
  locale: string;
  retry: React.MouseEventHandler<HTMLButtonElement>;
  restart: React.MouseEventHandler<HTMLButtonElement>;
}) {
  const options = { locale: locale as never };
  return (
    <div role="alert" className="space-y-3">
      <p>
        {state === 'changed'
          ? m.knowledge_navigation_changed({}, options)
          : state === 'denied'
            ? m.knowledge_navigation_denied({}, options)
            : state === 'signed-out'
              ? m.knowledge_navigation_signed_out({}, options)
              : m.knowledge_navigation_unavailable({}, options)}
      </p>
      {state === 'changed' && (
        <Button type="button" className={knowledgeNavigationControl} onClick={restart}>
          {m.knowledge_navigation_restart({}, options)}
        </Button>
      )}
      {state === 'unavailable' && (
        <Button type="button" className={knowledgeNavigationControl} onClick={retry}>
          {m.knowledge_navigation_retry({}, options)}
        </Button>
      )}
    </div>
  );
}
