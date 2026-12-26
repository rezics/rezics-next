import { CatalogueCreatePage } from '../../features/catalogue/create-subject-layout';
import { createFileRoute } from '@tanstack/react-router';
import { ScreenProfileSession } from '../../features/catalogue/screen-profile-session';
import { ScreenReadingBoundary } from '../../features/pages/data';
import { classificationHandoffSearch } from '../../features/catalogue/classification-create-return';
import { screenSeriesId, seasonType } from '../../features/catalogue/screen-episode-membership.ts';
import { getLocale } from '../../paraglide/runtime';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/catalogue/screen')({
  staticData: { publicCache: false },
  validateSearch: (input: Record<string, unknown>) => ({
    series: screenSeriesId(input.series),
    part: screenSeriesId(input.series) && input.part === 'season' ? ('season' as const) : undefined,
    classificationHandoff: classificationHandoffSearch(input),
  }),
  head: () => ({ meta: [{ title: m.screen_title() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: ScreenRoute,
});
function ScreenRoute() {
  const { series, part, classificationHandoff } = Route.useSearch();
  return (
    <CatalogueCreatePage locale={getLocale()} contextual={series !== undefined || !!classificationHandoff}>
      <ScreenReadingBoundary>
        <ScreenProfileSession
          key={`${series ?? ''}:${part ?? ''}:${classificationHandoff ?? ''}`}
          locale={getLocale()}
          series={series}
          part={part === 'season' ? seasonType : undefined}
          {...(classificationHandoff ? { classificationHandoffToken: classificationHandoff } : {})}
        />
      </ScreenReadingBoundary>
    </CatalogueCreatePage>
  );
}
