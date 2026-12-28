import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import type { ResourceSummary } from '@rezics/operations/resource';
import { discoveryCollectionHref, discoveryRealmHref } from '../search/discovery-public-links';
import { subjectHref } from '../subject/subject-href';
import { threadLocation } from '../threads/thread-href';
import { zoneRouteHref } from '../zones/visit';

/** Only the source's current disclosure supplies the parent for an exact Post. */
export function resourceHref(locale: string, resource: ResourceSummary, copy = false): string | null {
  const { family, id, title, threadId } = resource;
  switch (family) {
    case 'post':
      return threadId ? threadLocation(locale, { id: threadId, ...(copy ? {} : { title }) }, undefined, id) : null;
    case 'thread':
      return threadLocation(locale, { id, ...(copy ? {} : { title }) });
    case 'conversation':
      return '/' + encodeURIComponent(locale) + '/conversations/' + encodeURIComponent(id);
    case 'realm':
      return discoveryRealmHref(id, null, locale);
    case 'zone':
      return zoneRouteHref(locale, id);
    case 'subject':
      if (resource.subjectOwner === 'library') return discoveryCollectionHref(id, locale);
      return subjectHref({ id, label: title ?? '' }, locale).href;
  }
}

export function resourceKindLabel(
  resource: Pick<ResourceSummary, 'family' | 'post' | 'subjectOwner'>,
  locale: Locale = getLocale(),
) {
  const options = { locale };
  switch (resource.family) {
    case 'post':
      return resource.post?.isReply ? m.own_drafts_reply({}, options) : m.own_drafts_post({}, options);
    case 'thread':
      return m.own_drafts_thread({}, options);
    case 'realm':
      return m.library_following_kind_realm({}, options);
    case 'zone':
      return m.library_following_kind_zone({}, options);
    case 'conversation':
      return m.conversation_title({}, options);
    case 'subject':
      if (resource.subjectOwner === 'library') return m.library_following_kind_collection({}, options);
      return m.library_entry_review_subject({}, options);
  }
}

export function resourceTitle(resource: ResourceSummary, locale: Locale = getLocale()) {
  return resource.title?.trim() || m.threads_untitled({}, { locale });
}
