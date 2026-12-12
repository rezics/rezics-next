import type { ProfileContributionSearchHit } from '@rezics/client';
import { keepSearch } from '../../../subject/subject-href';
import { threadLocation } from '../../../threads/thread-href';

export const profileActivityTextLimit = 256;
export const profileActivityPageSize = 10;

export type ProfileActivityView = 'posts' | 'comments' | 'discussion';
export type ProfileActivitySelection = { view: ProfileActivityView; text: string; cursor?: string };
export type ProfileActivitySearchResult =
  | { state: 'ready'; hits: ProfileContributionSearchHit[]; next: string | null }
  | { state: 'closed' | 'denied' | 'invalid' | 'restart' | 'unavailable' };

const fields = ['q', 'activity', 'searchCursor'] as const;

export function profileActivityText(input: string): string | undefined {
  const text = input.trim();
  return !/[\u0000-\u001f\u007f]/u.test(text) && [...text].length <= profileActivityTextLimit ? text : undefined;
}

export function profileActivityAddress(view: 'posts' | 'discussion', search: string) {
  const params = new URLSearchParams(search);
  const requested = params.get('activity');
  const selected = view === 'posts' && requested === 'comments' ? 'comments' : view;
  const text = profileActivityText(params.get('q') ?? '');
  const cursor = params.get('searchCursor');
  const active = fields.some((name) => params.has(name));
  const valid =
    fields.every((name) => params.getAll(name).length <= 1) &&
    (requested === null || selected === 'comments') &&
    text !== undefined &&
    (!active || Boolean(text) || selected === 'comments') &&
    (cursor === null || (Boolean(cursor) && cursor.length <= 4096));
  const selection: ProfileActivitySelection = {
    view: selected,
    text: text ?? '',
    ...(valid && cursor ? { cursor } : {}),
  };
  return { active, valid, selection };
}

export function profileActivityHref(
  pathname: string,
  search: string,
  hash: string,
  selection?: ProfileActivitySelection,
) {
  // Replace only this search and the ordinary window cursor. Other query bytes belong to the caller.
  const raw = search.replace(/^\?/, '');
  const retained = raw
    ? raw.split('&').filter((part) => {
        const entry = new URLSearchParams(part);
        return !entry.has('cursor') && !fields.some((field) => entry.has(field));
      })
    : [];
  const params = new URLSearchParams();
  if (selection?.text) params.set('q', selection.text);
  if (selection?.view === 'comments') params.set('activity', 'comments');
  if (selection?.cursor) params.set('searchCursor', selection.cursor);
  if (params.size) retained.push(params.toString());
  return keepSearch(pathname, retained.join('&'), hash);
}

export function profileActivityDestination(hit: ProfileContributionSearchHit, locale: string): string {
  return threadLocation(
    locale,
    { id: hit.threadId, title: hit.title },
    undefined,
    hit.kind === 'discussion' ? undefined : hit.postId,
  );
}
