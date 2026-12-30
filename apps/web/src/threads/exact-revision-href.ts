import { locales } from '../paraglide/runtime.js';
import type { ExactRevisionIdentity } from './exact-revision';
import { isPublicationScopeId } from './publication-scope';

export type ExactRevisionRoute = {
  to: '/posts/$id/revisions/$revisionId';
  params: { id: string; revisionId: string };
  search: { historyReturn?: string };
};

/** The selected native revision identity is the address; there is no head or ordinal fallback. */
export function exactRevisionHref({ postId, revisionId }: ExactRevisionIdentity, locale: string): string {
  return `/${encodeURIComponent(locale)}/posts/${encodeURIComponent(postId)}/revisions/${encodeURIComponent(revisionId)}`;
}

/** Only the reply and its revision travel to the chosen Subject. The editor rechecks public disclosure. */
export function replySelector({ postId, revisionId }: ExactRevisionIdentity) {
  return postId + '.' + revisionId;
}

export function replyReference(value: unknown): ExactRevisionIdentity | undefined {
  if (typeof value !== 'string' || value.length !== 73) return;
  const [postId, revisionId] = value.split('.');
  if (isPublicationScopeId(postId) && isPublicationScopeId(revisionId)) return { postId, revisionId };
}

const nativeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Recognize only the canonical shared address. The exact reader still decides availability. */
export function isExactRevisionCitation(href: string, origin: string): boolean {
  if (!href.startsWith(origin + '/')) return false;
  const base = href.endsWith('#translation') ? href.slice(0, -'#translation'.length) : href;
  const [, locale, , postId, , revisionId] = base.slice(origin.length).split('/', 6);
  if (!locale || !locales.some((value) => value === locale)) return false;
  if (!postId || !revisionId || !nativeId.test(postId) || !nativeId.test(revisionId)) return false;
  return base === origin + exactRevisionHref({ postId, revisionId }, locale);
}

/** Only a shared link from this site or the stored path can identify a revision. */
export function revisionPath(input: string, origin: string) {
  const href = input.startsWith('/') ? origin + input : input;
  return isExactRevisionCitation(href, origin)
    ? href.slice(href.indexOf('/posts/', origin.length)).replace(/#translation$/, '')
    : input;
}

/** Same-tab route intent. Immutable copy and new-tab links continue to use exactRevisionHref without a receipt. */
export function exactRevisionRoute(
  { postId, revisionId }: ExactRevisionIdentity,
  historyReturn?: string,
): ExactRevisionRoute {
  return {
    to: '/posts/$id/revisions/$revisionId',
    params: { id: postId, revisionId },
    search: historyReturn ? { historyReturn } : {},
  };
}
