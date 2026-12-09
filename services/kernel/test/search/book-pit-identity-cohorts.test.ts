import { expect, spyOn, test } from 'bun:test';
import type { Pool, QueryConfig } from 'pg';
import { INDEX_UUID_QUERY, SearchUnavailableError, type OpenSearch } from '../../src/search/opensearch.ts';
import { encode, treeByteLength } from '../../src/search/public-filter-codec.ts';
import { createPublicFilterCustody } from '../../src/search/public-filter-custody.ts';

const physical = 'cohort-discovery-g1';
const uuid = 'original-index';
const registration = { partition: 0, id: 'same-registration' };
const consumer = encode({
  physicalTarget: physical,
  incarnation: uuid,
  readDefinition: 'definition',
  consumerGeneration: '1',
  projectionGeneration: '1',
  meaningDigest: 'meaning',
  catalogue: null,
});
const metadata = (indexUuid = uuid) => ({ [physical]: { settings: { index: { uuid: indexUuid } } } });
const pit = (pit_id: string) => ({ pit_id, _shards: { total: 1, successful: 1, skipped: 0, failed: 0 } });

function fixture(controls: {
  boundBookPit?: true;
  identity?(index: number, timeoutMs: number | undefined): unknown;
  open?(index: number): unknown;
}) {
  const retained: { observation: string; pit: string; consumer: string; retained_work: string }[] = [];
  const settled: string[] = [];
  const deleted: string[] = [];
  const calls: string[] = [];
  const pool = {
    async connect() {
      return {
        async query(input: string | QueryConfig) {
          const sql = typeof input === 'string' ? input : input.text;
          const values = typeof input === 'string' ? [] : (input.values ?? []);
          if (typeof input !== 'string' && input.name === 'search_retain_serving_pit_v7') {
            expect(values.slice(0, 2)).toEqual([physical, uuid]);
            const items = JSON.parse(values[2]);
            expect(items).toHaveLength(1);
            retained.push(items[0]);
            return { rows: [{ reference_token: items[0].reference_token }], rowCount: 1 };
          }
          if (sql.includes("b.state IN ('begun','aborting')")) {
            expect(values[0]).toBe(registration.id);
            settled.push(values[2]);
            return { rows: [], rowCount: 1 };
          }
          throw new Error('Unexpected custody query');
        },
        release() {},
      };
    },
  } as unknown as Pool;
  const custody = createPublicFilterCustody(pool);
  let metadataReads = 0;
  let pitOpens = 0;
  const search: OpenSearch = {
    ...(controls.boundBookPit && { boundBookPit: controls.boundBookPit }),
    async request<T>(method: string, path: string, body?: unknown, options?: Parameters<OpenSearch['request']>[3]) {
      calls.push(method);
      if (method === 'GET') {
        expect(path).toBe('/' + physical + '/_settings');
        expect(options?.query).toEqual(INDEX_UUID_QUERY);
        return {
          status: 200,
          body: (await (controls.identity?.(++metadataReads, options?.timeoutMs) ?? metadata())) as T,
        };
      }
      if (method === 'POST') {
        if (controls.boundBookPit) {
          expect(path).toBe('/_rezics_book_pit/' + physical);
          expect(options?.query).toEqual({ index_uuid: uuid, keep_alive_ms: '30000' });
        } else {
          expect(path).toBe('/' + physical + '/_search/point_in_time?keep_alive=30000ms');
          expect(options?.query).toEqual({ allow_partial_pit_creation: 'false' });
        }
        const index = ++pitOpens;
        return { status: 200, body: (await (controls.open?.(index) ?? pit('pit-' + index))) as T };
      }
      expect(method).toBe('DELETE');
      const [locator] = (body as { pit_id: string[] }).pit_id;
      deleted.push(locator!);
      return { status: 200, body: { pits: [{ pit_id: locator, successful: true }] } as T };
    },
    async bulk() {
      throw new Error('Unexpected engine bulk');
    },
  };
  const funded: string[] = [];
  function open(deadline = Date.now() + 10_000, grant = true) {
    const observation = '0:' + crypto.randomUUID();
    const result = custody.openPit(
      {
        registration,
        covered: { observation },
        keepAliveMs: 30_000,
        claim: observation,
        retainBookRankCopyCut: 'required',
        retainRankedPageUse: true,
      },
      search,
      { deadline },
      undefined,
      {
        previous: 'opening',
        retained: (queried) => JSON.stringify(queried.snapshot),
        async rankedOpen() {
          if (!grant) return { status: 'rank_pending' };
          return { status: 'granted', owner: { consumer, cut: {} }, fund: () => funded.push(observation) };
        },
      },
    );
    return { observation, result };
  }
  return { open, close: () => custody.close(), calls, funded, retained, settled, deleted };
}

