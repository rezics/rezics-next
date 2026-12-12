import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { Pool } from 'pg';
import { createDiscoveryProjection, nativeDiscoveryRegistry } from '../../src/search/account-discovery.ts';
import { createDiscoveryProducerEntry } from '../../src/composition/discovery.ts';
import {
  assertDiscoveryProducerCoverage,
  SECOND_SCOPE_PUBLIC_METADATA_KINDS,
  type DiscoveryProducerRegistration,
} from '../../src/search/generations.ts';

test('bundled discovery definitions have native producers for every discoverable kind', async () => {
  let connections = 0;
  const pool = {
    connect: async () => {
      connections += 1;
      throw new Error('producer coverage must not open a connection');
    },
  } as unknown as Pool;
  const routeKey = new Uint8Array(32);
  const producers = createDiscoveryProducerEntry({
    clock: () => new Date(),
    pool,
    routeKey,
    access: {} as never,
    reviewSource: {} as never,
  });
  const owners = { ...producers.ownerAdapters, metadataProducers: producers.metadataProducers };
  const registry = await nativeDiscoveryRegistry(pool, routeKey, producers.subjects, {
    release: bundledRelease,
    ownerAdapters: owners,
    accounts: producers.accounts,
  });
  const registrations: DiscoveryProducerRegistration[] = [
    ...registry.entries.map(({ kind, owner }) => ({ kind, owner })),
    ...SECOND_SCOPE_PUBLIC_METADATA_KINDS.flatMap((kind) => {
      const slot = owners[kind];
      return slot.readiness === 'ready' ? [{ kind, owner: slot.adapter.owner }] : [];
    }),
  ];
  const definitionKinds = Object.keys(bundledRelease.types);
  const producerKinds = ['account', 'subject', ...Object.keys(owners.metadataProducers)];

  expect(Object.keys(owners.metadataProducers).sort()).toEqual([...SECOND_SCOPE_PUBLIC_METADATA_KINDS].sort());
  expect(() =>
    assertDiscoveryProducerCoverage(
      registrations,
      [...definitionKinds, ...SECOND_SCOPE_PUBLIC_METADATA_KINDS],
      producerKinds,
    ),
  ).not.toThrow();
  expect(connections).toBe(0);
});

test('mixed replay can retry the metadata population lookup on the same projection', async () => {
  const failure = new Error('Population inventory read unavailable');
  let reads = 0;
  const pool = {
    async connect() {
      return {
        async query(text: string, values: unknown[]) {
          expect(text).toContain('search.discovery_population');
          expect(values).toEqual(['retry-', 1, ['collection', 'review', 'realm', 'template']]);
          if (++reads === 1) throw failure;
          return { rows: [{ owner: 'collection' }] };
        },
        release() {},
      };
    },
  } as unknown as Pool;
  const unavailable = async () => {
    throw new Error('An unregistered owner must not read the engine or source');
  };
  const registry = await nativeDiscoveryRegistry(
    pool,
    new Uint8Array(32),
    { read: unavailable, count: unavailable },
    { release: bundledRelease, accounts: { read: unavailable, count: unavailable, page: unavailable } },
  );
  const projection = createDiscoveryProjection({
    pool,
    registry,
    search: { request: unavailable, bulk: unavailable },
    listing: { read: unavailable },
    target: { prefix: 'retry-', generation: 1, uuid: 'index', incarnation: 'original' },
  });

  await expect(projection.projectOwner('realm', 0, [])).rejects.toBe(failure);
  await expect(projection.projectOwner('realm', 0, [])).resolves.toBeUndefined();
  await expect(projection.hasMetadataPopulation('collection')).resolves.toBe(true);
  expect(reads).toBe(2);
});
