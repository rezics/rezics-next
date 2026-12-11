import { expect, test } from 'bun:test';
import { bundledDigest } from '@rezics/definitions/bundled';
import { deadlineFor } from '../../src/request/deadline.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { bookClassificationSource, disclosedBookLink } from '../../src/search/book-classification.ts';
import { zoneWork } from '../../src/zones/membership.ts';
import { resourceFixture } from '../zones/resource-fixture.ts';

const snak = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
const statement = (id: string, target: string, spoiler = false) => ({
  ...snak(id, target),
  qualifiers: spoiler ? [snak('rezics:spoilerLevel', { amount: '+1', unit: '1' })] : [],
  references: [{ parts: [snak('schema:url', 'https://www.gutenberg.org/ebooks/135')] }],
});

test('only absent or exactly zero spoiler evidence on this assertion can disclose its own target', () => {
  const body = (levels: unknown[]) => ({
    value: { type: 'value', content: 'term' },
    qualifiers: levels.map((amount) => ({
      property: 'rezics:spoilerLevel',
      value: { type: 'value', content: { amount, unit: '1' } },
    })),
  });
  expect(disclosedBookLink(body([]), 'term')).toBe(true);
  expect(disclosedBookLink(body(['+0']), 'term')).toBe(true);
  expect(disclosedBookLink(body(['+0']), 'namesake')).toBe(false);
  for (const levels of [['+1'], ['+2'], ['+0', '+1'], ['bad'], [null]])
    expect(disclosedBookLink(body(levels), 'term')).toBe(false);
});

test('the scoped native producer resolves localized classification witnesses and removes a withdrawn statement before indexing', async () => {
  const fixture = await resourceFixture({ scopes: ['moderation:hide'] });
  try {
    await fixture.available();
    await fixture.access.grant({ route: 0, id: GLOBAL_CONTEXT }, 'owner', 'moderation:hide');
    async function create(type: string, label: string, statements: Record<string, unknown[]> = {}) {
      const result = await fixture.call('owner', 'POST', '/v1/subjects', {
        type,
        labels: { en: label, 'zh-Hant': '家庭' },
        statements,
      });
      expect(result.status, JSON.stringify(result.body)).toBe(201);
      return result.body.subject as { id: string; statements: Record<string, { id: string }[]> };
    }
    const tags = await create('skos:ConceptScheme', 'Themes');
    const genres = await create('skos:ConceptScheme', 'Genres');
    const concept = (name: string, scheme: string) =>
      create('skos:Concept', name, {
        'skos:inScheme': [statement('skos:inScheme', scheme)],
      });
    const family = await concept('Family', tags.id);
    const history = await concept('History', genres.id);
    const spoiler = await concept('Spoiler', tags.id);
    const keyword = 'schema:keywords';
    const genre = 'schema:genre';
    const a = await create('schema:Book', 'A', { [keyword]: [statement(keyword, family.id)] });
    const b = await create('schema:Book', 'B', {
      [keyword]: [statement(keyword, family.id), statement(keyword, spoiler.id, true)],
      [genre]: [statement(genre, history.id)],
    });
    const outside = await concept('Family', genres.id);
    await create('schema:Book', 'Outside', { [keyword]: [statement(keyword, outside.id)] });

    const access = fixture.access.access({ actions: new Map([['subject:read', { anonymous: true }]]) });
    function source() {
      const deadline = deadlineFor(30_000);
      return bookClassificationSource({
        pool: fixture.db.pool,
        routeKey: new Uint8Array(32).fill(73),
        access,
        actor: { kind: 'anonymous' },
        deadline,
        work: zoneWork(deadline),
        releaseDigest: bundledDigest,
        languages: ['zh-Hant'],
      });
    }
    const first = source();
    expect(await first.generation()).toBeTruthy();
    const { supports, next } = await first.page([a.id, b.id, a.id], {});
    expect(next).toBeUndefined();
    expect(supports).toHaveLength(3);
    expect(
      supports
        .filter((row) => row.concept === family.id)
        .map((row) => row.work)
        .sort(),
    ).toEqual([a.id, b.id].sort());
    expect(supports.find((row) => row.property === genre)).toMatchObject({
      work: b.id,
      scheme: genres.id,
      concept: history.id,
    });
    const selection = { property: keyword, concept: family.id, scheme: tags.id } as const;
    expect(await source().validate([selection])).toBe(true);
    expect(await source().validate([{ ...selection, scheme: genres.id }])).toBe(false);
    const witness = supports.find((row) => row.work === b.id && row.property === keyword)!;
    const hidden = await fixture.call(
      'owner',
      'POST',
      '/v1/subjects/' + b.id + '/candidates/' + witness.candidate + ':hide',
      { reason: 'Withhold this assertion' },
    );
    expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);
    const disclosed = await source().disclose(supports);
    expect(disclosed).toHaveLength(2);
    expect(disclosed.every((row) => row.label === '家庭')).toBe(true);
    expect(disclosed.find((row) => row.support.property === keyword)?.support.work).toBe(a.id);
  } finally {
    await fixture.close();
  }
}, 120_000);
