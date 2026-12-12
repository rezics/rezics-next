import { expect, test } from 'bun:test';
import { deriveAccess } from '../../src/access/derived-access.ts';
import { classifyUnavailability } from '../../src/access/unavailable.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { readListPresentationFacts } from '../../src/semantic/list-presentation.ts';
import { checkGrowth, seed } from '../support/growth.ts';
import { createListPresentationFixture } from './support/list-presentation-fixture.ts';
import { assertListGrowthPaths, listFactsPopulation } from './support/list-facts-growth.ts';

test('native list page includes positive, denied, tuple, related, sparse, race and failed work as unrelated populations grow 64/512/4096', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const publicId = await f.create('schema:Book', { 'schema:wordCount': { amount: '+12345', unit: '1' } });
    const author = await f.create('schema:Person', {}, { en: 'Withheld related author' });
    const related = await f.create('schema:Book', { 'schema:author': author });
    await f.hide(author);
    const hidden = await f.create('schema:Book', { 'schema:wordCount': { amount: '+17', unit: '1' } });
    await f.hide(hidden);
    const sparse = await f.create('schema:Book');
    const imported = await f.imported('schema:wordCount', { amount: '+99', unit: '1' });
    await f.checked('POST', '/v1/sourceFences:takedown', {
      source: imported.source.source,
      externalId: imported.source.external_id,
      fieldGroup: 'facts',
      reason: 'Native growth tuple fence',
    });
    const race = await f.create('schema:Book');
    const unknown = newId(routeOf(publicId)!);
    const page = [publicId, related, hidden, sparse, imported.id, unknown, publicId];
    const data = listFactsPopulation(f, publicId);
    const report = await checkGrowth(f.db, {
      name: 'Current original-keyed list facts and all native guards',
      scales: [64, 512, 4096],
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
      includeBackends: true,
      counted: { read: () => ({}), limits: { connections: 1 }, bounds: { connections: 'constant' } },
      async grow(db, scale, previous) {
        await seed(db, data, { from: previous, to: scale });
      },
      async operation() {
        const deps = await f.deps();
        const result = await readListPresentationFacts(deps, page, { languages: ['en'] });
        expect(result.get(publicId)).toEqual({
          id: publicId,
          facts: { 'schema:wordCount': [{ kind: 'quantity', amount: '12345', unit: '1' }] },
        });
        for (const id of [related, sparse, imported.id]) expect(result.get(id)).toEqual({ id, facts: {} });
        expect(result.get(hidden)).toBeNull();
        expect(result.get(unknown)).toBeNull();

        // Mutate through the real API between original and terminal preparations, after releasing the source.
        let preparations = 0;
        const access = deriveAccess(deps.access, {
          async prepare(actor, action, resource, context) {
            if (resource.id === race && ++preparations === 2) await f.hide(race);
            return deps.access.prepare!(actor, action, resource, context);
          },
        });
        await expect(readListPresentationFacts({ ...deps, access }, [race])).rejects.toMatchObject({
          code: 'semantic_not_ready',
        });
        await f.checked('POST', `/v1/subjects/${race}:restore`, { reason: 'Next native race repetition' });
        await f.drain();
        // This whole failed attempt and the native restore/relay are in the inclusive shared capture.
        await expect(readListPresentationFacts(deps, Array(101).fill(publicId))).rejects.toBeInstanceOf(RangeError);
        let failure: unknown;
        try {
          await readListPresentationFacts({ ...deps, deadline: Date.now() - 1 }, [publicId]);
        } catch (error) {
          failure = error;
        }
        expect(classifyUnavailability(failure)).toBe('deadline');
        expect((await readListPresentationFacts(await f.deps(), [publicId])).get(publicId)?.id).toBe(publicId);
        expect(f.maximumHeldBackends()).toBeLessThanOrEqual(1);
        return {};
      },
    });
    assertListGrowthPaths(report);
  } finally {
    await f.close();
  }
}, 600_000);

test('native distinct requested widths 1/8/100 grow only examined own-neighborhood work', async () => {
  const f = await createListPresentationFixture({ poolMax: 1 });
  try {
    const ids: string[] = [];
    const report = await checkGrowth(f.db, {
      name: 'Native list fact requested width',
      scales: [1, 8, 100],
      bounds: { rows: 'linear', statements: 'linear', blocks: 'linear' },
      byteBounds: { requestBytes: 'linear', responseBytes: 'linear' },
      includeBackends: true,
      counted: {
        read: (value) => value as { subjects: number },
        limits: { connections: 1 },
        bounds: { subjects: 'linear', connections: 'constant' },
      },
      async grow(_db, scale) {
        while (ids.length < scale) {
          const ordinal = ids.length;
          ids.push(
            ordinal % 3 === 0
              ? await f.create('schema:Book', { 'schema:wordCount': { amount: '+1000001', unit: '1' } })
              : ordinal % 3 === 1
                ? await f.create('schema:Movie', {
                    'schema:duration': { amount: '+5400', unit: 'http://www.wikidata.org/entity/Q11574' },
                  })
                : await f.create('schema:Recipe', {
                    'schema:cookTime': { amount: '+25', unit: 'http://www.wikidata.org/entity/Q7727' },
                  }),
          );
        }
      },
      async operation(_db, scale) {
        const values = await readListPresentationFacts(await f.deps(), ids.slice(0, scale));
        expect(values.size).toBe(scale);
        for (const id of ids.slice(0, scale)) {
          expect(values.get(id)?.id).toBe(id);
          expect(Object.values(values.get(id)!.facts).flat()).toHaveLength(1);
        }
        return { subjects: values.size };
      },
    });
    assertListGrowthPaths(report);
  } finally {
    await f.close();
  }
}, 600_000);
