import { expect, test } from 'bun:test';
import { EXTENSION_FORMAT, termPrefix } from '@rezics/definitions/extension';
import { routeOf } from '../../src/route/route.ts';
import { readSelectedEvents } from '../../src/semantic/index.ts';
import { citedValue, createListPresentationFixture } from './support/list-presentation-fixture.ts';

const time = (year: string) => ({
  time: year + '-00-00T00:00:00Z',
  precision: 9,
  calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
});

test('Event selection retains statement roles, scoped dates and local predicates without disclosing a gated story as history', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const work = await f.create('schema:Book');
    const role = await f.create('skos:Concept', {}, { en: 'Discoverer' });
    const person = await f.create('schema:Person');
    const historical = await f.create(
      'schema:Event',
      {},
      { en: 'Construction' },
      {
        'wdt:P585': [
          {
            ...citedValue('wdt:P585', time('-0300')),
            qualifiers: [citedValue('rezics:approximate', 'circa', false)],
          },
        ],
        'wdt:P710': [
          {
            ...citedValue('wdt:P710', person),
            qualifiers: [citedValue('wdt:P3831', role, false)],
            references: [
              {
                parts: [
                  citedValue('schema:citation', work, false),
                  citedValue('schema:url', 'https://example.org/hidden-work', false),
                ],
              },
            ],
          },
        ],
      },
    );
    const narrative = await f.create(
      'schema:Event',
      {},
      { en: 'Return' },
      {
        'rezics:storyWork': [
          {
            ...citedValue('rezics:storyWork', work),
            qualifiers: [
              citedValue('rezics:revealAt', { amount: '+19', unit: '1' }, false),
              citedValue('rezics:storyDate', '08-30', false),
            ],
          },
        ],
      },
    );
    const ids = [historical, narrative];
    const read = async (context?: string, properties: string[] = []) => {
      const response = await readSelectedEvents({ ...(await f.deps()), ids, ...(context && { context }), properties });
      if (response.state !== 'available') throw new Error('No selected Event evidence');
      return response;
    };
    const global = await read();
    const event = global.events.get(historical)!;
    expect(event.statements['wdt:P585']![0]!.qualifiers[0]!.value).toEqual({ type: 'value', content: 'circa' });
    expect(event.related[role]?.labels.en).toBe('Discoverer');
    expect(event.related[work]?.type).toBe('schema:Book');
    expect(global.events.get(narrative)!.statements['rezics:storyWork']![0]!.value).toEqual({
      type: 'value',
      content: work,
    });

    await f.grant('editor', 'context:create');
    const context = (await f.checked('POST', '/v1/contexts', { labels: { en: 'History project' } })).context
      .id as string;
    for (const action of ['definitions:publish', 'definitions:activate'])
      await f.grant('editor', action, { route: routeOf(context)!, id: context });
    const local = termPrefix(context) + ':reviews';
    const path = '/v1/contexts/' + context + '/definitions/extensions';
    const published = await f.checked('POST', path, {
      extension: {
        format: EXTENSION_FORMAT,
        context,
        terms: {
          [local]: {
            labels: { en: 'Reviews' },
            description: { en: 'Earlier work examined in this event' },
            domain: ['schema:Event'],
            targets: ['schema:CreativeWork'],
            multivalued: true,
            relation: { group: 'association', inverse: 'none' },
          },
        },
      },
    });
    await f.checked('POST', path + '/' + published.digest + ':activate', { expected_head: null });
    for (const [property, content] of [
      [local, work],
      ['wdt:P585', time('-0299')],
    ] as const) {
      const candidate = await f.propose(historical, property, content);
      await f.checked('POST', '/v1/subjects/' + historical + '/candidates/' + candidate + ':accept', {
        context,
        expected_head: null,
      });
      await f.checked('POST', '/v1/subjects/' + historical + ':adopt', {
        context,
        property,
        ...(property === local && { target: work }),
        mode: 'replace',
        expected_head: null,
        selection: [{ candidate, rank: 'normal' }],
      });
    }
    await f.drain();
    const scoped = await read(context, [local]);
    expect(scoped.digest).not.toBe(global.digest);
    expect(scoped.propertyLabels[local]?.en).toBe('Reviews');
    expect(scoped.events.get(historical)!.statements[local]![0]!.value).toMatchObject({ content: work });
    expect(scoped.events.get(historical)!.statements['wdt:P585']![0]!.value).toMatchObject({ content: time('-0299') });
    expect((await read()).events.get(historical)!.statements['wdt:P585']![0]!.value).toMatchObject({
      content: time('-0300'),
    });
    expect((await readSelectedEvents({ ...(await f.deps()), ids: [], properties: [local] })).state).toBe('invalid');

    await f.hide(work);
    await f.drain();
    const hidden = await read();
    expect(hidden.events.get(narrative)).toBeNull();
    const disclosed = hidden.events.get(historical)!;
    expect(disclosed.related[work]).toBeUndefined();
    expect(disclosed.statements['wdt:P710']![0]!.references).toEqual([]);
    await f.hide(role);
    await f.drain();
    expect((await read()).events.get(historical)!.statements['wdt:P710']).toBeUndefined();
  } finally {
    await f.close();
  }
}, 120_000);
