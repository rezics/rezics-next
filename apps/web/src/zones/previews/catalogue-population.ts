import { m } from '../../paraglide/messages.js';
import { isLocale } from '../../paraglide/runtime.js';
import type { ZoneStatisticData } from '../zone-statistic';
import type { SampleVisit, SampleWork, SampleZone } from './sample-page';

/** A second route to the same book counts once. Two works with the same title remain separate. */
export function distinctWorks<T extends Pick<SampleWork, 'id' | 'subjectId'>>(works: readonly T[]) {
  const seen = new Set<string>();
  return works.filter(({ subjectId, id }) => {
    const key = subjectId ?? id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const labels = {
  books: m.rw_home_books,
  software: m.zone_statistic_applications,
  games: m.discover_games,
  zones: m.following_kind_zone,
  realms: m.following_kind_realm,
};

export function catalogueScopeLabel(slug: SampleZone['slug'], language: string) {
  const locale = isLocale(language) ? language : 'en';
  if (slug === 'software' && locale === 'en') return 'Apps';
  return labels[slug]({}, { locale });
}

type CatalogueZone = Pick<SampleZone, 'slug' | 'pages'> & { home: { catalogue: string } };

export function previewStatistic(zone: CatalogueZone, visit: SampleVisit): ZoneStatisticData | undefined {
  const path = zone.home.catalogue;
  const catalogue = zone.pages.get(path)?.catalogue;
  if (
    !catalogue ||
    catalogue.path !== path ||
    catalogue.fixedFilters ||
    !path.split('/').every((part) => /^[a-z][a-z0-9-]*$/.test(part))
  )
    return;
  const locale = isLocale(visit.locale) ? visit.locale : 'en';
  return {
    count: catalogue.works.length,
    label: labels[zone.slug]({}, { locale }),
    href: visit.href(path),
    locale,
    lang: locale,
  };
}
