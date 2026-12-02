import { describe, expect, test } from 'bun:test';
import {
  createGeoMapLayers,
  type GeoMapLayerRead,
  type GeoMapLayerResult,
  type GeoMapLayerState,
  type GeoMapLayerView,
} from '../src/geo/geo-map-layers';

type Window = Readonly<{ zoom: number }>;
type Data = Readonly<{
  places: readonly string[];
  clusters: readonly { id: string; count: number }[];
  total: number;
}>;

const wide = {
  scope: { viewerKey: 'viewer-a', localityKey: 'city-a', accessRevision: 1 },
  windowKey: 'city-a:z8',
  window: { zoom: 8 },
} satisfies GeoMapLayerView<Window>;
const closer = { ...wide, windowKey: 'city-a:z14', window: { zoom: 14 } };
const aggregated = { places: [], clusters: [{ id: 'cell-a', count: 1540 }], total: 1540 } satisfies Data;
const dense = { places: ['venue-a'], clusters: [{ id: 'cell-a', count: 106 }], total: 107 } satisfies Data;

function createHarness() {
  const requests: GeoMapLayerRead<Window>[] = [];
  const pending: PromiseWithResolvers<GeoMapLayerResult<Data>>[] = [];
  const states: GeoMapLayerState<Data>[] = [];
  const controller = createGeoMapLayers<Window, Data>({
    load(request) {
      const response = Promise.withResolvers<GeoMapLayerResult<Data>>();
      requests.push(request);
      pending.push(response);
      return response.promise;
    },
    onChange: (state) => states.push(state),
  });
  return { ...controller, requests, pending, states, state: () => states.at(-1) };
}

describe('Geo map layer read', () => {
  test('reads each zoom without a shared cache and passes through Kernel aggregates in a dense window', async () => {
    const layer = createHarness();
    const initial = layer.setView(wide);
    expect(layer.state()).toEqual({ state: 'loading' });
    expect(layer.requests[0]).toMatchObject({
      ...wide,
      fetch: { signal: expect.any(AbortSignal), cache: 'no-store', redirect: 'manual' },
    });
    layer.pending[0]!.resolve({ state: 'ready', data: aggregated });
    await initial;
    expect(layer.state()).toMatchObject({ state: 'ready', data: aggregated });

    await layer.setView({ ...wide, scope: { ...wide.scope }, window: { ...wide.window } });
    expect(layer.requests).toHaveLength(1);

    const settled = layer.setView(closer);
    expect(layer.state()).toEqual({ state: 'loading' });
    layer.pending[1]!.resolve({ state: 'ready', data: dense });
    await settled;
    const state = layer.state();
    expect(state?.state === 'ready' && state.data).toBe(dense);
  });

  test('a superseded viewport cannot repopulate or deny the newer source', async () => {
    const layer = createHarness();
    const initial = layer.setView(wide);
    const replacement = layer.setView(closer);
    expect(layer.requests[0]?.fetch.signal.aborted).toBe(true);
    layer.pending[1]!.resolve({ state: 'ready', data: dense });
    await replacement;
    layer.pending[0]!.resolve({ state: 'concealed' });
    await initial;
    expect(layer.states).toEqual([{ state: 'loading' }, { state: 'loading' }, { state: 'ready', data: dense }]);
  });

  for (const scope of [
    { ...wide.scope, viewerKey: 'viewer-b' },
    { ...wide.scope, localityKey: 'city-b' },
    { ...wide.scope, accessRevision: 2 },
  ]) {
    test(`retires the current read when its scope becomes ${JSON.stringify(scope)}`, async () => {
      const layer = createHarness();
      const initial = layer.setView(wide);
      const replacement = layer.setView({ ...wide, scope });
      expect(layer.requests[0]?.fetch.signal.aborted).toBe(true);
      expect(layer.requests[1]?.scope).toEqual(scope);
      layer.pending[0]!.resolve({ state: 'ready', data: aggregated });
      await initial;
      expect(layer.state()).toEqual({ state: 'loading' });
      layer.pending[1]!.resolve({ state: 'ready', data: dense });
      await replacement;
      expect(layer.state()).toEqual({ state: 'ready', data: dense });
    });
  }

  test('clears an admitted layer on authority invalidation before Kernel denies the fresh request', async () => {
    const layer = createHarness();
    const initial = layer.setView(wide);
    layer.pending[0]!.resolve({ state: 'ready', data: aggregated });
    await initial;
    const revalidation = layer.invalidate();
    expect(layer.state()).toEqual({ state: 'loading' });
    expect(layer.requests[1]).toMatchObject(wide);
    layer.pending[1]!.resolve({ state: 'concealed' });
    await revalidation;
    expect(layer.state()).toEqual({ state: 'concealed' });
  });

  test('removes stale private data on a failed refresh and allows an explicit retry', async () => {
    const layer = createHarness();
    const initial = layer.setView(wide);
    layer.pending[0]!.resolve({ state: 'ready', data: aggregated });
    await initial;
    const revalidation = layer.invalidate();
    expect(layer.state()).toEqual({ state: 'loading' });
    layer.pending[1]!.reject(new Error('network failure'));
    await revalidation;
    expect(layer.state()).toEqual({ state: 'unavailable' });
    const retry = layer.invalidate();
    layer.pending[2]!.resolve({ state: 'ready', data: aggregated });
    await retry;
    expect(layer.state()).toEqual({ state: 'ready', data: aggregated });
  });

  test('deactivation and disposal clear the source and fence late private data', async () => {
    const layer = createHarness();
    const initial = layer.setView(wide);
    await layer.setView(null);
    expect(layer.state()).toEqual({ state: 'inactive' });
    expect(layer.requests[0]?.fetch.signal.aborted).toBe(true);
    layer.pending[0]!.resolve({ state: 'ready', data: dense });
    await initial;
    expect(layer.state()).toEqual({ state: 'inactive' });

    const replacement = layer.setView(wide);
    layer.dispose();
    expect(layer.state()).toEqual({ state: 'inactive' });
    expect(layer.requests[1]?.fetch.signal.aborted).toBe(true);
    layer.pending[1]!.resolve({ state: 'ready', data: dense });
    await replacement;
    await layer.setView(closer);
    await layer.invalidate();
    expect(layer.requests).toHaveLength(2);
    expect(layer.state()).toEqual({ state: 'inactive' });
  });
});
