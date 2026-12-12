import { expect, test } from 'bun:test';
import { installRatingSearch } from './rating-service-fixture.ts';

const deployment = installRatingSearch();

test('strict controller and service admission precedes rating metadata IO', async () => {
  const d = await deployment();
  for (const key of ['question', 'population', 'epoch', 'phase', 'questionId', 'priorEpoch', 'ratingPhase'])
    expect((await d.http({ sort: 'rating', [key]: 'override' })).status).toBe(400);
  for (const request of [{ sort: 'other' }, { sort: 'rating', limit: 101 }, { sort: 'rating', languages: ['bad!'] }])
    expect((await d.http(request)).status).toBe(400);
  expect((await d.http({ sort: 'rating', text: 'x'.repeat(513) })).status).toBe(422);
  expect(d.counts().epochCalls).toBe(0);
  await d.search({ sort: 'name' });
  expect(d.counts().epochCalls).toBe(0);
});

test('rating empty pages bracket current context and generation; transport omits aggregates', async () => {
  const d = await deployment();
  const result = await d.search();
  expect(result.subjects).toEqual([]);
  expect(result.next).toBeNull();
  expect(result).not.toHaveProperty('total');
  expect(result).not.toHaveProperty('count');
  expect(d.counts().epochCalls).toBe(2);
  expect(d.counts().aliasCalls).toBe(2);
  expect(d.counts().freshnessCalls).toBe(1);
  expect((await d.http({ sort: 'rating' })).status).toBe(200);
});

test('missing rating dependency fails closed and ordinary searches remain independent', async () => {
  const d = await deployment([], false);
  await expect(d.search()).rejects.toMatchObject({ code: 'index_not_ready', headers: { 'retry-after': '1' } });
  expect((await d.search({ sort: 'name' })).subjects).toEqual([]);
  expect(d.counts().epochCalls).toBe(0);
});
