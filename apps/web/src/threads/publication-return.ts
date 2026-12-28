import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { classificationDestination } from '../community/realm-community/managed-address';
import { isRealmReadingScheduleHash, realmReadingReturn } from '../community/realm-reading-return';
import { boardReplyStatus } from './board-question-status';
import { discussionQuery, discussionSort } from './discussion-filter-values';
import { isPublicationScopeId } from './publication-scope';

const origin = 'https://rezics.invalid';
const supportedLocale = /^[a-z]{2}(?:-[A-Za-z]{4})?$/u;

export function admittedPublicationReturn(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 8192 || !value.startsWith('/') || value.startsWith('//'))
    return undefined;
  let url: URL;
  try {
    url = new URL(value, origin);
  } catch {
    return undefined;
  }
  if (url.origin !== origin) return undefined;
  const [, locale = '', section, id, child, extra] = url.pathname.split('/');
  if (!supportedLocale.test(locale) || extra !== undefined) return undefined;
  if (url.hash) {
    if (
      section === 'realms' &&
      child === undefined &&
      isPublicationScopeId(id) &&
      id !== PAGE_GLOBAL_CONTEXT &&
      isRealmReadingScheduleHash(url.hash)
    )
      return realmReadingReturn(value, locale);
    return undefined;
  }
  if (section === 'realms' && isPublicationScopeId(id) && id !== PAGE_GLOBAL_CONTEXT) {
    if (child === undefined)
      return url.search ? classificationDestination(url.pathname, url.searchParams) : url.pathname;
    if (child !== 'discussions') return undefined;
  } else if (section !== 'discussions' || id !== undefined) return undefined;

  for (const [key, item] of url.searchParams) {
    if (url.searchParams.getAll(key).length !== 1) return undefined;
    if (key === 'sort' && discussionSort(item) === item) continue;
    if (key === 'query' && discussionQuery(item) === item) continue;
    if (key === 'questionsOnly' && item === 'yes') continue;
    if (key === 'replyStatus' && boardReplyStatus(item)) continue;
    if (key === 'cursor' && item.length > 0 && item.length <= 4096 && !/[\u0000-\u001f\u007f]/u.test(item)) continue;
    return undefined;
  }
  return `${url.pathname}${url.search}`;
}

export function publicationReturnForPlace(value: unknown, placeId: string, locale: string): string | undefined {
  const href = admittedPublicationReturn(value);
  if (!href) return undefined;
  const pathname = new URL(href, origin).pathname;
  const expected = placeId === PAGE_GLOBAL_CONTEXT ? `/${locale}/discussions` : `/${locale}/realms/${placeId}`;
  if (placeId !== PAGE_GLOBAL_CONTEXT && pathname === `${expected}/discussions`) return href;
  return pathname === expected ? href : undefined;
}

/** Only the same listing can be carried through a Subject's Questions view. */
export function questionListReturn(value: unknown, realm: string | undefined, locale: string) {
  if (realm === PAGE_GLOBAL_CONTEXT) return;
  const href = publicationReturnForPlace(value, realm ?? PAGE_GLOBAL_CONTEXT, locale);
  if (!href) return;
  const { pathname, searchParams } = new URL(href, origin);
  if (pathname.endsWith('/discussions')) return href;
  // Only a managed results page or a selected linked Subject can have supplied the Thread.
  if (!realm || searchParams.get('view') !== 'classification') return;
  const source = searchParams.get('source');
  if (source === 'managed' || (source === null && searchParams.has('subject'))) return href;
}
