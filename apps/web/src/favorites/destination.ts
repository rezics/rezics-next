import { discoveryCollectionHref, discoveryRealmHref } from '../search/discovery-public-links';
import { subjectHref } from '../subject/subject-href';
import { threadLocation } from '../threads/thread-href';
import { zoneRouteHref } from '../zones/visit';
import type { FavoriteEntry } from './contract';

export function favoriteHref(locale: string, target: NonNullable<FavoriteEntry['target']>, copy = false) {
  if ('threadId' in target)
    return threadLocation(
      locale,
      { id: target.threadId, ...(copy ? {} : { title: target.title }) },
      undefined,
      target.postId ?? undefined,
    );
  const id = target.resourceId;
  switch (target.resourceKind) {
    case 'conversation':
      return '/' + encodeURIComponent(locale) + '/conversations/' + encodeURIComponent(id);
    case 'collection':
      return discoveryCollectionHref(id, locale);
    case 'realm':
      return discoveryRealmHref(id, null, locale);
    case 'zone':
      return zoneRouteHref(locale, id);
    case 'subject':
      return subjectHref({ id, label: target.title ?? '' }, locale).href;
  }
}
