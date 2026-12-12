import type { RealmThreadTagPage, RealmThreadTagQuery } from '@rezics/client';

const tagId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const tagPosition = /^[a-zA-Z0-9_-]{1,4096}$/;
export type RealmTagAddress = RealmThreadTagQuery & { expired?: true };

export function isTagId(value: unknown): value is string {
  return typeof value === 'string' && tagId.test(value);
}

export function realmTagAddress(params: URLSearchParams): RealmTagAddress {
  const tag = params.get('tag');
  const tagCursor = params.get('tagCursor');
  const threadCursor = params.get('threadCursor');
  if (tag !== null && (!isTagId(tag) || params.getAll('tag').length !== 1)) return { expired: true };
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

function validWindow(rows: readonly unknown[], limit: number, next: string | null, previous?: string) {
  return (
    Array.isArray(rows) &&
    rows.length <= limit &&
    (next === null || (rows.length > 0 && typeof next === 'string' && tagPosition.test(next) && next !== previous))
  );
}

function validTag(tag: { id: string; name: string }) {
  return isTagId(tag?.id) && typeof tag.name === 'string' && tag.name.length <= 512 && tag.name.trim().length > 0;
}

export function matchesTagSelection(page: RealmThreadTagPage, realmId: string, address: RealmThreadTagQuery) {
  if (!isTagId(page?.realmId) || page.realmId !== realmId) return false;
  if (!validWindow(page.tags, 6, page.nextTagCursor, address.tagCursor)) return false;

  const names = new Map<string, string>();
  for (const tag of page.tags) {
    if (!validTag(tag) || names.has(tag.id)) return false;
    const count = tag.minimumTopicCount;
    if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > 7)) return false;
    names.set(tag.id, tag.name);
  }

  const selected = page.selection;
  if (selected === null) return true;
  if (!validTag(selected) || selected.id !== address.tag) return false;
  const directoryName = names.get(selected.id);
  if (directoryName !== undefined && directoryName !== selected.name) return false;
  if (!validWindow(selected.discussions, 12, selected.nextThreadCursor, address.threadCursor)) return false;
  // Only a resumed selection can retain its label from an earlier visible opening.
  if (!address.threadCursor && selected.discussions.length === 0) return false;

  const threads = new Set<string>();
  for (const discussion of selected.discussions) {
    if (!isTagId(discussion?.id) || !isTagId(discussion.boardId) || threads.has(discussion.id)) return false;
    const title = discussion.title;
    if (title !== null && (typeof title !== 'string' || title.length > 512)) return false;
    threads.add(discussion.id);
  }
  return true;
}
