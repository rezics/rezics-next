import { expect, test } from 'bun:test';
import { rezicsAgent } from '@rezics/client/agent';
import {
  parseSeriesProposal,
  seriesEvidenceDigest,
  type SeriesEvidence,
  type SeriesProposal,
  type SeriesReview,
} from '@rezics/client/series-review';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { json } from './recording-client.ts';
import { agentToken } from './agent-token.ts';

const seriesId = crypto.randomUUID();
const second = crypto.randomUUID();
const fourth = crypto.randomUUID();
const printing = crypto.randomUUID();
const namesake = crypto.randomUUID();
const owner = crypto.randomUUID();
const copy = crypto.randomUUID();
const release = 'sha256:' + 'b'.repeat(64);
const input = { seriesId, language: 'en', includeLibrary: true };

function link(subject: string, position?: string) {
  const property = position ? 'wdt:P179' : 'schema:exampleOfWork';
  const type = position ? 'schema:Book' : 'bf:Instance';
  const statement = crypto.randomUUID();
  const assertion = {
    id: statement,
    rank: 'normal',
    property: { id: property, data_type: 'wikibase-item' },
    value: { type: 'value', content: position ? seriesId : fourth },
    qualifiers: position
      ? [
          {
            property: { id: 'schema:position', data_type: 'string' },
            value: { type: 'value', content: position },
          },
        ]
      : [],
    rezics: { revision: 2, release },
  };
  return { property, subject, type, statement, assertion, summary: { id: subject, type } };
}

type Window = { next: string | null; series: SeriesProposal['series']; rows: SeriesEvidence[] };

function fixture(emptyPages = 1) {
  const two = link(second, '2');
  const four = link(fourth, '4');
  let neighbor = four;
  const edition = link(printing);
  const replaced = link(printing);
  const other = link(namesake);
  const freshness = { caught_up: true };
  const requests: Request[] = [];
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    accountId: owner,
    token: agentToken(owner),
    topics: ['reading'],
    fetch: (async (url, init) => {
      const request = new Request(url, init);
      requests.push(request);
      const { pathname, searchParams: query } = new URL(request.url);
      const [, , resource, id, kind] = pathname.split('/');
      const subjectId = query.get('subjectId');
      const cursor = query.get('cursor');
      if (resource === 'subjects') {
        if (kind === 'links') {
          const page = (links: ReturnType<typeof link>[], next: string | null) => json(200, { links, next, freshness });
          if (query.has('positionStatement')) {
            const target = [two, four].find(
              (row) =>
                query.get('positionSubject') === row.subject &&
                query.get('positionStatement') === row.statement &&
                query.get('position') === row.assertion.qualifiers[0]!.value.content,
            );
            // Even limit=2 can disclose just the anchor and a continuation.
            return page(target ? [target] : [], target === two ? 'verify:0' : null);
          }
          if (id === seriesId) {
            if (cursor?.startsWith('verify:')) {
              const index = Number(cursor.slice(7));
              return index < emptyPages ? page([], 'verify:' + (index + 1)) : page([neighbor], null);
            }
            if (cursor === 'sparse') return page([], 'after/+?=');
            if (cursor === 'after/+?=') return page([four], null);
            return page([two], 'sparse');
          }
          if (id === fourth) return cursor === 'later' ? page([edition, replaced, other], null) : page([], 'later');
          return page([], null);
        }
        const child = id === printing ? edition : id === namesake ? other : null;
        if (kind === 'relations')
          return json(200, {
            relations: [{ target: fourth, statement: child?.assertion, summary: four.summary }],
            freshness,
            next: null,
          });
        const type = id === seriesId ? 'schema:BookSeries' : child ? 'bf:Instance' : 'schema:Book';
        return json(200, {
          subject: {
            id,
            type,
            revision: 9,
            release,
            context: PAGE_GLOBAL_CONTEXT,
            resolution: {},
            relationCounts: {},
            statements: child ? { [child.property]: [child.assertion] } : {},
          },
          summary: { id, type, label: { value: 'Estuary' } },
        });
      }
      if (subjectId === namesake) return json(403, {});
      if (resource === 'libraryRecords')
        return json(200, {
          records: subjectId === fourth ? [{ subjectId, subject: four.summary, state: 'completed', revision: 3 }] : [],
          next: null,
        });
      if (resource === 'copies')
        return json(200, {
          copies: subjectId === printing ? [{ id: copy, subjectId, status: 'owned', revision: 4, kind: 'print' }] : [],
          next: null,
        });
      if (resource === 'progressSessions')
        return json(200, { hasVersionHistory: false, progressSessions: [], next: null });
      if (resource === 'progressSessionDiscovery')
        return json(200, { viewerState: 'signed_in', progressSessions: [], next: null });
      return json(500, {});
    }) as typeof fetch,
  });
  const read = (cursor?: string | null) =>
    agent.call('reading_series', { ...input, ...(cursor && { cursor }) }) as Promise<Window>;
  return {
    read,
    requests,
    agent,
    two,
    four,
    edition,
    insertNeighbor: (after = emptyPages) => {
      emptyPages = after;
      neighbor = link(crypto.randomUUID(), '3');
    },
  };
}

