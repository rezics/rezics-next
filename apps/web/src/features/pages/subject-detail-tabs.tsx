import { useQuery } from '@tanstack/react-query';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Button } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent } from '@rezics/ui/shadcn/tabs';
import { Fragment, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { RelationDefinition } from '../../subject/read-contract';
import { LocalPanelPrefix } from './overview-context';
import type { SubjectPageData } from './page-model';
import { RelationEvidenceLink, relationEvidenceHref } from './relation-evidence';
import { pageRelationProperties, subjectPageRealm } from './subject-page-summary';
import { subjectRelationsQuery, subjectViewPagesQuery } from './subject-queries';
import { bookContentsChaptersFragment } from './subject-visit-return';
import { subjectBody } from './subject-read';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { SubjectStreamDirectory, subjectStreamHref } from './subject-streams';
import { profileRelationWindows } from './profile-relation-windows';
import { detailTabViews, viewNavigationHref, type ViewNavigation } from './view-tabs';

export type DetailSelection = ReturnType<typeof detailTabViews>[number] | 'chapters';
type Panel = Exclude<DetailSelection, 'overview' | 'classification' | 'chapters'>;
type PanelProps = {
  overview: SubjectPageData;
  navigation: ViewNavigation;
  render(input: {
    view: Panel;
    page: SubjectPageData;
    currentHref: string;
    detailIdentity: ReturnType<typeof subjectBody>;
    relations?: Record<string, RelationDefinition>;
    communityQueryKey: readonly unknown[];
    refreshCommunityAdvice(): Promise<void>;
  }): ReactNode;
};

// A large inverse directory can default to an empty role. Use a role already present on
// this subject only when the destination declares the same property and direction.
function populatedRoles(page: SubjectPageData, overview: SubjectPageData) {
  const windows = profileRelationWindows(overview);
  return (
    page.streams?.entries.filter(
      (entry) =>
        entry.direction === 'inverse' &&
        windows.some(
          ({ property, direction, status, valid, rows }) =>
            direction === entry.direction && property === entry.property && status === 200 && valid && rows.length > 0,
        ),
    ) ?? []
  );
}

function populatedRole(page: SubjectPageData, roles: ReturnType<typeof populatedRoles>) {
  const directory = page.streams;
  if (!directory?.selected) return;
  const current = profileRelationWindows(page).find(({ node }) => node === directory.selected);
  if (
    !current?.valid ||
    current.status !== 200 ||
    !current.complete ||
    current.cursor ||
    current.next ||
    current.count?.value ||
    current.rows.length ||
    current.caughtUp === false
  )
    return;
  return roles.find((entry) => entry.node !== directory.selected)?.node;
}

function DetailPanel({
  overview,
  navigation,
  render,
  view,
  active,
  chapters,
  node,
}: PanelProps & { view: Panel; active: boolean; chapters: boolean; node?: string }): ReactNode {
  const panelId = useId();
  const [retrying, setRetrying] = useState(false);
  const { locale } = navigation;
  const request = subjectViewPagesQuery(
    overview.subject!,
    locale,
    view,
    undefined,
    subjectPageRealm(overview),
    node,
    overview.requestedReader ?? null,
    overview.requestedBoard,
    undefined,
    undefined,
    panelId,
  );
  // Keep the read only for this mounted visit. A hidden panel can finish but won't start a refresh.
  const read = useQuery({ ...request, gcTime: 0, enabled: active, throwOnError: false });
  useLoadingFeedback(active && retrying);
  const result = read.data;
  const page =
    result?.kind === 'page' &&
    result.page.subject === overview.subject &&
    result.overview.subject === overview.subject &&
    result.page.context?.id === overview.context?.id &&
    result.overview.context?.id === overview.context?.id &&
    (result.page.requestedReader ?? null) === (overview.requestedReader ?? null) &&
    result.page.requestedBoard === overview.requestedBoard &&
    (!result.overview.views || result.overview.views.includes(view))
      ? result.page
      : undefined;
  const roles = page && (view === 'works' || view === 'appearances') ? populatedRoles(page, overview) : [];
  const preferred = !node && page && roles.length ? populatedRole(page, roles) : undefined;
  const properties = page && !preferred ? pageRelationProperties(page) : [];
  const definitions = useQuery({
    ...subjectRelationsQuery(properties, locale),
    enabled: active && properties.length > 0,
    throwOnError: false,
  });
  const options = { locale: locale as never };
  if (read.isPending)
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">{m.route_loading_page({}, options)}</span>
        <Skeleton className="h-10 w-48 max-w-full" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-3/4" />
      </div>
    );
  const failure = (
    <div role="status" className="space-y-2">
      <p>{m.subject_section_failed({}, options)}</p>
      <Button
        type="button"
        variant="outline"
        className="ui-control"
        disabled={read.isFetching}
        onClick={async () => {
          setRetrying(true);
          try {
            await read.refetch();
          } finally {
            setRetrying(false);
          }
        }}
      >
        {m.subject_section_retry({}, options)}
      </Button>
    </div>
  );
  if (!page || result?.kind !== 'page') return failure;
  if (preferred)
    return (
      <DetailPanel
        key={preferred}
        overview={overview}
        navigation={navigation}
        render={render}
        view={view}
        active={active}
        chapters={chapters}
        node={preferred}
      />
    );
  const baseHref = viewNavigationHref(navigation, view);
  const shortcuts = roles.length > 1 && roles.some((role) => role.node === page.streams?.selected) ? roles : [];
  const otherEntries = page.streams?.entries.filter((entry) => !shortcuts.includes(entry));
  const content = render({
    view,
    page,
    currentHref: node ? subjectStreamHref(baseHref, node) : baseHref + (chapters ? bookContentsChaptersFragment : ''),
    detailIdentity: subjectBody(result.overview),
    ...(definitions.data ? { relations: definitions.data } : {}),
    communityQueryKey: request.queryKey,
    refreshCommunityAdvice: async () => {
      await read.refetch();
    },
  });
  return (
    <LocalPanelPrefix value={'detail-' + view + '-'}>
      {page.streams?.selected && shortcuts.length > 0 && (
        <SubjectStreamDirectory
          baseHref={baseHref}
          streams={{ selected: page.streams.selected, entries: shortcuts }}
          document={page.document}
          locale={locale}
          relations={definitions.data}
        />
      )}
      {page.streams?.selected && page.streams.entries.length > 1 && !!otherEntries?.length && (
        <NativeDisclosure
          className="my-3"
          label={
            shortcuts.length
              ? m.subject_more_views({}, options)
              : view === 'works'
                ? m.subject_credit_role({}, options)
                : navigation.labels.names[view]
          }
        >
          <SubjectStreamDirectory
            baseHref={baseHref}
            streams={{ selected: page.streams.selected, entries: otherEntries }}
            document={page.document}
            locale={locale}
            relations={definitions.data}
          />
        </NativeDisclosure>
      )}
      {view === 'relations' ? (
        <RelationEvidenceLink value={subjectPageRealm(page) ? undefined : relationEvidenceHref}>
          {content}
        </RelationEvidenceLink>
      ) : (
        content
      )}
      {read.isRefetchError && failure}
    </LocalPanelPrefix>
  );
}

