import { CatalogueCreatePage } from '../../features/catalogue/create-subject-layout';
import { createFileRoute } from '@tanstack/react-router';
import { ScreenProfileSession } from '../../features/catalogue/screen-profile-session';
import { ScreenReadingBoundary } from '../../features/pages/screen-reading-boundary';
import { screenCreateSearch, screenCreateTarget } from '../../features/catalogue/screen-create-location';
import { getLocale } from '../../paraglide/runtime';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/catalogue/screen')({
  staticData: { publicCache: false },
  validateSearch: screenCreateSearch,
  head: () => ({ meta: [{ title: m.screen_title() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: ScreenRoute,
});
function ScreenRoute() {
  const search = Route.useSearch();
  const { series, part, type, classificationHandoff } = search;
  return (
    <CatalogueCreatePage locale={getLocale()} contextual={series !== undefined || !!classificationHandoff}>
      <ScreenReadingBoundary>
        <ScreenProfileSession
          key={`${series ?? ''}:${part ?? ''}:${type ?? ''}:${classificationHandoff ?? ''}`}
          locale={getLocale()}
          {...screenCreateTarget(search)}
        />
      </ScreenReadingBoundary>
    </CatalogueCreatePage>
  );
}
