import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { finishReading } from '@rezics/client/reading-finish';
import {
  applyBookBatch,
  bookLookup,
  BookTransferError,
  parseBookTransfer,
  previewBookBatch,
  reliableBookChoices,
  selectBookFields,
} from '@rezics/client/book-transfer';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { accountToken } from '../support/admitted-access.ts';
import {
  compileLibraryOutcomeRelease,
  createProfileEntryFixture,
  type NativeProfileFixture,
} from './support/profile-entry-fixture.ts';

const base = '/v1/libraryImports/goodreads';
const title = 'A City of Paper';
const isbn = '9780306406157';
const csv = [
  'Title,Author,ISBN,ISBN13,Exclusive Shelf,My Rating,My Review,Private Notes',
  `${title},Avery Lake,"=""0306406152""",${isbn},read,5,REVIEW_SENTINEL,PRIVATE_NOTE_SENTINEL`,
  `${title},Avery Lake,"=""0306406152""",${isbn},to-read,0,,`,
  ...Array.from({ length: 21 }, (_, index) => `Unlisted title ${index},,,,to-read,0,,`),
  `Another title,Another author,,${isbn},currently-reading,0,,`,
].join('\r\n');

type Preview = {
  next: number | null;
  total: number;
  rows: {
    ordinal: number;
    match: string;
    candidates: { id: string; label: string; states: { id: string; label: string }[]; existingState: string | null }[];
    rowToken: string | null;
  }[];
};
type Review = { ordinal: number; targetId: string; state: string; reviewToken: string };
type Apply = { rows: { ordinal: number; targetId: string; state: string; outcome: 'applied' | 'stale' }[] };

let f: NativeProfileFixture;
let firstEdition: string;
let secondEdition: string;
let work: string;

function call(action: 'preview' | 'review' | 'apply', body: unknown, bearer: string | null = f.owner.bearer) {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (bearer) headers.set('authorization', `Bearer ${bearer}`);
  return f.handle(
    new Request(`http://kernel.test${base}:${action}`, { method: 'POST', headers, body: JSON.stringify(body) }),
  );
}

async function json<T>(response: Response, status = 200): Promise<T> {
  expect(response.status).toBe(status);
  return (await response.json()) as T;
}

async function createSubject(body: unknown) {
  const response = await f.send('owner', 'POST', '/v1/subjects', body, f.homeKey(f.owner.actor.accountId));
  const { subject } = await json<{ subject: { id: string } }>(response, 201);
  await f.awaitCurrentIdentity(subject.id);
  return subject.id;
}

function createEdition(label: string, identifier = isbn) {
  return createSubject({
    type: 'bf:Instance',
    labels: { en: label },
    statements: {
      'schema:isbn': [{ property: { id: 'schema:isbn' }, value: { type: 'value', content: identifier } }],
      'schema:exampleOfWork': [{ property: { id: 'schema:exampleOfWork' }, value: { type: 'value', content: work } }],
    },
  });
}

async function publicFacts() {
  const { rows } = await f.pool.query(
    `SELECT (SELECT count(*) FROM semantic.subject) AS catalogue,
      (SELECT count(*) FROM rating.vote WHERE voter_id=$1) AS votes,
      (SELECT count(*) FROM content.thread WHERE author_account_id=$1 AND kind='review') AS reviews`,
    [f.owner.actor.accountId],
  );
  return rows[0];
}

beforeAll(async () => {
  f = await createProfileEntryFixture({ openLibraryPortability: true, ownerScopes: ['statement:propose'] });
  await f.activate(await f.publish(await compileLibraryOutcomeRelease()));
  expect((await f.send('steward', 'POST', '/v1/platform/exposure/reading_progress:open')).status).toBe(200);
  work = await createSubject({ type: 'schema:Book', labels: { en: title } });
  firstEdition = await createEdition(`${title} (hardcover)`);
  secondEdition = await createEdition(`${title} (paperback)`);
  const publicLookup = await json<{ editions: { id: string }[] }>(
    await f.send('anonymous', 'GET', `/v1/subjects/isbn?isbn=${isbn}`),
  );
  expect(publicLookup.editions.map(({ id }) => id).sort()).toEqual([firstEdition, secondEdition].sort());
}, 120_000);

afterAll(() => f?.close());