test('the personal series walk crosses sparse membership and edition pages without inventing a third volume', async () => {
  const { read, requests, agent, edition, insertNeighbor } = fixture();
  const first = await read();
  const sparse = await read(first.next);
  expect(sparse.rows).toEqual([]);
  const later = await read(sparse.next);
  expect(later).toMatchObject({
    orderNote: { kind: 'suspected_gap', previous: { position: '2' }, current: { position: '4' } },
    rows: [{ volume: 4, library: { reading: 'finished', owned: false } }],
    editions: { more: true },
  });
  const end = await read(later.next);
  expect(end).toMatchObject({
    next: null,
    orderNote: null,
    unavailable: 1,
    rows: [
      { item: { work: { subjectId: fourth } }, library: { reading: 'finished' } },
      {
        item: { edition: { subjectId: printing, statementId: edition.statement } },
        library: { reading: 'unread', owned: true },
        rights: 'unknown',
      },
      { item: { edition: { subjectId: namesake } }, library: { reading: 'unknown', owned: null } },
    ],
  });
  expect(JSON.stringify(end)).not.toContain(copy);
  const parents = requests
    .map((request) => new URL(request.url))
    .filter(
      (url) =>
        url.pathname.endsWith(seriesId + '/links') &&
        !url.searchParams.has('position') &&
        !url.searchParams.get('cursor')?.startsWith('verify:'),
    );
  expect(parents.map((url) => url.searchParams.get('cursor'))).toEqual([null, 'sparse', 'after/+?=', 'after/+?=']);
  const items = [end.rows[1]!.item, first.rows[0]!.item];
  const propose = () =>
    agent.call('reading_series_proposal', {
      language: 'en',
      includeLibrary: true,
      series: end.series,
      items,
    }) as Promise<{ proposal: SeriesProposal; review: SeriesReview }>;
  const result = await propose();
  expect(result.review.rows[1]!.orderNote).toMatchObject({
    kind: 'suspected_gap',
    previous: { position: '2' },
    current: { position: '4' },
  });
  // A new neighbor can appear without changing the series head. Skipping it in a file proves no gap.
  insertNeighbor();
  await expect(read(sparse.next)).rejects.toThrow('restart');
  const updated = await propose();
  expect(updated.review.rows.map((row) => row.orderNote)).toEqual([null, null]);
  expect(await seriesEvidenceDigest(updated.review.rows[1]!)).not.toBe(
    await seriesEvidenceDigest(result.review.rows[1]!),
  );
  expect(parseSeriesProposal(result.proposal)).toEqual({ format: 'rezics.series-review/1', series: end.series, items });
  expect(() => parseSeriesProposal({ ...result.proposal, items: [end.rows[1]] })).toThrow();
  expect(requests.every((request) => request.method === 'GET')).toBe(true);
});

test('a continuation cannot switch series placements and a file cannot restore a replaced edition claim', async () => {
  const { read, four, edition, agent, requests } = fixture();
  const later = await read((await read((await read()).next)).next);
  const page = await read(later.next);
  four.assertion.rezics.revision++;
  await expect(read(later.next)).rejects.toThrow('restart');
  four.assertion.rezics.revision--;
  edition.assertion.id = crypto.randomUUID();
  const start = requests.length;
  await expect(
    agent.call('reading_series_proposal', {
      includeLibrary: true,
      language: 'en',
      series: page.series,
      items: [page.rows[1]!.item],
    }),
  ).rejects.toThrow('restart');
  expect(requests.slice(start).every((request) => new URL(request.url).pathname.startsWith('/v1/subjects/'))).toBe(
    true,
  );
});

test('a long sparse check keeps its own position and never accepts a cursor for another choice', async () => {
  const { read, agent, requests, insertNeighbor, two } = fixture(4);
  const first = await read();
  const pending = await read((await read(first.next)).next);
  expect(pending).toMatchObject({ rows: [], orderNote: { kind: 'incomplete' } });
  const more = await read(pending.next);
  expect(more).toMatchObject({ rows: [], orderNote: { kind: 'incomplete' } });
  const complete = await read(more.next);
  expect(complete).toMatchObject({
    orderNote: { kind: 'suspected_gap' },
    rows: [{ volume: 4 }],
    editions: { more: true },
  });
  const editions = await read(complete.next);
  expect(editions.rows[1]!.item.edition?.subjectId).toBe(printing);

  const check = (cursor?: string, item = first.rows[0]!.item) =>
    agent.call('reading_series_proposal', {
      language: 'en',
      includeLibrary: true,
      series: first.series,
      items: [item],
      ...(cursor && { cursor }),
    }) as Promise<{ proposal: SeriesProposal; review: SeriesReview }>;
  const orderCursor = (result: { review: SeriesReview }) => {
    const note = result.review.rows[0]!.orderNote;
    if (note?.kind !== 'incomplete' || !note.next) throw new Error('Expected a resumable order check');
    return note.next;
  };
  const start = await check();
  const token = orderCursor(start);
  expect(JSON.stringify(start.proposal)).not.toContain(token);
  await expect(check(token, editions.rows[1]!.item)).rejects.toThrow('restart');
  const before = requests.length;
  const resumed = await check(token);
  const next = orderCursor(resumed);
  expect(next).not.toBe(token);
  // The progress token can change without changing the evidence the reader sees.
  expect(await seriesEvidenceDigest(resumed.review.rows[0]!)).toBe(await seriesEvidenceDigest(start.review.rows[0]!));
  const cursors = requests
    .slice(before)
    .map((request) => new URL(request.url).searchParams.get('cursor'))
    .filter(Boolean);
  expect(cursors).toEqual(['verify:0', 'verify:1', 'verify:2', 'verify:3']);
  expect((await check(next)).review.rows[0]!.orderNote).toMatchObject({ kind: 'suspected_gap' });
  // Check fresh disclosure near the anchor before opening a previously saved tail.
  insertNeighbor(1);
  expect((await check(next)).review.rows[0]!.orderNote).toBeNull();
  await expect(read(more.next)).rejects.toThrow('restart');
  two.assertion.rezics.revision++;
  await expect(check(next)).rejects.toThrow('restart');
});
