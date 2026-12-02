import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import type { LeafOptions } from '../../src/semantic/scope-leaf-evidence.ts';
import { geoSearchAfter, readGeoSearchAfter } from '../../src/search/geo-execution.ts';
import { createSearchGeoSource, type SearchGeoProjection } from '../../src/search/geo-source.ts';

test('ranked Geo keeps its basis within one effective interval and restarts on a timed activation', async () => {
  let cut: Awaited<ReturnType<SearchGeoProjection['observe']>> = {
    generation: '7',
    asOf: '2026-12-02T04:02:00.000Z',
    validityBoundary: null,
  };
  const verified: Parameters<SearchGeoProjection['verify']>[0][] = [];
  const proof = async () => ({ admitted: new Map(), verify: async () => {} });
  const source = createSearchGeoSource({
    pool: {} as Pool,
    projection: {
      observe: async () => cut,
      async verify(marker) {
        verified.push(marker);
      },
      candidates: async () => {
        throw new Error('A ranked query uses exact membership without a Geo prefix');
      },
      query: async () => ({ items: [], next: null }),
      readMany: async () => ({ locations: [] }),
    },
    admit: async () => {},
    readerAuthority: async () => ({ basis: 'account-release' }),
    disclose: proof,
    discloseAdministrative: proof,
  });
  const id = '018f0000-0000-7000-8000-000000000001';
  const reader: LeafOptions = {
    actor: { kind: 'account', accountId: id, authnEpoch: 1, requestedBy: null, clientId: 'web', scopes: ['geo:read'] },
    access: {} as LeafOptions['access'],
    deadline: Date.now() + 10_000,
    routeKey: new Uint8Array(32),
  };
  const observe = () => source.observe({ window: { kind: 'viewport', bbox: [139, 35, 140, 36] } }, reader);

  const initial = await observe();
  const ranked = [3.4, id];
  const continuation = geoSearchAfter(initial, ranked);

  cut = { ...cut, asOf: '2026-12-02T04:02:01.000Z' };
  const same = await observe();
  expect(same.basis).toBe(initial.basis);
  expect(readGeoSearchAfter(same, continuation)).toEqual(ranked);
  expect(await same.current()).toBe(true);
  expect(verified).toEqual([{ generation: cut.generation, asOf: cut.asOf }]);

  cut = { ...cut, asOf: '2026-12-02T04:02:02.000Z', validityBoundary: '1796184121.123456' };
  const changed = await observe();
  expect(changed.basis).not.toBe(initial.basis);
  expect(() => readGeoSearchAfter(changed, continuation)).toThrow(
    expect.objectContaining({ code: 'search_restart_required' }),
  );
});
