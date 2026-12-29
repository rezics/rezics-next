import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { isPublicationScopeId } from '../../threads/publication-scope';
import type { CommunityRegion, CommunityRequest } from './subject-community';
import { GLOBAL } from './subject-ratings';
import { subjectCommunityVisitReturn, subjectVisitReturn } from './subject-visit-navigation';
import { subjectDiscussionReturn } from './subject-visit-return';

export const ADVANCED_RATINGS = 'advanced-ratings';

const communityNode = /^[A-Za-z0-9_-]{1,64}$/u;

/** A new place starts a fresh window for this same work. */
export function placedReviewsHref(href: string, place: string, ratingQuestionId?: string) {
  const { pathname } = new URL(href, 'https://rezics.invalid');
  const search = new URLSearchParams();
  if (place !== GLOBAL) search.set('reviewPlace', place);
  if (ratingQuestionId) search.set('ratingQuestionId', ratingQuestionId);
  return search.size ? pathname + '?' + search : pathname;
}

function setReviewQuery(search: URLSearchParams, request: CommunityRequest) {
  for (const key of ['q', 'reviewTagId', 'ratingQuestionId', 'stars'] as const) {
    const value = request.reviewQuery?.[key];
    if (value === undefined) search.delete(key);
    else search.set(key, String(value));
  }
}

export function communityRegionAnchor(id: string): string | undefined {
  return communityNode.test(id) ? `subject-community-${id}` : undefined;
}

/** Build the return from this mounted region, never from its separate full-list destination. */
export function communityRegionReturnTo(input: {
  currentHref: string;
  locale: string;
  id: string;
  subjectId: string;
  kind: 'review' | 'discussion';
  paged: boolean;
  node?: string;
  region: CommunityRegion;
}): string | undefined {
  const request = input.region.request;
  const anchor = communityRegionAnchor(input.id);
  if (!request || request.id !== input.subjectId || request.threadKind !== input.kind || !anchor) return;
  const current = subjectVisitReturn(input.currentHref.split('#', 1)[0]!, input.locale);
  if (!current) return;

  const url = new URL(current, 'https://rezics.invalid');
  const parts = url.pathname.split('/');
  const subjectIndex = parts.indexOf('subjects');
  if (subjectIndex < 0) return;
  let routeSubject: string;
  try {
    routeSubject = decodeURIComponent(parts[subjectIndex + 1] ?? '');
  } catch {
    return;
  }
  if (routeSubject !== input.subjectId) return;

  url.searchParams.delete('cursor');
  if (request.cursor !== undefined) url.searchParams.set('cursor', request.cursor);
  url.searchParams.delete('node');
  if (input.paged) {
    const node = input.node ?? input.id;
    if (!communityNode.test(node)) return;
    url.searchParams.set('node', node);
  }
  if (url.searchParams.has('reviewPlace')) {
    if (request.threadKind !== 'review' || url.searchParams.get('reviewPlace') !== request.place) return;
  } else if (request.place === GLOBAL) url.searchParams.delete('realm');
  else {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(request.place)) return;
    url.searchParams.set('realm', request.place);
  }
  if (input.paged && request.sort) url.searchParams.set('sort', request.sort);
  else url.searchParams.delete('sort');
  if (input.paged && request.threadKind === 'review') setReviewQuery(url.searchParams, request);
  url.hash = anchor;
  return subjectCommunityVisitReturn(`${url.pathname}${url.search}${url.hash}`, input.locale);
}

export function subjectPublicationHref(input: {
  locale: string;
  placeId: string;
  subjectId: string;
  kind: 'discussion' | 'review' | 'question';
  returnTo?: string;
}): string {
  const { locale, subjectId, placeId, kind, returnTo } = input;
  const href = `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(subjectId)}/publish/${encodeURIComponent(placeId)}/${kind}`;
  const query = new URLSearchParams();
  if (returnTo) query.set('returnTo', returnTo);
  return query.size > 0 ? `${href}?${query}` : href;
}

export type CommunityPublicationWindow = Pick<
  Extract<CommunityRegion, { state: 'ready' }>,
  'state' | 'context' | 'request' | 'entry'
>;

