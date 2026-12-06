import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { realmBoardWorld } from '../content/realm-board-create-support.ts';

test('direct work and speaker quotations appear in the native feed and honor source removal', async () => {
  const world = await realmBoardWorld();
  try {
    const work = await world.subject('schema:Book');
    const speaker = await world.subject('wd:Q95074');
    const statement = (property: string, content: unknown) => ({
      property: { id: property },
      value: { type: 'value', content },
      references: [
        {
          parts: [
            {
              property: { id: 'schema:url' },
              value: { type: 'value', content: 'https://example.org/source-edition' },
            },
          ],
        },
      ],
    });
    const { subject: quotation } = await world.checked('POST', '/v1/subjects', {
      type: 'schema:Quotation',
      labels: { en: 'The light remains.' },
      statements: {
        'schema:about': [statement('schema:about', work)],
        'schema:spokenByCharacter': [statement('schema:spokenByCharacter', speaker)],
        'schema:text': [
          statement('schema:text', {
            document: fromPlainText('The light remains.'),
            language: 'en',
            licence: 'CC-BY-4.0',
          }),
        ],
      },
    });
    const relay = linkProjection(world.db.pool);
    for (let step = 0; step < 20; step++) {
      const result = await relay.run(partitionOf(routeOf(quotation.id)!));
      if (result.status !== 'busy' && result.envelopes === 0) break;
    }
    for (const id of [work, speaker]) {
      const list = await world.checked('GET', `/v1/subjects/${id}/community?kind=quotation`, undefined, 200);
      expect(list.entries).toEqual([
        { kind: 'quotation', id: quotation.id, label: 'The light remains.', publishedAt: expect.any(String) },
      ]);
      expect(list.next).toBeNull();
    }
    const mixed = await world.checked('GET', `/v1/subjects/${work}/community`, undefined, 200);
    expect(mixed.entries).toHaveLength(1);
    expect(mixed.entries[0]).toMatchObject({ kind: 'quotation', id: quotation.id });
    await world.checked('POST', `/v1/subjects/${quotation.id}:hide`, { reason: 'Withdrawal' }, 200);
    const after = await world.checked('GET', `/v1/subjects/${work}/community?kind=quotation`, undefined, 200);
    expect(after.entries).toEqual([]);
  } finally {
    await world.close();
  }
}, 120_000);