test('previews and reviews a private source without writing, then applies only the selected Edition once', async () => {
  expect((await f.send('owner', 'PUT', `/v1/libraryEntries/${firstEdition}`, { state: 'planned' })).status).toBe(201);
  const existing = await f.commands.readEntry(f.owner.actor, firstEdition);
  const before = await f.inspect();
  const otherBefore = await f.inspect(f.other.actor.accountId);
  const publicBefore = await publicFacts();

  expect((await call('preview', { csv }, null)).status).toBe(401);
  const readOnlyBearer = await accountToken({ ...f.owner.actor, scopes: ['library_entry:read'] });
  expect((await call('preview', { csv }, readOnlyBearer)).status).toBe(403);
  const opened = await call('preview', { csv });
  expect(opened.headers.get('cache-control')).toBe('private, no-store');
  const page = await json<Preview>(opened);
  expect(page.total).toBe(24);
  expect(page.next).not.toBeNull();
  const nextPage = await json<Preview>(await call('preview', { csv, after: page.next }));
  expect(nextPage.rows[0]?.ordinal).toBe(page.rows.at(-1)!.ordinal + 1);
  const lastPage = await json<Preview>(await call('preview', { csv, after: 15 }));
  expect(lastPage.rows.at(-1)).toMatchObject({ ordinal: 23, duplicateOf: 0, basis: 'duplicate', rowToken: null });
  expect(page.rows[1]).toMatchObject({ ordinal: 1, match: 'duplicate', candidates: [], rowToken: null });
  expect(page.rows[2]?.candidates).toEqual([]);
  expect(JSON.stringify(page)).not.toMatch(/REVIEW_SENTINEL|PRIVATE_NOTE_SENTINEL/);
  const row = page.rows[0]!;
  expect(row).toMatchObject({
    ordinal: 0,
    title,
    author: 'Avery Lake',
    isbn: '0306406152',
    isbn13: isbn,
    exclusiveShelf: 'read',
    match: 'multiple',
    basis: 'isbn',
    duplicateOf: null,
  });
  expect(row.candidates.map(({ id }) => id).sort()).toEqual([firstEdition, secondEdition].sort());
  expect(row.candidates.find(({ id }) => id === firstEdition)?.existingState).toBe('planned');
  expect(row.candidates.find(({ id }) => id === secondEdition)?.states).toContainEqual(
    expect.objectContaining({ id: 'completed' }),
  );
  expect(await f.inspect()).toEqual(before);
  expect(await publicFacts()).toEqual(publicBefore);

  const chosen = { rowToken: row.rowToken, targetId: secondEdition, state: 'completed' };
  expect((await call('review', { ...chosen, targetId: work })).status).toBe(409);
  expect((await call('review', { ...chosen, targetId: firstEdition })).status).toBe(409);
  expect((await call('review', { ...chosen, state: 'unknown' })).status).toBe(409);
  expect((await call('review', chosen, f.other.bearer)).status).toBe(404);
  const reviewed = await json<Review>(await call('review', chosen));
  expect(reviewed).toMatchObject({ ordinal: 0, targetId: secondEdition, state: 'completed' });
  const earlierObservation = await json<Review>(await call('review', { ...chosen, state: 'in_progress' }));
  const request = { rows: [{ reviewToken: reviewed.reviewToken }] };
  expect((await call('apply', request, f.other.bearer)).status).toBe(404);
  expect(await f.inspect()).toEqual(before);
  expect(await f.inspect(f.other.actor.accountId)).toEqual(otherBefore);

  const applied = await json<Apply>(await call('apply', request));
  expect(applied.rows).toEqual([{ ordinal: 0, targetId: secondEdition, state: 'completed', outcome: 'applied' }]);
  const after = await f.inspect();
  expect(after.entries).toHaveLength(before.entries.length + 1);
  const entryReceipt = ({ row }: { row: { command_kind: string } }) => row.command_kind === 'library.entry.put';
  expect(after.receipts.filter(entryReceipt)).toHaveLength(before.receipts.filter(entryReceipt).length + 1);
  expect(await json<Apply>(await call('apply', request))).toEqual(applied);
  expect(await f.inspect()).toEqual(after);
  const stale = await json<Apply>(await call('apply', { rows: [{ reviewToken: earlierObservation.reviewToken }] }));
  expect(stale.rows).toEqual([{ ordinal: 0, targetId: secondEdition, state: 'in_progress', outcome: 'stale' }]);
  expect(await f.inspect()).toEqual(after);
  expect(await f.commands.readEntry(f.owner.actor, firstEdition)).toEqual(existing);
  expect(await f.commands.readEntry(f.owner.actor, secondEdition)).toMatchObject({
    subjectId: secondEdition,
    state: 'completed',
  });
  expect(await publicFacts()).toEqual(publicBefore);
}, 120_000);

