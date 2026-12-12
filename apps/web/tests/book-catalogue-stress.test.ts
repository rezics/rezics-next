import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { readHostedDiscovery } from '../src/books/reader/discovery';
import { createHostedCatalogueApi, type HostedRead } from '../src/books/reader/native-api';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import {
  catalogueStressPartLabel,
  catalogueStressVolume,
  catalogueStressVolumeSubject,
  novelCatalogueStress,
} from '../src/kernel/fixtures/book-catalogue-stress';

function ready<T>(result: HostedRead<T>): T {
  if (result.state !== 'ready') throw new Error(`Expected a ready publication read, received ${result.state}`);
  return result.value;
}

async function nestedPublication() {
  const transport = createStoryRecordedKernelFetch();
  const client = createKernelClient('https://kernel.invalid', { fetch: transport });
  const signal = new AbortController().signal;
  const api = createHostedCatalogueApi(client, null, signal);
  const discover = async (subject: string) =>
    ready(await readHostedDiscovery(client, null, subject, undefined, signal)).items[0]!;
  const { catalogueId, revisionId, sourceRevisionId } = await discover(novelCatalogueStress.id);
  const firstChild = async (parentId?: string) =>
    ready(await api.children(catalogueId, { kind: 'publication', revisionId, ...(parentId ? { parentId } : {}) }))
      .items[0]!.occurrenceId;
  const volume = await firstChild();
  const part = await firstChild(volume);
  const identity = { catalogueId, revisionId, sourceRevisionId, kind: 'publication' };
  return { api, discover, transport, identity, volume, part, firstChild };
}

test('the installed reader gets a root-first path for the exact selected publication', async () => {
  const { api, identity, volume, part, firstChild } = await nestedPublication();
  const path = async (id: string) => ready(await api.partPath(identity.catalogueId, id, identity.revisionId));
  const parent = { occurrenceId: volume, parentId: null, title: catalogueStressVolume(1) };
  expect(await path(volume)).toEqual({ ...identity, state: 'available', parts: [parent] });
  expect(await path(part)).toEqual({
    ...identity,
    state: 'available',
    parts: [parent, { occurrenceId: part, parentId: volume, title: catalogueStressPartLabel(1) }],
  });
  expect(await path(await firstChild(part))).toEqual({ ...identity, state: 'unavailable' });
});

test('a part path cannot cross publications or fall back to the current revision', async () => {
  const { api, discover, identity, part, transport } = await nestedPublication();
  const other = await discover(catalogueStressVolumeSubject(novelCatalogueStress, 1).id);
  expect(await api.partPath(identity.catalogueId, part, other.revisionId)).toEqual({ state: 'not-found' });
  expect(await api.partPath(other.catalogueId, part, other.revisionId)).toEqual({ state: 'not-found' });
  const path = `https://kernel.invalid/v1/hostedCatalogues/${identity.catalogueId}/occurrences/${part}/partPath`;
  for (const query of ['', '?kind=publication', `?revisionId=${identity.revisionId}&revisionId=${other.revisionId}`]) {
    const response = await transport(path + query);
    expect(response.status).toBe(400);
    expect(await response.json()).not.toHaveProperty('parts');
  }
});
