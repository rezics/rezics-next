import * as t from 'typebox/type';
import { retryAfterSeconds } from '../problem.ts';
import type { BookIdentity, BookSource } from '../reading-book-identity.ts';
import type { BookCandidate } from '../reading-shelf.ts';

export const id = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
export const closed = { additionalProperties: false };
export const limit = 5;
export type ChoiceWindow = BookSource & { cursor?: string };
export type References = {
  rows: ({ subjectId: string; type?: string } | null)[];
  installment?: { seriesId: string; position: number };
  next: string | null;
  retryAfterSeconds?: number;
};

export class ChoiceSourceError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfterSeconds?: number,
  ) {
    super('Reading source unavailable');
  }
}

export function request({ signal }: ChoiceWindow) {
  signal?.throwIfAborted();
  return { cache: 'no-store', redirect: 'manual', ...(signal && { signal }) } as const;
}

export function retrySeconds(headers: ResponseInit['headers']) {
  return retryAfterSeconds(new Headers(headers).get('retry-after'));
}

export function unavailable(result: { status: number; headers: ResponseInit['headers'] }) {
  return new ChoiceSourceError(result.status === 200 ? 502 : result.status, retrySeconds(result.headers));
}

export function checkWindow(size: number, next: string | null, cursor?: string, maximum = limit, maxCursor = 32768) {
  if (
    size > maximum ||
    (next !== null && (typeof next !== 'string' || !next || next.length > maxCursor || next === cursor))
  )
    throw new ChoiceSourceError(502);
}

// Never hand back a continuation that cannot fit into the next bounded request.
export function encodeChoiceCursor(position: object, maximum = 32768) {
  const cursor = JSON.stringify(position);
  if (cursor.length > maximum) throw new ChoiceSourceError(502);
  return cursor;
}

export type ChoiceBook = BookIdentity & {
  planned: boolean | null;
  owned: boolean | null;
  purchased: boolean | null;
  read: boolean | null;
  started: boolean | null;
  reference?: { subjectId: string; title: string | null; installment?: { seriesId: string; position: number } };
};
export type ChoiceSourcePage = {
  books: ChoiceBook[];
  /** Exact, currently readable IDs before source eligibility filters, when different from books. */
  examinedSubjects?: string[];
  next: string | null;
  unavailable: number;
  retryAfterSeconds?: number;
};

/** Explicitly omit the shelf's session details, private notes and copy identifiers. */
export function projectChoiceBook(book: BookCandidate): ChoiceBook {
  const {
    subjectId,
    type,
    title,
    cover,
    workId,
    workTitle,
    languages,
    characterCount,
    planned,
    entryKnown,
    owned,
    started,
    read,
  } = book;
  return {
    subjectId,
    type,
    title,
    cover,
    workId,
    workTitle,
    languages,
    characterCount,
    planned: entryKnown ? planned : null,
    owned,
    purchased: book.purchased ?? null,
    started,
    read,
  };
}
