import { KnowledgeInvalidInputError } from '../knowledge-model.ts';

export const MEMO_TAG_LIMIT = 12;
export const MEMO_TAG_PAGE = 8;
export const MEMO_TAG_LENGTH = 48;
export const MEMO_QUERY_LENGTH = 128;
export const MEMO_TEXT_BYTES = 4 * 1024 * 1024;
export const MEMO_SEARCH_WINDOW = 128;

export type MemoOrganization = { pinned?: boolean; tags?: string[] };

export function memoInstant(value: string) {
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) ||
    value.startsWith('0000') ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  )
    throw new KnowledgeInvalidInputError();
  return value;
}

function label(value: string) {
  const normalized = value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!normalized || /[\p{Cc}\p{Cs}]/u.test(normalized) || Array.from(normalized).length > MEMO_TAG_LENGTH)
    throw new KnowledgeInvalidInputError();
  return normalized;
}

export function memoTagKey(value: string) {
  return label(value).toLowerCase();
}

export function memoTags(input: string[]) {
  if (input.length > MEMO_TAG_LIMIT) throw new KnowledgeInvalidInputError();
  const tags = input.map(label);
  if (new Set(tags.map(memoTagKey)).size !== tags.length) throw new KnowledgeInvalidInputError();
  return tags;
}

/** The stored projection and query share a literal comparison independent of database locale. */
export function foldMemoText(value: string) {
  return value.trim().replace(/\s+/gu, ' ').toLowerCase();
}
