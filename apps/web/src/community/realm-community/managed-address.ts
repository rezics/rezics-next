import type { DiscussionClassificationsQuery, RealmDiscussionSubjectsQuery } from '@rezics/client';
import { discussionQuery } from '../../threads/discussion-filter-values';
import { directoryPosition, isSubjectId, linkedSubjectAddress } from './linked-subject-address';

export type ManagedFilters = Omit<DiscussionClassificationsQuery, 'fieldsOnly' | 'threadId'>;

export function managedQuery(input: string) {
  const term = discussionQuery(input);
  if (!term || !term.isWellFormed() || /\p{Cc}/u.test(term)) return;
  return term.replace(/\s+/gu, ' ');
}

export function validManagedQuery(input: string) {
  return managedQuery(input) === input;
}

export function choiceIds(filters?: string): string[] {
  return filters?.split(',') ?? [];
}

export function validChoiceIds(filters: string) {
  const ids = choiceIds(filters);
  return ids.length > 0 && ids.length <= 32 && new Set(ids).size === ids.length && ids.every(isSubjectId);
}

const keys = new Set([
  'view',
  'source',
  'query',
  'filters',
  'match',
  'descendants',
  'emptyFieldId',
  'sort',
  'questionsOnly',
  'answerStatus',
  'replyStatus',
  'subject',
  'cursor',
]);

/** A filtered visit can be returned to privately. Only the stable selection belongs in a shared address. */
export function managedAddress(params: URLSearchParams): ManagedFilters | undefined {
  if (params.get('source') !== 'managed' || (params.has('view') && params.get('view') !== 'classification')) return;
  for (const key of params.keys()) if (!keys.has(key) || params.getAll(key).length !== 1) return;
  const filters = params.get('filters');
  const emptyFieldId = params.get('emptyFieldId');
  const subjectId = params.get('subject');
  const cursor = params.get('cursor');
  const sort = params.get('sort');
  const replyStatus = params.get('replyStatus');
  if (
    replyStatus !== null &&
    (params.has('answerStatus') ||
      (replyStatus !== 'answered' && replyStatus !== 'unaccepted' && replyStatus !== 'no-replies'))
  )
    return;
  const answerStatus = params.get('answerStatus');
  const query = managedQuery(params.get('query') ?? '');
  if (params.has('query') && !query) return;
  if (params.has('questionsOnly') && params.get('questionsOnly') !== 'yes') return;
  if (answerStatus !== null && answerStatus !== 'accepted' && answerStatus !== 'no-accepted-answer') return;
  if (filters !== null && !validChoiceIds(filters)) return;
  if (params.has('match') && params.get('match') !== 'any') return;
  if (sort !== null && sort !== 'oldest' && sort !== 'active') return;
  if (params.has('descendants') && params.get('descendants') !== 'yes') return;
  if (subjectId !== null && !isSubjectId(subjectId)) return;
  if (emptyFieldId !== null && !isSubjectId(emptyFieldId)) return;
  if (cursor !== null && !directoryPosition.test(cursor)) return;
  return {
    ...(query ? { query } : {}),
    ...(filters ? { filters } : {}),
    ...(params.has('match') ? { match: 'any' as const } : {}),
    ...(params.has('descendants') ? { descendants: 'yes' as const } : {}),
    ...(emptyFieldId ? { emptyFieldId } : {}),
    ...(subjectId ? { subjectId } : {}),
    ...(sort ? { sort } : {}),
    ...(replyStatus ? { replyStatus } : {}),
    ...(params.has('questionsOnly') ? { questionsOnly: 'yes' as const } : {}),
    ...(answerStatus ? { answerStatus } : {}),
    ...(cursor ? { cursor } : {}),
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

export function managedHref(path: string, query: ManagedFilters = {}) {
  const params = new URLSearchParams({ view: 'classification', source: 'managed' });
  if (query.query) params.set('query', query.query);
  if (query.filters) params.set('filters', query.filters);
  if (query.descendants) params.set('descendants', query.descendants);
  if (query.match) params.set('match', query.match);
  if (query.emptyFieldId) params.set('emptyFieldId', query.emptyFieldId);
  if (query.subjectId) params.set('subject', query.subjectId);
  if (query.sort && query.sort !== 'newest') params.set('sort', query.sort);
  if (query.replyStatus) params.set('replyStatus', query.replyStatus);
  if (query.questionsOnly) params.set('questionsOnly', query.questionsOnly);
  if (query.answerStatus) params.set('answerStatus', query.answerStatus);
  if (query.cursor) params.set('cursor', query.cursor);
  return `${path}?${params}`;
}

/** This lens names a field definition. It has no selection, position or result predicates. */
export function fieldsAddress(params: URLSearchParams): { fieldId?: string } | undefined {
  if (params.get('view') !== 'classification' || params.get('source') !== 'fields') return;
  for (const key of params.keys())
    if (!['view', 'source', 'field'].includes(key) || params.getAll(key).length !== 1) return;
  const fieldId = params.get('field');
  if (fieldId === null) return {};
  if (isSubjectId(fieldId)) return { fieldId };
}

export function fieldsHref(path: string, fieldId?: string) {
  const params = new URLSearchParams({ view: 'classification', source: 'fields' });
  if (fieldId) params.set('field', fieldId);
  return `${path}?${params}`;
}

/** No omitted or duplicated operand may turn one kind of return into another. */
export function classificationDestination(path: string, params: URLSearchParams, share = false): string | undefined {
  if (params.get('view') !== 'classification' || params.getAll('view').length !== 1) return;
  if (params.get('source') === 'fields') {
    const directory = fieldsAddress(params);
    return directory ? fieldsHref(path, directory.fieldId) : undefined;
  }
  if (params.has('source')) {
    const query = managedAddress(params);
    return query ? (share ? sharedManagedHref(path, query) : managedHref(path, query)) : undefined;
  }
  for (const key of params.keys())
    if (!['view', 'type', 'subject', 'directoryCursor', 'threadCursor'].includes(key)) return;
  const linked = linkedSubjectAddress(params);
  if (linked.expired) return;
  const { directoryCursor, threadCursor, ...selection } = linked;
  return classificationHref(path, share ? selection : linked);
}

export function sharedManagedHref(path: string, { cursor, ...filters }: ManagedFilters) {
  return managedHref(path, filters);
}
