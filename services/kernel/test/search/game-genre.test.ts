import { expect, test } from 'bun:test';
import { gameGenreFilter } from '@rezics/filter';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createReleasedDiscoveryFixture, discoveryKey, discoveryStatement } from '../support/released-discovery.ts';

test('a reviewed Game genre follows current work links through sparse release windows and loses a withdrawn binding', async () => {
  const deadline = Date.now() + 600_000;
  const fixture = await createReleasedDiscoveryFixture({
    version: 1,
    search: 'native',
    coldPublicationDeadline: deadline,
  });
  const search = (body: Record<string, unknown>) => fixture.request('anonymous', 'POST', '/v1/subjects:search', body);
  async function ready(body: Record<string, unknown>) {
    for (;;) {
      const { status, body: result } = await search(body);
      if (
        status === 503 &&
        !body.cursor &&
        Date.now() < deadline &&
        ['index_not_ready', 'semantic_not_ready'].includes(String(result.code))
      ) {
        await Bun.sleep(250);
        continue;
      }
      expect(status, JSON.stringify(result)).toBe(200);
      expect(Array.isArray(result.subjects)).toBe(true);
      return result;
    }
  }
  async function page(body: Record<string, unknown>) {
    const result = await ready(body);
    return { ids: (result.subjects as { id: string }[]).map(({ id }) => id), next: result.next };
  }
  async function hide(id: string) {
    await fixture.renewCredential('editor', 30_000);
    const response = await fixture.request(
      'editor',
      'POST',
      '/v1/subjects/' + id + ':hide',
      { reason: 'Withdraw Game genre selection evidence' },
      discoveryKey(),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(200);
  }
  try {
    await fixture.setup.openFeatures(['search']);
    await fixture.grant('editor', ['moderation:hide'], GLOBAL_CONTEXT);
    const workQuery = {
      filter: { saved: 'visual-novel/all' },
      text: 'Night Train',
      languages: ['zh', 'en'],
      descriptions: true,
      limit: 8,
    };
    expect(await page(workQuery)).toEqual({ ids: [], next: null });
    const genre = await fixture.reviewedGameGenre();
    const lookalike = await fixture.createSubject('skos:Concept', 'Visual novel');
    const work = (name: string, id: string) =>
      fixture.createSubject('schema:VideoGame', name, {
        'schema:genre': [discoveryStatement('schema:genre', id)],
      });
    const other = await work('Night Train control', lookalike.id);
    const game = await work('Night Train story', genre);
    const release = (label: string, year: number, id: string) =>
      fixture.createSubject('wd:Q20631656', label, {
        'schema:exampleOfWork': [
          {
            ...discoveryStatement('schema:exampleOfWork', id),
            ...(year === 1999 && {
              qualifiers: [
                {
                  property: { id: 'schema:sameAs' },
                  value: { type: 'value' as const, content: 'https://example.org/editions/1999' },
                },
              ],
            }),
          },
        ],
        'schema:datePublished': [
          discoveryStatement('schema:datePublished', {
            time: '+' + year + '-00-00T00:00:00Z',
            precision: 9,
            calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
          }),
        ],
      });
    const decoy = await release('A control', 1998, other.id);
    const early = await release('B first', 1999, game.id);
    const late = await release('C second', 2000, game.id);
    await fixture.catchUp([other, game, decoy, early, late]);

    expect(await page(workQuery)).toEqual({ ids: [game.id], next: null });
    const type = { type: { in: ['schema:VideoGame'] } };
    const arbitrary = { statement: { property: 'schema:genre', in: [genre] } };
    for (const filter of [{ and: [type, arbitrary] }, { and: [type, workQuery.filter, arbitrary] }]) {
      const refused = await search({ filter });
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe('platform_closed');
    }

    const query = {
      filter: { and: [{ type: { in: ['wd:Q20631656'] } }, { saved: 'visual-novel/releases' }] },
      sort: 'name',
      limit: 1,
    };
    const dated = await ready({ filter: { saved: 'visual-novel/before-2000' }, properties: ['schema:datePublished'] });
    expect(dated.subjects).toMatchObject([
      { id: early.id, facts: { 'schema:datePublished': [{ kind: 'time', year: 1999 }] } },
    ]);
    const start = await page(query);
    expect(start.ids).toEqual([]);
    expect(typeof start.next).toBe('string');
    const next = await page({ ...query, cursor: start.next });
    expect(next.ids).toEqual([early.id]);
    expect(typeof next.next).toBe('string');
    expect(await page({ ...query, cursor: next.next })).toEqual({ ids: [late.id], next: null });
    expect(await page({ filter: gameGenreFilter('before-2000') })).toEqual({ ids: [early.id], next: null });
    const crossed = await search({ ...query, filter: { saved: 'visual-novel/before-2000' }, cursor: start.next });
    expect(crossed.status).toBe(400);

    await hide(game.id);
    expect(await page({ filter: { saved: 'visual-novel/releases' } })).toEqual({ ids: [], next: null });
    await hide(genre);
    expect((await search({ ...query, cursor: start.next })).status).toBe(409);
    expect(await page(query)).toEqual({ ids: [], next: null });
  } finally {
    await fixture.close(Date.now() + 60_000);
  }
}, 700_000);
