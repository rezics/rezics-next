import { NotebookBodySearch } from './body-search';
import type { BodyRequest, BodyRead } from './body-read';
import { NotebookTitleSearch } from './title-search';
import type { TitleRequest, TitleRead } from './title-read';
import { Input } from '@rezics/ui/shadcn/input';
import { outlineFilter } from './outline-filter';
import { placementLabels } from './placement-labels';
import { notebookChoices, NotebookInformation } from './notebook-identity';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { knowledgeSummary } from './workspace';
import { ArrowLeft, BookOpen, ChevronRight, Plus, Search, X } from 'lucide-react';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { coverSrc } from '../media/cover-src';
import { searchContentSubjects } from '../threads/content-subject-search';
import { KnowledgeOrganizationOwner } from './organization-page';
import type { OrganizationOperations } from './organization-read';
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { websiteSignInHref } from '../session/return-target';
import { sessionRecoverySignInHref } from '../session/unavailable';
import { PageHeading } from '../shell/page-heading';
import {
  KnowledgeNavigationReading,
  knowledgeNavigationRoot,
  type KnowledgeNavigationFrontier,
  type KnowledgeNavigationReader,
} from './navigation-model';
import type { KnowledgeNavigationAddress } from './navigation-read';
import {
  KnowledgeOutlineReading,
  type KnowledgeOutlineBranch,
  type KnowledgeOutlineSnapshot,
} from './navigation-reading';
import { KnowledgeNavigationReturn } from './navigation-return';
import { useKnowledgeNavigationOrientation } from './navigation-focus';
import type { KnowledgeNavigationRestoration } from './navigation-return';
import { knowledgeNavigationControl, knowledgeNavigationLink } from './navigation-return-link';

export type KnowledgeNavigationAccess = 'available' | 'preparing' | 'denied' | 'unavailable' | 'signed-out';
export type KnowledgeNavigationOperations = Readonly<{
  read: KnowledgeNavigationReader;
  findBodies?: (request: BodyRequest, signal: AbortSignal) => Promise<BodyRead>;
  findTitles?: (request: TitleRequest) => Promise<TitleRead>;
  organization?: OrganizationOperations;
  canCreateChild?: boolean;
  current?: () => boolean;
  subscribeRetirement?: (retire: () => void) => () => void;
}>;
const sourceIds = new WeakMap<object, number>();
let sourceSequence = 0;
function sourceId(source: object) {
  let id = sourceIds.get(source);
  if (!id) {
    id = ++sourceSequence;
    sourceIds.set(source, id);
  }
  return id;
}

type NavigationPresentation = {
  notebookTitle?: string | undefined;
  role?: 'reader' | 'editor' | undefined;
  primaryAction?: React.ReactNode;
  actions?: React.ReactNode;
};

function NavigationFrame({
  locale,
  children,
  outline,
  notebookId,
  notebookTitle,
  role,
  primaryAction,
  actions,
}: NavigationPresentation & {
  locale: string;
  children: React.ReactNode;
  outline: boolean;
  notebookId?: string | undefined;
}) {
  const options = { locale: locale as never };
  return (
    <div
      className="mx-auto w-full min-w-0 max-w-3xl space-y-6 pb-12 text-foreground [overflow-wrap:anywhere]"
      data-private-knowledge-navigation
    >
      <header className="min-w-0 space-y-3">
        {outline && (
          <Link
            to="/knowledge"
            search={{ view: 'notebooks' }}
            activeOptions={{ exact: true }}
            preload={false}
            className={`${knowledgeNavigationLink} min-h-10 text-sm`}
          >
            <ArrowLeft aria-hidden className="mr-2 size-4 shrink-0" />
            {m.rw_knowledge_notebooks({}, options)}
          </Link>
        )}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <PageHeading className="flex-auto">
            {outline
              ? (notebookTitle ?? m.knowledge_navigation_outline({}, options))
              : m.rw_knowledge_notebooks({}, options)}
          </PageHeading>
          {notebookId && <NotebookInformation key={notebookId} notebookId={notebookId} locale={locale} />}
          {primaryAction}
        </div>
        {role && (
          <p className="text-sm text-muted-foreground">
            {role === 'reader'
              ? m.knowledge_collaboration_read_only({}, options)
              : m.knowledge_collaboration_editor({}, options)}
          </p>
        )}
      </header>
      {children}
      {actions}
    </div>
  );
}

