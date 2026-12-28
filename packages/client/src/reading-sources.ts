import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { parseFilter } from '@rezics/filter';
import { isCatalogueTarget } from '@rezics/operations/resource';
import { readingLanguageSchema } from '@rezics/operations/reading-choice';
import type { Static } from 'typebox';
import * as t from 'typebox/type';
import { Value } from 'typebox/value';
import type { KernelClient } from './index.ts';
import { bookReadOptions, readBookEditions, readBookIdentity, type BookIdentity } from './reading-book-identity.ts';
import { readSelectedBooks } from './reading-shelf.ts';
import {
  ChoiceSourceError,
  checkWindow,
  closed,
  id,
  limit,
  projectChoiceBook,
  request,
  retrySeconds,
  unavailable,
  type ChoiceBook,
  type ChoiceSourcePage,
  type ChoiceWindow,
  type References,
} from './reading-sources/page.ts';
import { seriesReferences, seriesSource } from './reading-sources/series.ts';
import { readContinuations } from './reading-sources/continuations.ts';

export { ChoiceSourceError, projectChoiceBook, type ChoiceBook, type ChoiceSourcePage };

export const ChoiceSourceSchema = t.Union([
  t.Object(
    {
      kind: t.Literal('catalogue'),
      query: t.Optional(t.String({ pattern: '\\S', maxLength: 512 })),
    },
    closed,
  ),
  t.Object({ kind: t.Literal('collection'), id }, closed),
  t.Object(
    { kind: t.Literal('stalled') },
    { ...closed, description: 'Private active reading sessions with no subject activity for at least 30 days.' },
  ),
  t.Object(
    { kind: t.Literal('continuations') },
    { ...closed, description: 'Private unstarted next volumes from completed entries and completed sessions.' },
  ),
  seriesSource,
  t.Object({ kind: t.Literal('editions'), id }, { ...closed, description: 'Editions of this exact book work ID.' }),
]);

export type ChoiceSource = Static<typeof ChoiceSourceSchema>;
const bookTypes = BOOK_CATALOGUE_TYPES.filter((type) => type === 'schema:Book' || type === 'bf:Instance');
const filter = parseFilter({ type: { in: bookTypes } });
const stalledAge = 30 * 24 * 60 * 60 * 1000;

function choice(book: BookIdentity, started: true | null): ChoiceBook {
  return { ...book, planned: null, owned: null, purchased: null, read: null, started };
}

async function references(
  client: KernelClient,
  source: Exclude<ChoiceSource, { kind: 'editions' | 'continuations' }>,
  input: ChoiceWindow,
): Promise<References> {
  const { language, cursor } = input;
  const fetch = request(input);
  const page = { limit, ...(cursor && { cursor }) };
  switch (source.kind) {
    case 'catalogue': {
      const result = await client.subjects.$search.post(
        {
          filter,
          languages: [language],
          emptyRecovery: false,
          ...(source.query && { text: source.query }),
          ...page,
        },
        { fetch },
      );
      const data = result.data;
      if (result.status !== 200 || !data || !('subjects' in data)) throw unavailable(result);
      checkWindow(data.subjects.length, data.next, cursor);
      return {
        rows: data.subjects.map(({ id: subjectId, type, summary }) =>
          summary && (summary.id !== subjectId || summary.type !== type) ? null : { subjectId, type },
        ),
        next: data.next,
      };
    }
    case 'collection': {
      // BASIC keeps a signed-in list visit independent of its optional personal facts.
      const result = await client.collections({ collectionId: source.id }).members.get({
        query: { ...page, view: 'BASIC' },
        fetch,
      });
      const data = result.data;
      if (result.status !== 200 || !data || !('members' in data)) throw unavailable(result);
      checkWindow(data.members.length, data.next, cursor);
      const rows: References['rows'] = [];
      for (const member of data.members) {
        if ('target' in member && member.target && !isCatalogueTarget(member.target)) continue;
        const { subjectId, subject } = member;
        if (
          !subjectId ||
          ('target' in member && member.target?.id !== subjectId) ||
          subject === null ||
          (subject && subject.id !== subjectId)
        )
          rows.push(null);
        else rows.push({ subjectId, ...(subject && { type: subject.type }) });
      }
      return { rows, next: data.next };
    }
    case 'stalled': {
      const result = await client.libraryContinue.get({ query: { ...page, view: 'FULL' }, fetch });
      const data = result.data;
      if (result.status === 202 && data && 'preparing' in data && data.preparing) {
        const next = new Headers(result.headers).get('x-rezics-continue-cursor');
        const retryAfterSeconds = retrySeconds(result.headers);
        if (!next || next.length > 4096 || !retryAfterSeconds) throw unavailable(result);
        return { rows: [], next, retryAfterSeconds };
      }
      if (result.status !== 200 || !data || !('subjects' in data)) throw unavailable(result);
      checkWindow(data.subjects.length, data.next, cursor);
      const cutoff = Date.now() - stalledAge;
      const rows: References['rows'] = [];
      for (const { subject, subjectId, lastActivityAt, activeProgressSession: session } of data.subjects) {
        if (!session) continue;
        const activity = Date.parse(lastActivityAt);
        if (!Number.isFinite(activity) || session.state !== 'active' || session.subjectId !== subjectId)
          rows.push(null);
        else if (activity <= cutoff) rows.push(subject?.id === subjectId ? { subjectId, type: subject.type } : null);
      }
      return { rows, next: data.next };
    }
    case 'series':
      return seriesReferences(client, source, input);
  }
}

