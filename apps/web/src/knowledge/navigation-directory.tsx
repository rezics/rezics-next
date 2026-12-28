import { Button } from '@rezics/ui/shadcn/button';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Link } from '@tanstack/react-router';
import { BookOpen, ChevronRight, Search, X } from 'lucide-react';
import { useId, useState, useSyncExternalStore } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { searchContentSubjects } from '../threads/content-subject-search';
import { DirectorySearch } from './directory-search';
import { useKnowledgeNavigationOrientation } from './navigation-focus';
import type { KnowledgeNavigationReading } from './navigation-model';
import { knowledgeNavigationControl } from './navigation-return-link';
import { notebookChoices } from './notebook-identity';

/** The flat owned-notebook directory deliberately keeps replacing native pages. */
export function KnowledgeNavigationRows({
  reading,
  locale,
  embedded,
  filterable,
  search,
}: {
  search:
    | Pick<
        React.ComponentProps<typeof DirectorySearch>,
        'operations' | 'binding' | 'returning' | 'conceal' | 'restored'
      >
    | undefined;
  reading: KnowledgeNavigationReading;
  locale: string;
  embedded: boolean;
  filterable: boolean;
}) {
  const snapshot = useSyncExternalStore(reading.subscribe, reading.getSnapshot, reading.getSnapshot);
  const options = { locale: locale as never };
  const { boundary, activate } = useKnowledgeNavigationOrientation(snapshot, reading.getSnapshot);
  const rowPrefix = useId();
  const [subjects, setSubjects] = useState<EntityPickerSubject[]>(() => {
    // Only restore the search field. No suggestion detail, cover or notebook rows travel with it.
    const frontier = search?.restored?.frontier;
    const id = frontier?.request.kind === 'owned' && frontier.request.subjectId;
    const title = frontier?.directorySearch?.filterText;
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
          {page.notebooks.length === 0 && (
            <p role="status" className="border-t border-border py-6 text-muted-foreground">
              {page.next
                ? m.knowledge_navigation_sparse({}, options)
                : snapshot.frontier.request.kind === 'owned' && snapshot.frontier.request.subjectId
                  ? m.rw_knowledge_filtered_empty({}, options)
                  : m.knowledge_navigation_empty({}, options)}
            </p>
          )}
          <ul className="min-w-0 divide-y divide-border empty:hidden border-y border-border">
            {notebookChoices(page.notebooks, locale).map(({ row, date: created, reference }) => (
              <li key={row.notebookId}>
                <Link
                  to="/knowledge/notebooks/$notebookId"
                  activeOptions={{ exact: true }}
                  params={{ notebookId: row.notebookId }}
                  aria-label={`${m.knowledge_navigation_open_notebook({}, options)}: ${row.title}`}
                  aria-describedby={`${rowPrefix}-date-${row.notebookId}`}
                  preload={false}
                  className="group flex min-w-0 items-center gap-3 rounded-sm py-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:gap-5 sm:px-2"
                >
                  <BookOpen aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
                    <RowHeading className="min-w-0 flex-1 font-semibold leading-snug group-hover:underline">
                      <bdi>{row.title}</bdi>
                    </RowHeading>
                    <span
                      id={`${rowPrefix}-date-${row.notebookId}`}
                      className="text-sm tabular-nums text-muted-foreground"
                    >
                      {m.knowledge_organization_notebook_created({}, options)} ·{' '}
                      <time dateTime={row.createdAt}>{created}</time>
                      {reference ? (
                        <>
                          {' '}
                          · <bdi className="whitespace-nowrap">{reference}</bdi>
                        </>
                      ) : null}
                    </span>
                  </div>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
          {page.next && (
            <Button
              variant="outline"
              className={knowledgeNavigationControl}
              disabled={pending}
              onClick={(event) => activate(event, actions.more)}
            >
              {m.knowledge_navigation_more({}, options)}
            </Button>
          )}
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