/** A protected discussion can remain current even when its visitor cannot start a thread. */
export function protectedRealmDiscussion(
  region: CommunityPublicationWindow,
  { subjectId, realmId, locale }: { subjectId: string; realmId: string; locale: string },
) {
  const { context, request, entry } = region;
  if (
    region.state !== 'ready' ||
    context.subjectId !== subjectId ||
    context.place.kind !== 'realm' ||
    context.place.id !== realmId ||
    context.place.visibility !== 'protected' ||
    request?.id !== subjectId ||
    request.place !== realmId ||
    request.threadKind !== 'discussion' ||
    entry?.state !== 'current'
  )
    return;
  return {
    composerHref:
      entry.action === 'allowed'
        ? subjectPublicationHref({ locale, placeId: realmId, subjectId, kind: 'discussion' })
        : undefined,
  };
}

export function subjectQuestionAnchor(threadId: string) {
  return `subject-question-${threadId}`;
}

export function subjectOpeningAnchor(threadId: string) {
  return `subject-opening-${threadId}`;
}

export function subjectRepliesAnchor(threadId: string) {
  return `subject-replies-${threadId}`;
}

/** Realm-wide selection applies only to the mixed list, never to a question or another Subject region. */
export function mixedFeedSubjectId(value: unknown, locale: string, threadId: string) {
  const accepted = subjectDiscussionReturn(value, locale);
  if (!accepted) return;
  const { pathname, hash } = new URL(accepted, 'https://rezics.invalid');
  if (
    pathname.endsWith('/discussion') &&
    (hash === '#subject-community-feed' ||
      hash === `#${subjectOpeningAnchor(threadId)}` ||
      hash === `#${subjectRepliesAnchor(threadId)}`)
  ) {
    const subjectId = pathname.split('/')[3];
    if (isPublicationScopeId(subjectId)) return subjectId;
  }
}

/** Only a return to the current Thread can name an exact row in the admitted Subject window. */
export function subjectPublicationReturn(
  value: unknown,
  subjectIds: readonly string[],
  locale?: string,
  threadId?: string,
) {
  const accepted = subjectCommunityVisitReturn(value, locale);
  if (!accepted) return;
  const url = new URL(accepted, 'https://rezics.invalid');
  if (url.hash.startsWith('#subject-question-') && (!threadId || url.hash !== `#${subjectQuestionAnchor(threadId)}`))
    return;
  if (url.hash.startsWith('#subject-opening-') && (!threadId || url.hash !== `#${subjectOpeningAnchor(threadId)}`))
    return;
  if (url.hash.startsWith('#subject-replies-') && (!threadId || url.hash !== `#${subjectRepliesAnchor(threadId)}`))
    return;
  const [, , area, subjectId] = url.pathname.split('/');
  if (area === 'subjects' && subjectId && subjectIds.includes(subjectId)) return accepted;
}

/** Every link preserves the regional request's original opaque frontier and surrounding route context. */
export function communityRegionLinks(input: { href: string; paged: boolean; node?: string; region: CommunityRegion }) {
  const [address, hash] = input.href.split('#');
  const [path, search = ''] = address!.split('?');
  const query = new URLSearchParams(search);
  const request = input.region.request;
  if (input.paged && request) {
    if (request.sort) query.set('sort', request.sort);
    else query.delete('sort');
    if (request.threadKind === 'review') setReviewQuery(query, request);
    query.delete('cursor');
    query.delete('node');
    if (request.cursor !== undefined) {
      query.set('cursor', request.cursor);
      if (input.node) query.set('node', input.node);
    }
  }
  const destination = (values: URLSearchParams, fragment?: string) =>
    `${path}${values.size ? `?${values}` : ''}${fragment ? `#${fragment}` : ''}`;
  const retry = input.paged ? destination(query, hash) : `?${query}`;
  const next = new URLSearchParams(query);
  if (input.region.state === 'ready' && input.region.next) {
    next.set('cursor', input.region.next);
    if (input.node) next.set('node', input.node);
  }
  const restart = new URLSearchParams(query);
  restart.delete('cursor');
  restart.delete('node');
  return {
    ordered(sort: 'active' | 'newest' | 'oldest') {
      const params = new URLSearchParams(restart);
      if (sort === 'active') params.delete('sort');
      else params.set('sort', sort);
      return destination(params);
    },
    retry,
    next: input.paged ? destination(next, hash) : input.href,
    restart: destination(restart, input.node ? encodeURIComponent(input.node) : hash),
  };
}

export function followReviewLink(
  router: AnyRouter | undefined,
  resetScroll: boolean,
  event: MouseEvent<HTMLAnchorElement>,
  navigation?: ReturnType<typeof import('./followed-reviews').reviewFilterNavigation>,
) {
  if (
    !router ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return;
  const href = event.currentTarget.getAttribute('href');
  if (!href) return;
  event.preventDefault();
  return router.navigate({ href, resetScroll, ...navigation });
}