test('a lost completion reply and a second provider produce one private reading in the reported year', async () => {
  const label = 'Paper shores';
  const identifier = '9780804429573';
  const targetId = await createEdition(label, identifier);
  const before = await publicFacts();
  let loseReply = true;
  const client = createKernelClient('http://kernel.test', {
    headers: { authorization: `Bearer ${f.owner.bearer}` },
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const response = await f.handle(request);
      if (loseReply && response.status === 200 && new URL(request.url).pathname.endsWith(':complete')) {
        loseReply = false;
        return new Response(null, { status: 503 });
      }
      return response;
    }) as typeof fetch,
  });
  async function confirm(csv: string) {
    const { rows } = parseBookTransfer(csv);
    const matches = await previewBookBatch(client, rows.map(bookLookup));
    const choice = reliableBookChoices(rows, matches).get(0)!;
    expect(choice.targetId).toBe(targetId);
    const selected = selectBookFields(rows[0]!, choice, {
      completions: true,
      ratings: true,
      reviews: true,
      labels: true,
    });
    return { confirmed: true as const, rows: [selected] };
  }
  const selected = await confirm(
    'Title,Authors,ISBN/UID,Read Status,Last Date Read,Dates Read,Read Count,Star Rating,Tags,Review\n' +
      `${label},Avery,${identifier},read,2024/02/29,2023/12/31-2024/02/29,1,4.25,coast,Private reflection`,
  );
  await expect(applyBookBatch(client, selected)).rejects.toBeInstanceOf(BookTransferError);
  expect(loseReply).toBe(false);
  const [recovered] = await applyBookBatch(client, selected);
  expect(recovered).toMatchObject({
    targetId,
    entry: 'kept',
    history: { outcome: 'verified' },
    labels: { assigned: ['coast'] },
  });
  const sessionId = recovered!.history!.sessionId!;
  const journal = await client.progressSessions({ sessionId }).journal.get();
  expect(journal.data?.journal).toMatchObject({
    startDate: { year: 2023, month: 12, day: 31 },
    finishDate: { year: 2024, month: 2, day: 29 },
    assessment: { units: 17 },
    reflection: 'Private reflection',
  });

  const again = await confirm(
    'Title,Author,ISBN,Exclusive Shelf,Date Read,Bookshelves\n' + `${label},Avery,080442957X,read,2024/02/29,coast`,
  );
  expect(await applyBookBatch(client, again)).toMatchObject([
    { targetId, entry: 'kept', history: { outcome: 'present', sessionId }, labels: { existing: ['coast'] } },
  ]);
  const year = await client.libraryReportedYearSummary.get({ query: { year: 2024 } });
  expect(year.data).toMatchObject({
    completedOccurrences: '1',
    distinctCompletedSubjects: '1',
    repeatOccurrences: '0',
  });
  expect(year.data?.months[1]?.finishPrecision.day).toBe('1');
  expect(await publicFacts()).toEqual(before);
}, 120_000);

test('an ISBN transfer holds a reading already dated on the Work with that Edition as version', async () => {
  const label = 'Tide tables';
  const identifier = '9780140328721';
  const targetId = await createEdition(label, identifier);
  const client = createKernelClient('http://kernel.test', {
    headers: { authorization: `Bearer ${f.owner.bearer}` },
    fetch: (async (input, init) => f.handle(new Request(input, init))) as typeof fetch,
  });
  const linked = await finishReading(client, {
    subjectId: work,
    versionSubjectId: targetId,
    keys: { start: crypto.randomUUID(), complete: crypto.randomUUID(), journal: crypto.randomUUID() },
    journal: { revision: 0, finishDate: { year: 2021, month: 6, day: 15 } },
  });
  expect(linked.kind).toBe('verified');
  const { rows } = parseBookTransfer(
    'Title,Authors,ISBN/UID,Read Status,Last Date Read,Read Count,Star Rating,Review\n' +
      `${label},Avery,${identifier},read,2021/06/15,1,4.25,Do not attach`,
  );
  const matches = await previewBookBatch(client, rows.map(bookLookup));
  const choice = reliableBookChoices(rows, matches).get(0)!;
  expect(choice.targetId).toBe(targetId);
  const selection = selectBookFields(rows[0]!, choice, {
    completions: true,
    ratings: true,
    reviews: true,
    labels: false,
  });
  for (const entry of ['added', 'kept']) {
    expect(await applyBookBatch(client, { confirmed: true, rows: [selection] })).toMatchObject([
      { targetId, entry, history: { outcome: 'conflict', sessionId: null } },
    ]);
  }
  const edition = await client.progressSessions.get({ query: { subjectId: targetId, view: 'BASIC' } });
  expect(edition.data?.progressSessions).toEqual([]);
  const journal = await client.progressSessions({ sessionId: linked.sessionId! }).journal.get();
  expect(journal.data?.journal).toMatchObject({ assessment: { units: null }, reflection: null });
  const year = await client.libraryReportedYearSummary.get({ query: { year: 2021 } });
  expect(year.data).toMatchObject({ completedOccurrences: '1', distinctCompletedSubjects: '1' });
}, 120_000);

