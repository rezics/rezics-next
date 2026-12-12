import { expect, test } from 'bun:test';
import { createReleasedDiscoveryFixture } from '../support/released-discovery.ts';

test('a new reader leaves unrelated public Discovery results available', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native', searchWorker: 'owned-child' });
  try {
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    const native = fixture.search!;
    const origin = await native.startDefaultSearchServer(() => {});
    const text = '鐵道與旅行';
    const book = await fixture.createSubject('schema:Book', text);
    await native.converge([book], Date.now() + 200_000);
    const body = JSON.stringify({
      text,
      representation: 'discovery-v1',
      languages: ['zh-Hant', 'en'],
      limit: 10,
      descriptions: true,
      kindPage: { limit: 8 },
      emptyRecoveryActions: [{ kind: 'edit-query' }],
    });
    async function search() {
      const response = await fetch(new URL('/v1/subjects:search', origin), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });
      const result = (await response.json()) as { hits?: { key: { id: string } }[]; code?: string };
      if (response.status === 503 && result.code === 'index_not_ready') return false;
      expect(response.status).toBe(200);
      expect(result.hits?.map((hit) => hit.key.id)).toContain(book.id);
      return true;
    }
    // Only the original enrollment can warm. Each subsequent visit has one HTTP attempt.
    const deadline = Date.now() + 100_000;
    while (!(await search())) {
      if (Date.now() >= deadline) throw new Error('Original mixed enrollment did not settle');
      await Bun.sleep(500);
    }
    const enrollments = async () =>
      (await fixture.inspect('SELECT bootstrap FROM semantic.public_filter_bootstrap ORDER BY bootstrap')).rows;
    const original = await enrollments();
    expect(original.length).toBeGreaterThan(0);
    expect((await fixture.signIn('alice')).status).toBe(200);
    expect(await search()).toBe(true);
    await fixture.setup.registerReader('newreader');
    expect(await search()).toBe(true);
    expect(await enrollments()).toEqual(original);
  } finally {
    await fixture.close();
  }
}, 420_000);