test('a bound native Book PIT certifies current identity or exact discard in one request', async () => {
  const f = fixture({
    boundBookPit: true,
    open: (index) => (index === 2 ? { discarded: true } : { ...pit('pit-' + index), live_uuid: uuid }),
  });
  try {
    const first = f.open();
    expect(await first.result).toMatchObject({ status: 'retained', cost: { engineRequests: 1 } });
    const replaced = f.open();
    expect(await replaced.result).toMatchObject({ reason: 'binding_mismatch' });
    expect(f.calls).toEqual(['POST', 'POST']);
    expect(f.retained.map(({ observation }) => observation)).toEqual([first.observation]);
    expect(f.deleted).toEqual([]);
    expect(f.settled).toEqual([replaced.observation]);
  } finally {
    await f.close();
  }
});

test('an older bound PIT reply without a live UUID never enters retained custody', async () => {
  const f = fixture({ boundBookPit: true });
  try {
    const attempt = f.open();
    expect(await attempt.result).toMatchObject({ reason: 'binding_mismatch' });
    expect(f.calls).toEqual(['POST', 'DELETE']);
    expect(f.retained).toEqual([]);
    expect(f.settled).toEqual([attempt.observation]);
    expect(f.deleted).toEqual(['pit-1']);
  } finally {
    await f.close();
  }
});

test('an uncertain bound native PIT response leaves its original claim in custody', async () => {
  const f = fixture({
    boundBookPit: true,
    open() {
      throw new SearchUnavailableError();
    },
  });
  try {
    const attempt = f.open();
    expect(await attempt.result).toMatchObject({ status: 'unavailable' });
    expect(f.calls).toEqual(['POST']);
    expect(f.funded).toEqual([attempt.observation]);
    expect(f.retained).toEqual([]);
    expect(f.settled).toEqual([]);
  } finally {
    await f.close();
  }
});

test('ranked Book PITs share only their fresh UUID reads and keep independent custody', async () => {
  const control = fixture({});
  let controlBytes = 0;
  try {
    for (let index = 0; index < 3; index++) {
      const result = await control.open().result;
      expect(result.status).toBe('retained');
      expect(result.cost.engineRequests).toBe(3);
      controlBytes += result.cost.bytes;
    }
    expect(control.calls).toEqual(['GET', 'POST', 'GET', 'GET', 'POST', 'GET', 'GET', 'POST', 'GET']);
  } finally {
    await control.close();
  }
  const before = Promise.withResolvers<void>();
  const firstRead = Promise.withResolvers<void>();
  const f = fixture({
    async identity(index) {
      if (index === 1) {
        firstRead.resolve();
        await before.promise;
      }
      return metadata();
    },
  });
  const first = f.open();
  const second = f.open();
  const refused = f.open(undefined, false);
  try {
    await firstRead.promise;
    expect(f.funded).toEqual([first.observation, second.observation]);
    const late = f.open();
    expect((await late.result).status).toBe('retained');
    // The late request retains while the earlier before-PIT read is still pending.
    expect(f.calls).toEqual(['GET', 'GET', 'POST', 'GET']);
    before.resolve();
    const results = await Promise.all([first.result, second.result, late.result]);
    expect(results.map((result) => result.status)).toEqual(['retained', 'retained', 'retained']);
    expect(f.calls).toEqual(['GET', 'GET', 'POST', 'GET', 'POST', 'POST', 'GET']);
    for (const result of results) {
      if (result.status !== 'retained') throw new Error(result.reason);
      const { snapshot } = result.queried;
      if (snapshot.kind !== 'pit') throw new Error('Expected the original PIT');
      expect(f.retained).toContainEqual(
        expect.objectContaining({
          observation: snapshot.observation,
          pit: snapshot.pit,
          retained_work: JSON.stringify(snapshot),
          consumer,
        }),
      );
    }
    expect(new Set(f.retained.map((item) => item.pit)).size).toBe(3);
    expect(results.reduce((sum, result) => sum + result.cost.engineRequests, 0)).toBe(f.calls.length);
    const uuidReadBytes =
      Buffer.byteLength('/' + physical + '/_settings?' + new URLSearchParams(INDEX_UUID_QUERY)) +
      treeByteLength(metadata()) +
      treeByteLength(undefined);
    expect(controlBytes - results.reduce((sum, result) => sum + result.cost.bytes, 0)).toBe(2 * uuidReadBytes);
    expect(await refused.result).toMatchObject({ reason: 'identity_pending', cost: { engineRequests: 0 } });
  } finally {
    before.resolve();
    await f.close();
  }
});

