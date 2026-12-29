import { expect, test } from 'bun:test';
import { bookCharacterFilter } from '@rezics/filter';
import { routeOf } from '../../src/route/route.ts';
import { discoveryStatement } from '../support/released-discovery.ts';
import { publishBookOriginals } from './support/book-composition.ts';

test('ordinary readers keep disjoint Book character bands across name and relevance pages with both Search gates closed', async () => {
  const deadline = Date.now() + 600_000;
  const { fixture, database, waitForPublication } = await publishBookOriginals(deadline, 60_000, {
    searchWorker: 'owned-child',
  });
  try {
    const property = 'rezics:characterCount';
    const marker = 'bandcatalogue';
    const ids: string[] = [];
    for (const [index, amount] of [
      undefined,
      '0',
      '100000',
      '199999',
      '200000',
      '999999',
      '1000000',
      '9007199254740993',
    ].entries()) {
      await fixture.renewCredential('editor', 30_000);
      const book = await fixture.createSubject(
        'schema:Book',
        marker + ' ' + index,
        amount ? { [property]: [discoveryStatement(property, { amount: '+' + amount, unit: '1' })] } : {},
      );
      ids.push(book.id);
    }
    await waitForPublication(ids, deadline);
    const type = { type: { in: ['schema:Book'] } };
    const filter = { and: [type, bookCharacterFilter(['100k-200k', '1m-plus'])] };
    const path = '/v1/subjects:search';
    const request = { filter, languages: ['en'], descriptions: true, limit: 1 };
    for (const extra of [
      { sort: 'name' },
      { properties: [property] },
      { filter: { and: [type, { statement: { property, range: { type: 'quantity', unit: '1', lte: '100000' } } }] } },
    ]) {
      const refused = await fixture.request('anonymous', 'POST', path, { ...request, ...extra });
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe('platform_closed');
    }
    // A matching public Book can still be denied to one signed-in reader.
    const denied = ids[3]!;
    await database.admin.query(
      `INSERT INTO access.resource_denial
       (route, resource_id, subject_id, subject_role, action, reason, valid, transaction_id)
       VALUES ($1, $2, $3, '', 'subject:read', 'resource', '(,)'::tstzrange, $4)`,
      [routeOf(denied), denied, fixture.personas.alice.accountId, crypto.randomUUID()],
    );
    for (const reader of ['anonymous', 'alice'] as const) {
      const expected = reader === 'anonymous' ? [ids[2], denied, ids[6], ids[7]] : [ids[2], ids[6], ids[7]];
      const query = reader === 'anonymous' ? request : { ...request, text: marker };
      async function read(cursor?: string) {
        for (;;) {
          if (reader === 'alice') await fixture.renewCredential(reader, 30_000);
          const page = await fixture.request(reader, 'POST', path, { ...query, ...(cursor && { cursor }) });
          if (
            page.status !== 503 ||
            !['index_not_ready', 'semantic_not_ready'].includes(String(page.body.code)) ||
            cursor ||
            Date.now() >= deadline
          )
            return page;
          await Bun.sleep(1000);
        }
      }
      let cursor: string | undefined;
      const selected: string[] = [];
      for (let index = 0; index < expected.length; index++) {
        const page = await read(cursor);
        expect(page.status, JSON.stringify(page.body)).toBe(200);
        if (reader === 'alice') expect(page.headers.get('cache-control')).toContain('no-store');
        expect(page.body.subjects).toHaveLength(1);
        const [book] = page.body.subjects as { id: string }[];
        selected.push(book!.id);
        if (index === 0) expect(page.body.subjects).toMatchObject([{ facts: { [property]: [{ unit: '1' }] } }]);
        if (index === expected.length - 1) expect(page.body.next).toBeNull();
        else {
          expect(typeof page.body.next).toBe('string');
          cursor = page.body.next as string;
        }
      }
      if (reader === 'anonymous') expect(selected).toEqual(expected);
      else expect(selected.sort()).toEqual(expected.sort());
    }
  } finally {
    await fixture.close(Date.now() + 60_000);
  }
}, 700_000);