test('ISBN lookup and import follow the selected Edition beyond obsolete proposals', async () => {
  const digits = '9780374602642';
  const property = 'schema:isbn';
  const lookup = async (key = digits) =>
    json<{ complete: boolean; editions: { id: string }[] }>(
      await f.send('anonymous', 'GET', `/v1/subjects/isbn?isbn=${key}`),
    );
  const sourceRow = `Title,Author,ISBN13,Exclusive Shelf\nRiver,Avery,${digits},read`;
  const preview = async () => (await json<Preview>(await call('preview', { csv: sourceRow }))).rows[0];
  const propose = async (id: string, content: string, source = 0) => {
    const url = { property: { id: 'schema:url' }, value: { type: 'value', content: `https://example.org/${source}` } };
    const statement = { property: { id: property }, value: { type: 'value', content }, references: [{ parts: [url] }] };
    const response = await f.send('owner', 'POST', `/v1/subjects/${id}/candidates`, { statement });
    return (await json<{ candidate: string }>(response, 201)).candidate;
  };
  await f.grantAccountActions(f.steward.actor.accountId, ['context:accept', 'context:adopt']);
  const adopt = async (id: string, candidate: string, expected: number | null = null) => {
    const context = GLOBAL_CONTEXT;
    const path = `/v1/subjects/${id}`;
    const accept = { context, expected_head: null };
    await json(await f.send('steward', 'POST', `${path}/candidates/${candidate}:accept`, accept));
    const response = await f.send('steward', 'POST', path + ':adopt', {
      context,
      property,
      expected_head: expected,
      mode: 'replace',
      selection: [{ candidate, rank: 'normal' }],
    });
    return (await json<{ adoption: { head: number } }>(response)).adoption.head;
  };

  const ids: string[] = [];
  for (let i = 0; i < 9; i++) ids.push(await createSubject({ type: 'bf:Instance', labels: { en: `River ${i}` } }));
  ids.sort((a, b) => routeOf(a)! - routeOf(b)! || a.localeCompare(b));
  const last = ids.pop()!;
  const earlier = ids[0]!;
  const proposals = new Map<string, string>();
  for (const id of ids) proposals.set(id, await propose(id, digits));
  for (let source = 1; source <= 12; source++) await propose(earlier, digits, source);
  expect(await lookup()).toEqual({ complete: true, editions: [] });

  await adopt(last, await propose(last, '978-0-374-60264-2'));
  const unique = { complete: true, editions: [{ id: last }] };
  expect(await lookup()).toMatchObject(unique);
  expect(await preview()).toMatchObject({ basis: 'isbn', match: 'exact', candidates: unique.editions });
  const head = await adopt(earlier, proposals.get(earlier)!);
  expect(await lookup()).toMatchObject({ complete: true, editions: [{ id: earlier }, { id: last }] });
  expect(await preview()).toMatchObject({ basis: 'isbn', match: 'multiple' });

  const corrected = '9780143106036';
  const correctedHead = await adopt(earlier, await propose(earlier, corrected), head);
  expect(await lookup()).toMatchObject(unique);
  expect(await lookup(corrected)).toMatchObject({ complete: true, editions: [{ id: earlier }] });

  // A pending fold outside the visible key range can still supply another match.
  const ready = (value: boolean) =>
    f.pool.query('UPDATE semantic.search_selection_state SET ready=$3 WHERE route=$1 AND subject_id=$2', [
      routeOf(earlier),
      earlier,
      value,
    ]);
  await ready(false);
  try {
    expect(await lookup()).toEqual({ complete: false, editions: [] });
    expect(await preview()).toMatchObject({ basis: 'isbn', match: 'incomplete', candidates: [] });
  } finally {
    await ready(true);
  }
  expect(await lookup()).toMatchObject(unique);

  for (const id of ids.slice(1)) await adopt(id, proposals.get(id)!);
  expect((await lookup()).complete).toBe(true);
  await adopt(earlier, await propose(earlier, digits, 13), correctedHead);
  const overflow = await lookup();
  expect(overflow.complete).toBe(false);
  expect(overflow.editions).toHaveLength(8);
}, 120_000);
