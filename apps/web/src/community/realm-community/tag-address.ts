import type { RealmThreadTagPage, RealmThreadTagQuery } from '@rezics/client';

export const tagId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const tagPosition = /^[a-zA-Z0-9_-]{1,4096}$/;
export type RealmTagAddress = RealmThreadTagQuery & { expired?: true };

export function realmTagAddress(params: URLSearchParams): RealmTagAddress {
  const tag = params.get('tag');
  const tagCursor = params.get('tagCursor');
  const threadCursor = params.get('threadCursor');
  if (tag !== null && (!tagId.test(tag) || params.getAll('tag').length !== 1)) return { expired: true };
  const selection = tag ? { tag } : {};
  if (
    (tagCursor !== null && (!tagPosition.test(tagCursor) || params.getAll('tagCursor').length !== 1)) ||
    (threadCursor !== null && (!tag || !tagPosition.test(threadCursor) || params.getAll('threadCursor').length !== 1))
  )
    return { ...selection, expired: true };
  return {
    ...selection,
    ...(tagCursor ? { tagCursor } : {}),
    ...(threadCursor ? { threadCursor } : {}),
  };
}

export function tagsHref(path: string, address: RealmThreadTagQuery = {}) {
  const params = new URLSearchParams({ view: 'tags' });
  if (address.tag) params.set('tag', address.tag);
  if (address.tagCursor) params.set('tagCursor', address.tagCursor);
  if (address.tag && address.threadCursor) params.set('threadCursor', address.threadCursor);
  return `${path}?${params}`;
}

export function selectTag(address: RealmTagAddress, tag: string): RealmThreadTagQuery {
  return { tag, ...(address.tagCursor ? { tagCursor: address.tagCursor } : {}) };
}

export function matchesTagSelection(page: RealmThreadTagPage, realmId: string, address: RealmThreadTagQuery) {
  const validNext = (next: string | null, previous?: string) =>
    next === null || (typeof next === 'string' && tagPosition.test(next) && previous !== next);
  return (
    page.realmId === realmId &&
    validNext(page.nextTagCursor, address.tagCursor) &&
    Array.isArray(page.tags) &&
    page.tags.length <= 6 &&
    page.tags.every(
      ({ id, name, minimumTopicCount }) =>
        tagId.test(id) &&
        typeof name === 'string' &&
        name.length > 0 &&
        (minimumTopicCount === undefined ||
          (Number.isInteger(minimumTopicCount) && minimumTopicCount >= 1 && minimumTopicCount <= 7)),
    ) &&
    (page.selection === null ||
      (!!address.tag &&
        page.selection.id === address.tag &&
        typeof page.selection.name === 'string' &&
        page.selection.name.length > 0 &&
        validNext(page.selection.nextThreadCursor, address.threadCursor) &&
        Array.isArray(page.selection.discussions) &&
        page.selection.discussions.length <= 12 &&
        page.selection.discussions.every(
          ({ id, boardId, title }) =>
            tagId.test(id) && tagId.test(boardId) && (typeof title === 'string' || title === null),
        )))
  );
}