async function selectedBooks(client: KernelClient, input: ChoiceWindow, subjectIds: string[]) {
  const result = await readSelectedBooks(client, { subjectIds, language: input.language, ...bookReadOptions(input) });
  input.signal?.throwIfAborted();
  return new Map(result.books.map((book) => [book.subjectId, projectChoiceBook(book)]));
}

/** One selected source page, even when every row is filtered. Preserve next until it is null.
 * The caller must explicitly enable personal facts for a catalogue, collection or reference. */
export async function readChoiceSource(
  client: KernelClient,
  input: ChoiceWindow & { source: ChoiceSource; includeLibrary?: boolean },
): Promise<ChoiceSourcePage> {
  const { source, cursor, signal, includeLibrary } = input;
  signal?.throwIfAborted();
  if (
    !Value.Check(ChoiceSourceSchema, source) ||
    !Value.Check(readingLanguageSchema, input.language) ||
    (includeLibrary !== undefined && typeof includeLibrary !== 'boolean') ||
    (cursor !== undefined && (typeof cursor !== 'string' || !cursor || cursor.length > 32768))
  )
    throw new ChoiceSourceError(400);

  if (source.kind === 'continuations') return readContinuations(client, input);
  if (source.kind === 'editions') {
    const work = await readBookIdentity(client, source.id, input);
    if (work?.type !== 'schema:Book') throw new ChoiceSourceError(422);
    const page = await readBookEditions(client, source.id, input);
    signal?.throwIfAborted();
    checkWindow(page.books.length, page.next, cursor);
    if (!includeLibrary) return { ...page, books: page.books.map((book) => choice(book, null)) };
    // This source needs the inverse statement and its matching forward statement.
    // A second read that loses the work link cannot release the old edition.
    const records = await selectedBooks(
      client,
      input,
      page.books.map((book) => book.subjectId),
    );
    const current = page.books.flatMap((book) => {
      const edition = records.get(book.subjectId);
      return edition?.type === 'bf:Instance' ? [edition] : [];
    });
    const books = current.filter((book) => book.workId === source.id);
    return {
      ...page,
      books,
      ...(current.length !== books.length && { examinedSubjects: current.map((book) => book.subjectId) }),
      unavailable: page.unavailable + page.books.length - books.length,
    };
  }

  const { rows, ...page } = await references(client, source, input);
  signal?.throwIfAborted();
  // An admitted private projection already reads the exact identity. Read it once,
  // then restore the source order and multiplicity without passing child cursors.
  const entries = rows.filter((row) => !row?.type || bookTypes.some((type) => type === row.type));
  const ids = [...new Set(entries.flatMap((row) => (row && Value.Check(id, row.subjectId) ? [row.subjectId] : [])))];
  const records = includeLibrary ? await selectedBooks(client, input, ids) : new Map<string, ChoiceBook>();
  if (!includeLibrary) {
    await Promise.all(
      ids.map(async (subjectId) => {
        const book = await readBookIdentity(client, subjectId, input);
        if (book?.subjectId === subjectId) records.set(subjectId, choice(book, null));
      }),
    );
  }
  signal?.throwIfAborted();
  const books: ChoiceBook[] = [];
  for (const row of entries) {
    if (!row) continue;
    const book = records.get(row.subjectId);
    if (!book || (row.type && book.type !== row.type)) continue;
    books.push(source.kind === 'stalled' ? { ...book, started: true } : book);
  }
  return { ...page, books, unavailable: entries.length - books.length };
}