/** Stories and mounted regressions enter at the same access/source/address replacement boundary. */
export function KnowledgeNavigationEntry({
  address,
  locale,
  binding,
  access: admission,
  operations,
  returning,
  retryAccess,
  outlineVisit = 0,
  embedded = false,
  selectedDocumentId,
  ...presentation
}: NavigationPresentation & {
  address: KnowledgeNavigationAddress;
  locale: string;
  binding: string;
  access: KnowledgeNavigationAccess;
  operations: KnowledgeNavigationOperations;
  returning?: KnowledgeNavigationReturn | undefined;
  retryAccess?: () => void;
  outlineVisit?: number;
  embedded?: boolean;
  selectedDocumentId?: string | undefined;
}) {
  const options = { locale: locale as never };
  const owner = JSON.stringify([address, locale, binding, admission, sourceId(operations)]);
  const [closed, setClosed] = useState<{ owner: string; access: 'denied' | 'signed-out' }>();
  if (closed && closed.owner !== owner) setClosed(undefined);
  const access = closed?.owner === owner ? closed.access : admission;
  const conceal = useCallback(
    (access: 'denied' | 'signed-out') => {
      returning?.clear();
      setClosed({ owner, access });
    },
    [owner, returning],
  );
  const content =
    access === 'available' ? (
      <KnowledgeNavigationOwner
        key={JSON.stringify([owner, outlineVisit])}
        conceal={conceal}
        address={address}
        locale={locale}
        binding={binding}
        operations={operations}
        returning={returning}
        selectedDocumentId={selectedDocumentId}
        embedded={embedded}
      />
    ) : (
      <div className="space-y-4" role={access === 'denied' || access === 'unavailable' ? 'alert' : 'status'}>
        {access !== 'signed-out' && (
          <p>
            {access === 'denied'
              ? m.knowledge_navigation_denied({}, options)
              : access === 'unavailable'
                ? m.knowledge_navigation_unavailable({}, options)
                : m.knowledge_navigation_preparing({}, options)}
          </p>
        )}
        {access === 'signed-out' && (
          <a
            className={knowledgeNavigationLink}
            href={
              address.kind === 'owned'
                ? websiteSignInHref(`/${locale}/knowledge?view=notebooks`)
                : sessionRecoverySignInHref(`/${locale}/knowledge/notebooks/${address.notebookId}`)
            }
          >
            {address.kind === 'owned'
              ? m.rw_knowledge_notebooks({}, options)
              : m.knowledge_navigation_open_notebook({}, options)}
          </a>
        )}
        {access === 'unavailable' && retryAccess && (
          <Button className={knowledgeNavigationControl} onClick={retryAccess}>
            {m.knowledge_navigation_retry({}, options)}
          </Button>
        )}
      </div>
    );
  return embedded ? (
    content
  ) : (
    <NavigationFrame
      locale={locale}
      outline={address.kind === 'outline'}
      notebookId={access === 'available' && address.kind === 'outline' ? address.notebookId : undefined}
      {...(access === 'available' ? presentation : { primaryAction: closed ? undefined : presentation.primaryAction })}
    >
      {content}
    </NavigationFrame>
  );
}

