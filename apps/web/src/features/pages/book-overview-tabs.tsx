import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent } from '@rezics/ui/shadcn/tabs';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { SubjectPageData } from './page-model';
import { subjectPageRealm } from './subject-page-summary';
import { subjectViewPagesQuery } from './subject-queries';
import { bookContentsChaptersFragment } from './subject-visit-return';
import { subjectBody } from './subject-read';
import { BookReviewsContext } from './subject-community-view';
import { viewNavigationHref, type ViewNavigation } from './view-tabs';

type Panel = 'contents' | 'reviews';
export type BookSelection = 'overview' | Panel | 'chapters';
type PanelProps = {
  overview: SubjectPageData;
  navigation: ViewNavigation;
  render(input: {
    view: Panel;
    page: SubjectPageData;
    currentHref: string;
    detailIdentity: ReturnType<typeof subjectBody>;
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
  const options = { locale: locale as never };
  if (read.isPending || (read.isFetching && !read.isFetchedAfterMount))
    return <p role="status">{m.route_loading_page({}, options)}</p>;
  const result = read.data;
  if (
    read.isError ||
    result?.kind !== 'page' ||
    result.page.subject !== overview.subject ||
    result.page.context?.id !== overview.context?.id ||
    (result.overview.views && !result.overview.views.includes(view))
  ) {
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
  return (
    <BookReviewsContext value={view === 'reviews'}>
      {render({
        view,
        page: result.page,
        currentHref: viewNavigationHref(navigation, view) + (chapters ? bookContentsChaptersFragment : ''),
        detailIdentity: view === 'contents' ? subjectBody(result.overview) : undefined,
        communityQueryKey: request.queryKey,
        refreshCommunityAdvice: async () => {
          await read.refetch();
        },
      })}
    </BookReviewsContext>
  );
}

/** Keep the book identity and personal controls mounted while the selected panel owns its read. */
export function BookOverviewTabs({
  navigation,
  selection,
  select,
  bar,
  children,
  ...panel
}: Omit<PanelProps, 'navigation'> & {
  navigation: ViewNavigation | undefined;
  selection: BookSelection;
  select(value: BookSelection): void;
  bar: ReactNode;
  children: ReactNode;
}) {
  if (!navigation) return <>{children}</>;
  const active = selection === 'chapters' ? 'contents' : selection;
  return (
    <Tabs
      className="min-w-0 gap-8"
      value={active}
      onValueChange={(value) => {
        if (value === 'overview' || value === 'contents' || value === 'reviews') select(value);
      }}
    >
      {bar}
      <TabsContent className="min-w-0 text-base" value="overview">
        <div className="flex min-w-0 flex-col gap-8">{children}</div>
      </TabsContent>
      {(['contents', 'reviews'] as const).map(
        (view) =>
          navigation.tabs.some((tab) => tab.view === view) && (
            <TabsContent key={view} className="min-w-0 text-base" value={view}>
              {active === view && (
                <BookPanel {...panel} navigation={navigation} view={view} chapters={selection === 'chapters'} />
              )}
            </TabsContent>
          ),
      )}
    </Tabs>
  );
}
