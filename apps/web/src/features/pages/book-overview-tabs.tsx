import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent } from '@rezics/ui/shadcn/tabs';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { RelationDefinition } from '../../subject/relations';
import type { SubjectPageData } from './page-model';
import { RelationEvidenceLink, relationEvidenceHref } from './relation-evidence';
import { pageRelationProperties, subjectPageRealm } from './subject-page-summary';
import { subjectRelationsQuery, subjectViewPagesQuery } from './subject-queries';
import { bookContentsChaptersFragment } from './subject-visit-return';
import { subjectBody } from './subject-read';
import { bookTabViews, viewNavigationHref, type ViewNavigation } from './view-tabs';

export type BookSelection = ReturnType<typeof bookTabViews>[number] | 'chapters';
type Panel = Extract<BookSelection, 'contents' | 'relations'>;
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

function BookPanel({ overview, navigation, render, view, chapters }: PanelProps & { view: Panel; chapters: boolean }) {
  const { locale } = navigation;
  const request = subjectViewPagesQuery(
    overview.subject!,
    locale,
    view,
    undefined,
    subjectPageRealm(overview),
    undefined,
    overview.requestedReader ?? null,
    overview.requestedBoard,
  );
  const read = useQuery({ ...request, gcTime: 0, refetchOnWindowFocus: false, throwOnError: false });
  const result = read.data;
  const page =
    result?.kind === 'page' &&
    result.page.subject === overview.subject &&
    result.overview.subject === overview.subject &&
    result.page.context?.id === overview.context?.id &&
    result.overview.context?.id === overview.context?.id &&
    (!result.overview.views || result.overview.views.includes(view))
      ? result.page
      : undefined;
  const properties = view === 'relations' && page ? pageRelationProperties(page) : [];
  const definitions = useQuery({
    ...subjectRelationsQuery(properties, locale),
    enabled: properties.length > 0,
    throwOnError: false,
  });
  const options = { locale: locale as never };
  if (read.isPending || (read.isFetching && !read.isFetchedAfterMount))
    return <p role="status">{m.route_loading_page({}, options)}</p>;
  if (read.isError || !page || result?.kind !== 'page') {
    return (
      <div role="status" className="space-y-2">
        <p>{m.subject_section_failed({}, options)}</p>
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={read.isFetching}
          onClick={() => void read.refetch()}
        >
          {m.subject_section_retry({}, options)}
        </Button>
      </div>
    );
  }
  const content = render({
    view,
    page,
    currentHref: viewNavigationHref(navigation, view) + (chapters ? bookContentsChaptersFragment : ''),
    detailIdentity: subjectBody(result.overview),
    ...(view === 'relations' && definitions.data ? { relations: definitions.data } : {}),
    communityQueryKey: request.queryKey,
    refreshCommunityAdvice: async () => {
      await read.refetch();
    },
  });
  return view === 'relations' ? (
    <RelationEvidenceLink value={subjectPageRealm(page) ? undefined : relationEvidenceHref}>
      {content}
    </RelationEvidenceLink>
  ) : (
    content
  );
}

/** Keep the book identity and personal controls mounted while the selected panel owns its read. */
export function BookOverviewTabs({
  navigation,
  selection,
  select,
  bar,
  classification,
  children,
  ...panel
}: Omit<PanelProps, 'navigation'> & {
  navigation: ViewNavigation | undefined;
  selection: BookSelection;
  select(value: BookSelection): void;
  bar: ReactNode;
  classification: ReactNode;
  children: ReactNode;
}) {
  if (!navigation) return <>{children}</>;
  const views = bookTabViews(navigation.tabs);
  const active = selection === 'chapters' ? 'contents' : selection;
  return (
    <Tabs
      className="min-h-[calc(100svh-var(--shell-header-height,4rem))] min-w-0 gap-8"
      value={active}
      onValueChange={(value) => {
        const next = views.find((view) => view === value);
        if (next) select(next);
      }}
    >
      {bar}
      {views.map((view) => (
        <TabsContent key={view} className="min-w-0 text-base" value={view}>
          {view === 'overview' ? (
            <div className="flex min-w-0 flex-col gap-8">{children}</div>
          ) : view === 'classification' ? (
            classification
          ) : active === view ? (
            <BookPanel {...panel} navigation={navigation} view={view} chapters={selection === 'chapters'} />
          ) : null}
        </TabsContent>
      ))}
    </Tabs>
  );
}
