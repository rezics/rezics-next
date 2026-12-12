import { expect, test } from 'bun:test';
import { discoveryIndexUuid } from '../../src/search/indices.ts';
import { createOpenSearch, OpenSearchError } from '../../src/search/opensearch.ts';

test('native bound Book PIT rejects a replaced index before creating any shard readers', async () => {
  const search = createOpenSearch(process.env.OPENSEARCH_URL!);
  const index = `pit-bound-${crypto.randomUUID()}-discovery-g1`;
  const create = async (id: string) => {
    await search.request('PUT', `/${index}`, { settings: { number_of_shards: 2, number_of_replicas: 0 } });
    await search.request('PUT', `/${index}/_doc/${id}`, { label: id }, { query: { refresh: true } });
    return discoveryIndexUuid(search, index);
  };
  const open = (uuid: string) =>
    search.request<
      | {
          pit_id: string;
          _shards: { total: number; successful: number };

          live_uuid?: string;
        }
      | { discarded: true }
    >('POST', `/_rezics_book_pit/${index}`, undefined, { query: { index_uuid: uuid, keep_alive_ms: 30_000 } });
  const rankedIds = async (pit: string) => {
    const { body } = await search.request<{ hits: { hits: { _id: string }[] } }>('POST', '/_search', {
      pit: { id: pit },
      query: { match_all: {} },
    });
    return body.hits.hits.map((hit) => hit._id);
  };
  const counters = async () => {
    const { body } = await search.request<{
      indices: Record<string, { total: { search: { point_in_time_current: number; point_in_time_total: number } } }>;
    }>('GET', `/${index}/_stats/search`);
    return [
      body.indices[index]!.total.search.point_in_time_current,
      body.indices[index]!.total.search.point_in_time_total,
    ];
  };
  const close = (id: string) => search.request('DELETE', '/_search/point_in_time', { pit_id: [id] });

  try {
    const original = await create('original');
    const first = await open(original);
    if ('discarded' in first.body) throw Error('Expected the original PIT');
    try {
      expect(first.body._shards).toMatchObject({ total: 2, successful: 2 });
      expect(first.body.live_uuid).toBe(original);
      expect(await rankedIds(first.body.pit_id)).toEqual(['original']);
    } finally {
      await close(first.body.pit_id);
    }
    await search.request('DELETE', `/${index}`);
    const replacement = await create('replacement');
    expect(replacement).not.toBe(original);
    const before = await counters();
    expect(before).toEqual([0, 0]);
    await expect(open(original)).rejects.toBeInstanceOf(OpenSearchError);
    expect(await counters()).toEqual(before);
    // This setting leaves shard reads available while refusing the cluster-manager UUID read.
    await search.request('PUT', `/${index}/_settings`, { 'index.blocks.metadata': true });
    try {
      const refused = await open(replacement);
      expect(refused.body).toEqual({ discarded: true });
    } finally {
      await search.request('PUT', `/${index}/_settings`, { 'index.blocks.metadata': false });
    }
    expect(await counters()).toEqual([0, 2]);
    const current = await open(replacement);
    if ('discarded' in current.body) throw Error('Expected the replacement PIT');
    try {
      expect(current.body.live_uuid).toBe(replacement);
      expect(await rankedIds(current.body.pit_id)).toEqual(['replacement']);
    } finally {
      await close(current.body.pit_id);
    }
  } finally {
    await search.request('DELETE', `/${index}`);
  }
});
