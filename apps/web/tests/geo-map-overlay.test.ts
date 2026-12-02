import { expect, test } from 'bun:test';
import type { EarthGeometry, GeoQuery, GeoQueryPage } from '@rezics/geo-contract';
import { createGeoMapLayers, type GeoMapLayerState } from '../src/geo/geo-map-layers.ts';
import { kernelGeoMapLayerLoader, type GeoMapOverlay } from '../src/geo/geo-map-overlay.ts';

const window: GeoQuery = { window: { kind: 'viewport', bbox: [139.5, 35.5, 139.9, 35.8] }, mode: 'clusters', zoom: 5 };
const view = { scope: { viewerKey: 'reader', localityKey: 'tokyo', accessRevision: 1 }, windowKey: 'fixture', window };
const point: EarthGeometry = { type: 'Point', coordinates: [139.76, 35.71] };
const page: GeoQueryPage = {
  items: [
    { kind: 'cluster', cellId: '5/28/12', center: [139.76, 35.71], count: 87 },
    {
      kind: 'feature',
      location: {
        subjectId: 'venue',
        versionId: 'published',
        space: 'earth',
        geometry: { type: 'Point', coordinates: [...point.coordinates] },
        accuracyMeters: 10,
      },
    },
  ],
  next: 'next-viewport-page',
};

test('current Kernel viewport response supplies exact cluster counts, centers and geometry', async () => {
  const changes: GeoMapLayerState<GeoMapOverlay>[] = [];
  const overlay = createGeoMapLayers({
    load: kernelGeoMapLayerLoader(async (query, options) => {
      expect(query).toEqual(window);
      expect(options.fetch.cache).toBe('no-store');
      expect(options.fetch.redirect).toBe('manual');
      expect(options.fetch.signal.aborted).toBeFalse();
      return { status: 200, data: page };
    }),
    onChange: (state) => changes.push(state),
  });
  await overlay.setView(view);
  expect(changes).toEqual([
    { state: 'loading' },
    {
      state: 'ready',
      data: {
        source: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              id: 'cluster:5/28/12',
              geometry: point,
              properties: { kind: 'cluster', cellId: '5/28/12', count: 87 },
            },
            {
              type: 'Feature',
              id: 'subject:venue',
              geometry: point,
              properties: { kind: 'feature', subjectId: 'venue', versionId: 'published' },
            },
          ],
        },
        next: 'next-viewport-page',
      },
    },
  ]);
});

test('revalidation clears geometry immediately and maps current Kernel revocation to concealment', async () => {
  const changes: GeoMapLayerState<GeoMapOverlay>[] = [];
  let revoked = false;
  const overlay = createGeoMapLayers({
    load: kernelGeoMapLayerLoader(async () => (revoked ? { status: 403, data: null } : { status: 200, data: page })),
    onChange: (state) => changes.push(state),
  });
  await overlay.setView(view);
  expect(changes.at(-1)?.state).toBe('ready');
  revoked = true;
  const invalidation = overlay.invalidate();
  expect(changes.at(-1)).toEqual({ state: 'loading' });
  await invalidation;
  expect(changes.at(-1)).toEqual({ state: 'concealed' });
});