test('a missing PIT locator stays with its original opener while its sibling retains', async () => {
  const f = fixture({
    open(index) {
      return index === 1 ? { _shards: pit('unused')._shards } : pit('known-sibling');
    },
  });
  try {
    const unknown = f.open();
    const sibling = f.open();
    const [lost, retained] = await Promise.all([unknown.result, sibling.result]);
    expect(lost).toMatchObject({ reason: 'observation_lost' });
    expect(retained.status).toBe('retained');
    expect(f.calls).toEqual(['GET', 'POST', 'POST', 'GET']);
    expect(f.settled).toEqual([]);
    expect(f.deleted).toEqual([]);
    expect(f.retained.map(({ observation, pit }) => ({ observation, pit }))).toEqual([
      { observation: sibling.observation, pit: 'known-sibling' },
    ]);
  } finally {
    await f.close();
  }
});

test('a late PIT receipt cannot borrow a pre-replacement UUID read from another claim', async () => {
  const firstAfterRead = Promise.withResolvers<void>();
  const releaseFirstRead = Promise.withResolvers<void>();
  const releaseLateOpen = Promise.withResolvers<void>();
  const f = fixture({
    async identity(index) {
      if (index === 2) {
        firstAfterRead.resolve();
        await releaseFirstRead.promise;
      }
      return metadata(index === 3 ? 'replacement-index' : uuid);
    },
    async open(index) {
      if (index === 2) await releaseLateOpen.promise;
      return pit('pit-' + index);
    },
  });
  const first = f.open();
  const late = f.open();
  try {
    await firstAfterRead.promise;
    releaseLateOpen.resolve();
    expect(await late.result).toMatchObject({ reason: 'binding_mismatch' });
    expect(f.deleted).toEqual(['pit-2']);
    expect(f.settled).toEqual([late.observation]);
    expect(f.retained).toEqual([]);
    releaseFirstRead.resolve();
    expect((await first.result).status).toBe('retained');
    expect(f.calls).toEqual(['GET', 'POST', 'POST', 'GET', 'GET', 'DELETE']);
  } finally {
    releaseLateOpen.resolve();
    releaseFirstRead.resolve();
    await f.close();
  }
});

test('a shared UUID timeout uses the original budget and longer claims can recheck independently', async () => {
  let now = Date.now();
  const clock = spyOn(Date, 'now').mockImplementation(() => now);
  const f = fixture({
    identity(index, timeoutMs) {
      if (index !== 1) return metadata();
      expect(timeoutMs).toBe(25);
      now += 25;
      throw new SearchUnavailableError('OpenSearch request timed out');
    },
  });
  try {
    const short = f.open(now + 25);
    const long = f.open(now + 500);
    const [expired, retained] = await Promise.all([short.result, long.result]);
    expect(expired).toMatchObject({ status: 'unavailable', reason: 'deadline' });
    expect(retained.status).toBe('retained');
    expect(f.settled).toEqual([short.observation]);
    expect(f.calls).toEqual(['GET', 'GET', 'POST', 'GET']);
    expect(expired.cost.engineRequests + retained.cost.engineRequests).toBe(f.calls.length);
  } finally {
    await f.close();
    clock.mockRestore();
  }
});