/** Keep the subject identity and personal controls mounted while the selected panel owns its read. */
export function SubjectDetailTabs({
  navigation,
  selection,
  chaptersRequested,
  select,
  bar,
  classification,
  children,
  overviewTools,
  panelScope,
  ...panel
}: Omit<PanelProps, 'navigation'> & {
  navigation: ViewNavigation | undefined;
  selection: DetailSelection;
  chaptersRequested: boolean;
  select(value: DetailSelection): void;
  bar: ReactNode;
  classification: ReactNode;
  children: ReactNode;
  overviewTools: ReactNode;
  panelScope: string;
}) {
  const active = selection === 'chapters' ? 'contents' : selection;
  const visited = useVisitedTabs(active);
  const root = useRef<HTMLDivElement>(null);
  const offsets = useRef(new Map<DetailSelection, number>());
  const restore = useRef<number | null>(null);
  // Local panels share one URL and the document scroll. Restore before paint, after the old
  // panel has left layout, even if a shorter destination clamped the document's scroll range.
  useLayoutEffect(() => {
    const top = restore.current;
    restore.current = null;
    if (root.current && top !== null) {
      const delta = root.current.getBoundingClientRect().top - top;
      if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: 'instant' });
    }
  }, [active]);
  const content = overviewTools ? (
    <>
      <Fragment key={panelScope}>{children}</Fragment>
      {overviewTools}
    </>
  ) : (
    children
  );
  if (!navigation) return <>{content}</>;
  const views = detailTabViews(navigation.tabs, !!classification);
  return (
    <Tabs
      ref={root}
      className="min-h-[calc(100svh-var(--shell-header-height,4rem))] min-w-0 gap-8"
      value={active}
      onValueChange={(value) => {
        const next = views.find((view) => view === value);
        if (!next || next === active) return;
        const tabs = root.current;
        const bar = tabs?.querySelector<HTMLElement>('[data-slot="view-tabs"]');
        if (tabs && bar) {
          const top = tabs.getBoundingClientRect().top;
          const pinned = Number.parseFloat(getComputedStyle(bar).top);
          offsets.current.set(active, Math.max(0, pinned - top));
          if (top <= pinned + 1) restore.current = pinned - (offsets.current.get(next) ?? 0);
        }
        select(next);
      }}
    >
      {bar}
      {views.map((view) => (
        <TabsContent
          key={view === 'overview' ? view : view + panelScope}
          keepMounted={visited.includes(view)}
          className="min-w-0 text-base"
          value={view}
        >
          {view === 'overview' ? (
            <div className="flex min-w-0 flex-col gap-8">{content}</div>
          ) : view === 'classification' ? (
            classification
          ) : (
            <DetailPanel
              {...panel}
              navigation={navigation}
              view={view}
              active={active === view}
              chapters={view === 'contents' && chaptersRequested}
            />
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}
