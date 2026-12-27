import type {
  PublicDiscussionSubjectsPage,
  RealmDiscussionSubjectsPage,
  RealmDiscussionSubjectsQuery,
} from '@rezics/client';

export type LinkedDiscussionPage = RealmDiscussionSubjectsPage | PublicDiscussionSubjectsPage;

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const directoryPosition = /^[a-zA-Z0-9_-]{1,4096}$/;
export type LinkedSubjectAddress = RealmDiscussionSubjectsQuery & { expired?: true };

export function isSubjectId(value: unknown): value is string {
  return typeof value === 'string' && id.test(value);
}

export function isSubjectType(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 256 && /^[a-z][a-z0-9_]*:[A-Za-z][A-Za-z0-9_]*$/.test(value);
}

export function linkedSubjectAddress(params: URLSearchParams): LinkedSubjectAddress {
  const subjectType = params.get('type');
  const subjectId = params.get('subject');
  const directoryCursor = params.get('directoryCursor');
  const threadCursor = params.get('threadCursor');
  if (subjectType !== null && (!isSubjectType(subjectType) || params.getAll('type').length !== 1))
    return { expired: true };
  if (subjectId !== null && (!subjectType || !isSubjectId(subjectId) || params.getAll('subject').length !== 1))
    return { expired: true };
  const selection = { ...(subjectType ? { subjectType } : {}), ...(subjectId ? { subjectId } : {}) };
  if (
    (directoryCursor !== null &&
      (!directoryPosition.test(directoryCursor) || params.getAll('directoryCursor').length !== 1)) ||
    (threadCursor !== null &&
      (!subjectId || !directoryPosition.test(threadCursor) || params.getAll('threadCursor').length !== 1))
  )
    return { ...selection, expired: true };
  return {
    ...selection,
    ...(directoryCursor ? { directoryCursor } : {}),
    ...(threadCursor ? { threadCursor } : {}),
  };
}

export function classificationHref(path: string, address: RealmDiscussionSubjectsQuery = {}) {
  const params = new URLSearchParams({ view: 'classification' });
  if (address.subjectType) params.set('type', address.subjectType);
  if (address.subjectId) params.set('subject', address.subjectId);
  if (address.directoryCursor) params.set('directoryCursor', address.directoryCursor);
  if (address.subjectId && address.threadCursor) params.set('threadCursor', address.threadCursor);
  return `${path}?${params}`;
}

export function selectSubject(address: LinkedSubjectAddress, subjectId: string): RealmDiscussionSubjectsQuery {
  const { threadCursor, ...directory } = address;
  return { ...directory, subjectId };
}

function validWindow(rows: readonly unknown[], limit: number, next: string | null, previous?: string) {
  return (
    Array.isArray(rows) &&
    rows.length <= limit &&
    (next === null || (typeof next === 'string' && directoryPosition.test(next) && next !== previous))
  );
}

function validSubject(value: NonNullable<RealmDiscussionSubjectsPage['selection']>, type?: string) {
  return (
    isSubjectId(value?.id) &&
    isSubjectType(value.type) &&
    value.type === type &&
    typeof value.name === 'string' &&
    value.name.length <= 512 &&
    !!value.name.trim()
  );
}

export function matchesSubjectSelection(
  page: LinkedDiscussionPage,
  realmId: string,
  address: RealmDiscussionSubjectsQuery,
  audience: 'private' | 'public' = 'private',
) {
  if (
    !isSubjectId(page?.realmId) ||
    page.realmId !== realmId ||
    (page.coverage !== 'current' && page.coverage !== 'incomplete')
  )
    return false;
  if (!Array.isArray(page.types) || !Array.isArray(page.subjects)) return false;
  if (address.subjectType ? page.types.length : page.subjects.length) return false;
  if (
    !validWindow(address.subjectType ? page.subjects : page.types, 6, page.nextDirectoryCursor, address.directoryCursor)
  )
    return false;
  if (new Set(page.types).size !== page.types.length || !Array.from(page.types).every(isSubjectType)) return false;
  const names = new Map<string, string>();
  for (const item of page.subjects) {
    if (!validSubject(item, address.subjectType) || names.has(item.id)) return false;
    const count = item.minimumTopicCount;
    if (!Number.isInteger(count) || count < 1 || count > 7) return false;
    names.set(item.id, item.name);
  }

  if (!validWindow(page.discussions, 12, page.nextThreadCursor, address.threadCursor)) return false;
  if (!address.subjectId && page.nextThreadCursor) return false;
  const selected = page.selection;
  // Before the first visible witness the caller can continue, but cannot learn a label or open a row.
  if (selected === null) return page.discussions.length === 0;
  if (!validSubject(selected, address.subjectType) || selected.id !== address.subjectId) return false;
  if (names.has(selected.id) && names.get(selected.id) !== selected.name) return false;
  if (!address.threadCursor && !page.discussions.length) return false;
  const threads = new Set<string>();
  for (const discussion of page.discussions) {
    if (!isSubjectId(discussion?.id) || threads.has(discussion.id)) return false;
    if (
      audience === 'private' ? !('boardId' in discussion && isSubjectId(discussion.boardId)) : 'boardId' in discussion
    )
      return false;
    const title = discussion.title;
    if (title !== null && (typeof title !== 'string' || title.length > 512)) return false;
    threads.add(discussion.id);
  }
  return true;
}