function KnowledgeNavigationOwner({
  conceal,
  address,
  locale,
  binding,
  operations,
  returning,
  selectedDocumentId,
  embedded,
}: {
  conceal: (access: 'denied' | 'signed-out') => void;
  selectedDocumentId?: string | undefined;
  embedded?: boolean | undefined;
  address: KnowledgeNavigationAddress;
  locale: string;
  binding: string;
  operations: KnowledgeNavigationOperations;
  returning?: KnowledgeNavigationReturn | undefined;
}) {
  const [initialized, setInitialized] = useState(false);
  const [search, setSearch] = useState<{ mode: 'title' | 'body'; query: string }>();
  const [closedSearch, setClosedSearch] = useState<'title' | 'body'>();
  const initial = useRef<KnowledgeNavigationRestoration & { frontier: KnowledgeNavigationFrontier }>(null);
  const [reading, setReading] = useState<KnowledgeNavigationReading>();
  useLayoutEffect(() => {
    if (!initial.current) {
      const restored = address.kind === 'outline' ? returning?.take(binding, address.notebookId) : undefined;
      if (address.kind === 'owned') returning?.clear();
      if (restored?.frontier?.titles) setSearch({ mode: 'title', query: restored.frontier.titles.titlePrefix });
      if (restored?.frontier?.bodies) setSearch({ mode: 'body', query: restored.frontier.bodies.q });
      initial.current = {
        ...restored,
        frontier: restored?.frontier ?? knowledgeNavigationRoot(address),
        expired: restored?.expired ?? false,
      };
    }
    const { frontier, expired } = initial.current;
    if (address.kind === 'outline') {
      setReading(undefined);
      setInitialized(true);
      return;
    }
    const current = new KnowledgeNavigationReading(operations.read, frontier, expired, operations.current);
    const stop = operations.subscribeRetirement?.(() => current.retire());
    setReading(current);
    if (!expired)
      queueMicrotask(() => {
        void current.open();
      });
    return () => {
      stop?.();
      current.retire();
    };
  }, [JSON.stringify(address), binding, operations, returning]);
  if (address.kind === 'outline' && initialized && initial.current) {
    if (search && (search.mode === 'body' ? operations.findBodies : operations.findTitles)) {
      const SearchView = search.mode === 'body' ? NotebookBodySearch : NotebookTitleSearch;
      return (
        <SearchView
          conceal={conceal}
          notebookId={address.notebookId}
          initial={search.query}
          locale={locale}
          operations={operations}
          binding={binding}
          returning={returning}
          restored={closedSearch ? undefined : initial.current}
          close={() => {
            initial.current?.orientation?.cancel();
            initial.current = { frontier: knowledgeNavigationRoot(address), expired: false };
            setClosedSearch(search.mode);
            setSearch(undefined);
          }}
        />
      );
    }
    return (
      <KnowledgeOutlineOwner
        address={address}
        frontier={initial.current.frontier}
        find={!embedded && operations.findTitles ? (query) => setSearch({ mode: 'title', query }) : undefined}
        findBody={!embedded && operations.findBodies ? (query) => setSearch({ mode: 'body', query }) : undefined}
        focusFind={closedSearch}
        expired={initial.current.expired}
        locale={locale}
        binding={binding}
        operations={operations}
        returning={returning}
        restored={initial.current}
        embedded={embedded}
        selectedDocumentId={selectedDocumentId ?? initial.current.documentId}
      />
    );
  }
  if (!reading) return <p role="status">{m.knowledge_navigation_preparing({}, { locale: locale as never })}</p>;
  return (
    <KnowledgeNavigationRows
      reading={reading}
      locale={locale}
      embedded={!!embedded}
      filterable={!embedded && address.kind === 'owned' && address.subjectId === undefined}
    />
  );
}

