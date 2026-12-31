import type { Static } from 'typebox';
import * as t from 'typebox/type';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { bookReadOptions } from '../reading-book-identity.ts';
import { readBookIdentity, readSelectedBooks } from '../reading-shelf.ts';
import {
  ChoiceSourceError,
  checkWindow,
  closed,
  encodeChoiceCursor,
  id,
  projectChoiceBook,
  request,
  unavailable,
  type ChoiceSourcePage,
  type ChoiceWindow,
} from './page.ts';
import { seriesReferences, seriesCursorLimit } from './series.ts';

const recordCursorLimit = 4096;

const positionSchema = t.Object(
  {
    from: t.Union([t.Literal('entries'), t.Literal('sessions')]),
    cursor: t.Optional(t.String({ minLength: 1, maxLength: recordCursorLimit })),
    series: t.Optional(t.String({ minLength: 1, maxLength: seriesCursorLimit })),
  },
  closed,
);
type Position = Static<typeof positionSchema>;

function resume(cursor?: string): Position {
  if (!cursor) return { from: 'entries' };
  let value: unknown;
  try {
    value = JSON.parse(cursor);
  } catch {
    throw new ChoiceSourceError(400);
  }
  if (!Value.Check(positionSchema, value)) throw new ChoiceSourceError(400);
  return value;
}

// A completion can be recorded by a status alone or a session alone. Use the two
// state indexes directly, including finishes older than the shelf's history preview.
async function finished(client: KernelClient, input: ChoiceWindow, { from, cursor }: Position) {
  const query = { state: 'completed' as const, limit: 1, ...(cursor && { cursor }) };
  const fetch = request(input);
  if (from === 'entries') {
    const result = await client.libraryRecords.get({ query: { ...query, scope: 'tracked' }, fetch });
    const page = result.data;
    if (result.status !== 200 || !page) throw unavailable(result);
    checkWindow(page.records.length, page.next, cursor, 1, recordCursorLimit);
    return { row: page.records[0], next: page.next };
  }
  const result = await client.progressSessionDiscovery.get({ query, fetch });
  const page = result.data;
  if (result.status !== 200 || page?.viewerState !== 'signed_in') throw unavailable(result);
  checkWindow(page.progressSessions.length, page.next, cursor, 1, recordCursorLimit);
  return { row: page.progressSessions[0], next: page.next };
}

/** Never carry a completed title or an unread verdict across requests. Reopen
 * the same finished record while draining its memberships and exact ordinal. */
export async function readContinuations(client: KernelClient, input: ChoiceWindow): Promise<ChoiceSourcePage> {
  let position = resume(input.cursor);
  let window = await finished(client, input, position);
  if (!window.row && !window.next && !position.series && position.from === 'entries') {
    position = { from: 'sessions' };
    window = await finished(client, input, position);
  }
  input.signal?.throwIfAborted();
  const { row, next } = window;
  const completion =
    row?.state === 'completed' && Value.Check(id, row.subjectId) && row.subject?.id === row.subjectId
      ? { subjectId: row.subjectId, subjectType: row.subject.type }
      : null;
  const result = await readCompletionBooks(
    client,
    { language: input.language, ...bookReadOptions(input), ...(position.series && { cursor: position.series }) },
    completion,
  );
  if (row && !completion) result.unavailable++;
  if (result.next) result.next = encodeChoiceCursor({ ...position, series: result.next });
  else if (next) result.next = encodeChoiceCursor({ from: position.from, cursor: next });
  else if (position.from === 'entries') result.next = encodeChoiceCursor({ from: 'sessions' });
  return result;
}

export type CompletedSubject = { subjectId: string; subjectType: string };

/** The caller reopens the finished record. Only the inner series cursor belongs here. */
export async function readCompletionBooks(
  client: KernelClient,
  input: ChoiceWindow,
  completion: CompletedSubject | null,
): Promise<ChoiceSourcePage> {
  const { language, signal, cursor } = input;
  const result: ChoiceSourcePage = { books: [], unavailable: 0, next: null };
  if (completion?.subjectType !== 'schema:Book' && completion?.subjectType !== 'bf:Instance') {
    if (cursor) throw new ChoiceSourceError(409);
    return result;
  }
  if (!Value.Check(id, completion.subjectId)) throw new ChoiceSourceError(400);

  const source = { language, ...bookReadOptions(input) };
  const book = await readBookIdentity(client, completion.subjectId, source);
  signal?.throwIfAborted();
  if (!book?.workId || book.type !== completion.subjectType) {
    if (cursor) throw new ChoiceSourceError(409);
    result.unavailable++;
    return result;
  }

  const page = await seriesReferences(client, { kind: 'series', id: book.subjectId }, input, book);
  result.next = page.next;
  const subjectIds = page.rows.flatMap((item) => (item && Value.Check(id, item.subjectId) ? [item.subjectId] : []));
  result.unavailable += page.rows.length - subjectIds.length;
  if (!subjectIds.length) return result;

  const candidates = await readSelectedBooks(client, { ...source, subjectIds });
  signal?.throwIfAborted();
  result.unavailable += candidates.unavailable;
  for (const candidate of candidates.books) {
    if (candidate.started || candidate.read) continue;
    if (
      candidate.type !== 'schema:Book' ||
      !candidate.entryKnown ||
      candidate.read !== false ||
      candidate.started !== false
    ) {
      result.unavailable++;
      continue;
    }
    result.books.push({
      ...projectChoiceBook(candidate),
      reference: {
        subjectId: book.subjectId,
        title: book.title,
        ...(page.installment && { installment: page.installment }),
      },
    });
  }
  // A completion may recur through both a status and a session. Retire a previous
  // suggestion even when this check can no longer establish that it is unstarted.
  const current = candidates.books.filter((book) => book.type === 'schema:Book');
  if (current.length !== result.books.length) result.examinedSubjects = current.map((book) => book.subjectId);
  return result;
}