/** The flat owned-notebook directory deliberately keeps replacing native pages. */
function KnowledgeNavigationRows({
  reading,
  locale,
  embedded,
  filterable,
}: {
  reading: KnowledgeNavigationReading;
  locale: string;
  embedded: boolean;
  filterable: boolean;
}) {
  const snapshot = useSyncExternalStore(reading.subscribe, reading.getSnapshot, reading.getSnapshot);
  const options = { locale: locale as never };
  const { boundary, activate } = useKnowledgeNavigationOrientation(snapshot, reading.getSnapshot);
  const rowPrefix = useId();
  const [subjects, setSubjects] = useState<EntityPickerSubject[]>([]);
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
      {filterable && !denied && (
        <div className="min-w-0 sm:max-w-80">
          <EntityPicker
            search={searchContentSubjects}
            src={coverSrc}
            placeholder={m.rw_knowledge_filter({}, options)}
            label={m.rw_knowledge_filter({}, options)}
            value={subjects}
            onValueChange={(next) => {
              if (reading.getSnapshot() !== snapshot) return;
              setSubjects(next);
              actions.filter(next[0]?.id);
            }}
          />
        </div>
      )}
      {page && (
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
                          · <bdi>{reference}</bdi>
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
      {filterable && snapshot.state === 'denied' && subjects.length > 0 && (
        <Button
          variant="outline"
          className={knowledgeNavigationControl}
          onClick={() => {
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

function NavigationFailure({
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

function KnowledgeOutlineOwner({
  find,
  findBody,
  focusFind,
  address,
  frontier,
  expired,
  operations,
  locale,
  binding,
  returning,
  restored,
  embedded,
  selectedDocumentId,
}: {
  address: Extract<KnowledgeNavigationAddress, { kind: 'outline' }>;
  find: ((query: string) => void) | undefined;
  findBody: ((query: string) => void) | undefined;
  focusFind: 'title' | 'body' | undefined;
  frontier: KnowledgeNavigationFrontier;
  expired: boolean;
  operations: KnowledgeNavigationOperations;
  locale: string;
  binding: string;
  returning?: KnowledgeNavigationReturn | undefined;
  restored?: KnowledgeNavigationRestoration | undefined;
  embedded?: boolean | undefined;
  selectedDocumentId?: string | undefined;
}) {
  const [reading, setReading] = useState<KnowledgeOutlineReading>();
  const [organizationOpened, setOrganizationOpened] = useState(false);
  const [organizationFrontier] = useState(() => knowledgeNavigationRoot(address));
  const organization = useMemo<OrganizationOperations | undefined>(() => {
    const source = operations.organization;
    return source
      ? {
          ...source,
          move: async (intent) => {
            const result = await source.move(intent);
            if (result.state === 'acknowledged' || result.state === 'conflict') reading?.invalidate();
            return result;
          },
        }
      : undefined;
  }, [operations.organization, reading]);
  useLayoutEffect(() => {
    const current = new KnowledgeOutlineReading(operations.read, frontier, expired, operations.current);
    const stop = operations.subscribeRetirement?.(() => current.retire());
    setReading(current);
    if (!expired)
      queueMicrotask(() => {
        void current.open();
      });
    return () => {
      stop?.();
      current.retire();
    };
  }, [operations, frontier, expired]);
  const options = { locale: locale as never };
  return (
    <div className="min-w-0 space-y-6">
      {reading ? (
        <KnowledgeOutlineRows
          find={find}
          findBody={findBody}
          focusFind={focusFind}
          reading={reading}
          locale={locale}
          binding={binding}
          returning={returning}
          restored={restored}
          embedded={embedded}
          selectedDocumentId={selectedDocumentId}
          canCreateChild={operations.canCreateChild === true}
        />
      ) : (
        <p role="status">{m.knowledge_navigation_preparing({}, options)}</p>
      )}
      {organization && (
        <details
          data-knowledge-organization
          className="min-w-0 border-t border-border"
          onToggle={(event) => {
            if (event.currentTarget.open) setOrganizationOpened(true);
          }}
        >
          <NativeDisclosureSummary className={knowledgeSummary}>
            {m.knowledge_navigation_organization({}, options)}
          </NativeDisclosureSummary>
          {organizationOpened && (
            <KnowledgeOrganizationOwner
              frontier={organizationFrontier}
              expired={false}
              locale={locale}
              binding={binding}
              operations={organization}
              current={operations.current}
              subscribeRetirement={operations.subscribeRetirement}
              returning={returning}
              embedded={embedded}
              selectedDocumentId={selectedDocumentId}
            />
          )}
        </details>
      )}
    </div>
  );
}

type InspectNote = (event: React.MouseEvent<HTMLButtonElement>, documentId: string, suffix: string) => void;

export function KnowledgeOutlineRows({
  reading,
  ...props
}: {
  reading: KnowledgeOutlineReading;
  find?: ((query: string) => void) | undefined;
  findBody?: ((query: string) => void) | undefined;
  focusFind?: 'title' | 'body' | undefined;
  inspectNote?: InspectNote | undefined;
  chooseNote?: ((placementId: string, label: string) => React.ReactNode) | undefined;
  canCreateChild: boolean;
  locale: string;
  binding: string;
  returning?: KnowledgeNavigationReturn | undefined;
  restored?: KnowledgeNavigationRestoration | undefined;
  embedded?: boolean | undefined;
  selectedDocumentId?: string | undefined;
}) {
  const snapshot = useSyncExternalStore(reading.subscribe, reading.getSnapshot, reading.getSnapshot);
  const regionPrefix = useId();
  const [query, setQuery] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const root = snapshot.branches.get(snapshot.root)!;
  const options = { locale: props.locale as never };
  const filter = useMemo(() => outlineFilter(snapshot, query, props.locale), [snapshot, query, props.locale]);
  const available = root.rows.length > 0 || root.next !== null;
  if (!available && query) setQuery('');
  return (
    <div className="min-w-0 space-y-2">
      {available && (
        <>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className={`relative min-w-0 flex-1 basis-48 ${props.findBody ? 'max-sm:basis-full' : ''}`}>
              <Search
                aria-hidden
                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                ref={field}
                type="search"
                autoComplete="off"
                className="ui-control w-full ps-9 pe-11 [&::-webkit-search-cancel-button]:hidden"
                aria-label={m.knowledge_outline_filter({}, options)}
                placeholder={m.knowledge_outline_filter({}, options)}
                maxLength={512}
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Enter') event.preventDefault();
                  if (event.key === 'Escape' && query) {
                    event.preventDefault();
                    event.stopPropagation();
                    setQuery('');
                  }
                }}
              />
              {query && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={m.knowledge_outline_clear({}, options)}
                  className="ui-touch-target absolute end-0 top-1/2 -translate-y-1/2"
                  onClick={() => {
                    setQuery('');
                    field.current?.focus();
                  }}
                >
                  <X aria-hidden />
                </Button>
              )}
            </div>
            {props.findBody && (
              <Button
                type="button"
                variant="outline"
                className={knowledgeNavigationControl}
                autoFocus={props.focusFind === 'body'}
                onClick={() => props.findBody?.(query.trim())}
              >
                {m.knowledge_body_open({}, options)}
              </Button>
            )}
            {props.find && (
              <Button
                type="button"
                variant="outline"
                className={knowledgeNavigationControl}
                autoFocus={props.focusFind === 'title'}
                onClick={() => props.find?.(query.trim())}
              >
                {m.knowledge_find_open({}, options)}
              </Button>
            )}
          </div>
          {filter && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.knowledge_outline_matches({ count: filter.matches.size }, options)}
            </p>
          )}
        </>
      )}
      <KnowledgeOutlineBranchRows
        filter={filter}
        {...props}
        reading={reading}
        snapshot={snapshot}
        parent={snapshot.root}
        regionPrefix={regionPrefix}
      />
    </div>
  );
}

function KnowledgeOutlineBranchRows({
  reading,
  snapshot,
  filter,
  inspectNote,
  chooseNote,
  parent,
  regionPrefix,
  locale,
  binding,
  returning,
  restored,
  embedded,
  selectedDocumentId,
  canCreateChild,
}: {
  reading: KnowledgeOutlineReading;
  inspectNote?: InspectNote | undefined;
  chooseNote?: ((placementId: string, label: string) => React.ReactNode) | undefined;
  canCreateChild: boolean;
  snapshot: KnowledgeOutlineSnapshot;
  filter: ReturnType<typeof outlineFilter>;
  parent: string | null;
  regionPrefix: string;
  locale: string;
  binding: string;
  returning?: KnowledgeNavigationReturn | undefined;
  restored?: KnowledgeNavigationRestoration | undefined;
  embedded?: boolean | undefined;
  selectedDocumentId?: string | undefined;
}) {
  const branch = snapshot.branches.get(parent)!;
  const root = parent === snapshot.root;
  useLoadingFeedback(branch.state === 'preparing');
  const options = { locale: locale as never };
  const branchIdentity = root ? null : parent;
  const getBranch = useCallback(() => {
    const latest = reading.getSnapshot();
    return latest.branches.get(root ? latest.root : branchIdentity) ?? branch;
  }, [reading, root, branchIdentity]);
  const { boundary, selected, activate } = useKnowledgeNavigationOrientation<KnowledgeOutlineBranch>(
    branch,
    getBranch,
    {
      embedded,
      restored: root ? restored : undefined,
      selectedDocumentId,
    },
  );
  const actions = reading.actions(parent, branch);
  const placementTitle = placementLabels(branch.rows.map(({ placement }) => placement));
  const RowHeading = embedded ? 'h3' : 'h2';
  return (
    <section
      ref={boundary}
      tabIndex={-1}
      className="min-w-0 space-y-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      aria-label={root ? m.knowledge_navigation_reading({}, options) : branch.frontier.breadcrumbs.at(-1)?.title}
      aria-busy={branch.state === 'preparing'}
    >
      {root && (branch.frontier.request.parentPlacementId !== null || branch.frontier.request.cursor !== undefined) && (
        <nav aria-label={m.knowledge_navigation_breadcrumbs({}, options)}>
          <Button
            variant="ghost"
            className={knowledgeNavigationControl}
            disabled={branch.state === 'preparing'}
            onClick={(event) => activate(event, actions.root)}
          >
            {m.knowledge_navigation_root({}, options)}
          </Button>
        </nav>
      )}
      {root && branch.frontier.breadcrumbs.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {[m.knowledge_navigation_root({}, options), ...branch.frontier.breadcrumbs.map((crumb) => crumb.title)].join(
            ' / ',
          )}
        </p>
      )}
      {branch.rows.length > 0 && (
        <ul className="min-w-0 divide-y divide-border">
          {branch.rows.map((supplied) => {
            const row = supplied.placement;
            const child = snapshot.branches.get(row.placementId);
            const match = filter?.matches.has(row.placementId);
            const expanded = filter ? filter.paths.has(row.placementId) : (child?.expanded ?? false);
            if (filter && !match && !expanded) return null;
            const regionId = `${regionPrefix}-${row.placementId}`;
            return (
              <li key={row.placementId} data-knowledge-placement={row.placementId} className="min-w-0">
                <div
                  className={`flex min-w-0 items-start rounded-md py-0.5 hover:bg-accent/60 ${
                    row.documentId === selectedDocumentId ? 'bg-accent text-accent-foreground' : ''
                  }`}
                >
                  {filter ? (
                    <span className="flex min-h-11 w-6 shrink-0 items-center justify-center">
                      {expanded && <ChevronRight aria-hidden className="size-4 rotate-90 text-muted-foreground" />}
                    </span>
                  ) : (
                    <Button
                      type="button"
                      size="icon-lg"
                      variant="ghost"
                      className="ui-touch-target shrink-0 text-muted-foreground"
                      title={
                        expanded
                          ? m.knowledge_navigation_collapse({}, options)
                          : m.knowledge_navigation_children({}, options)
                      }
                      aria-expanded={expanded}
                      aria-controls={regionId}
                      disabled={branch.frontier.breadcrumbs.length >= 32}
                      onClick={() => actions.toggle(row)}
                    >
                      <ChevronRight aria-hidden className={expanded ? 'rotate-90' : ''} />
                      <span className="sr-only">
                        {expanded
                          ? m.knowledge_navigation_collapse({}, options)
                          : m.knowledge_navigation_children({}, options)}
                        : {placementTitle(row)}
                      </span>
                    </Button>
                  )}
                  <RowHeading
                    className={`min-w-0 flex-1 font-medium leading-snug ${match ? 'font-semibold' : filter ? 'text-muted-foreground' : ''}`}
                  >
                    {chooseNote ? (
                      chooseNote(row.placementId, placementTitle(row))
                    ) : inspectNote ? (
                      row.documentId === selectedDocumentId ? (
                        <span aria-current="page" className="ui-control flex items-center py-2 text-sm">
                          {placementTitle(row)}
                        </span>
                      ) : (
                        <Button
                          type="button"
                          variant="link"
                          className="ui-control w-full justify-start px-0 py-2 text-start leading-snug text-inherit"
                          aria-label={`${m.knowledge_reference_inspect({}, options)} — ${placementTitle(row)}`}
                          onClick={(event) =>
                            inspectNote(event, row.documentId, placementTitle(row).slice(row.title.length))
                          }
                        >
                          <bdi className="min-w-0 wrap-anywhere">{placementTitle(row)}</bdi>
                        </Button>
                      )
                    ) : (
                      <Link
                        to="/knowledge/notebooks/$notebookId/documents/$documentId"
                        params={{ notebookId: branch.frontier.request.notebookId, documentId: row.documentId }}
                        preload={false}
                        className={`ui-control flex items-center rounded-sm py-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring ${embedded ? 'text-sm' : 'text-base'}`}
                        ref={
                          (
                            restored?.placementId
                              ? row.placementId === restored.placementId
                              : row.documentId === selectedDocumentId
                          )
                            ? selected
                            : undefined
                        }
                        aria-current={row.documentId === selectedDocumentId ? 'page' : undefined}
                        onClick={(event) => {
                          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                            return;
                          const frontier = reading.remember(parent, branch, supplied);
                          if (frontier)
                            returning?.save(
                              binding,
                              { notebookId: branch.frontier.request.notebookId, documentId: row.documentId },
                              frontier,
                              row.placementId,
                            );
                        }}
                      >
                        <span className="sr-only">{m.knowledge_navigation_open_document({}, options)}: </span>
                        {placementTitle(row)}
                      </Link>
                    )}
                  </RowHeading>
                  {canCreateChild &&
                  branch.state === 'ready' &&
                  supplied.frontier.structureRevisionId &&
                  supplied.frontier.breadcrumbs.length < 31 ? (
                    <Link
                      to="/knowledge/new"
                      search={{
                        notebookId: branch.frontier.request.notebookId,
                        parentDocumentId: row.documentId,
                        parentPlacementId: row.placementId,
                        structureRevisionId: supplied.frontier.structureRevisionId,
                      }}
                      preload={false}
                      className="ui-touch-target inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                      title={m.knowledge_navigation_create_child({}, options)}
                      onClick={(event) => {
                        if (!reading.remember(parent, branch, supplied)) event.preventDefault();
                      }}
                    >
                      <Plus aria-hidden className="size-4" />
                      <span className="sr-only">
                        {m.knowledge_navigation_create_child({}, options)}: {placementTitle(row)}
                      </span>
                    </Link>
                  ) : null}
                </div>
                <div
                  id={regionId}
                  hidden={!expanded}
                  className={branch.frontier.breadcrumbs.length < 4 ? 'min-w-0 border-l border-border pl-2' : 'min-w-0'}
                >
                  {expanded && (
                    <KnowledgeOutlineBranchRows
                      filter={filter}
                      inspectNote={inspectNote}
                      chooseNote={chooseNote}
                      reading={reading}
                      snapshot={snapshot}
                      parent={row.placementId}
                      regionPrefix={regionPrefix}
                      locale={locale}
                      binding={binding}
                      returning={returning}
                      embedded={embedded}
                      selectedDocumentId={selectedDocumentId}
                      canCreateChild={canCreateChild}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {branch.state === 'preparing' || branch.state === 'retired' ? (
        <p role="status">{m.knowledge_navigation_preparing({}, options)}</p>
      ) : branch.state !== 'ready' ? (
        <NavigationFailure
          state={branch.state}
          locale={locale}
          retry={(event) => activate(event, actions.retry)}
          restart={(event) => activate(event, actions.restart)}
        />
      ) : (
        <>
          {branch.rows.length === 0 && (
            <p role="status">
              {branch.next
                ? m.knowledge_navigation_sparse({}, options)
                : m.knowledge_navigation_empty_outline({}, options)}
            </p>
          )}
          {branch.frontier.breadcrumbs.length >= 32 && <p role="status">{m.knowledge_navigation_depth({}, options)}</p>}
          {branch.next && (
            <Button
              type="button"
              className={knowledgeNavigationControl}
              onClick={(event) => activate(event, actions.more)}
            >
              {m.knowledge_navigation_more({}, options)}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
