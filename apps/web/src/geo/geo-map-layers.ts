export type GeoMapLayerScope = Readonly<{
  viewerKey: string;
  localityKey: string;
  accessRevision: string | number;
}>;

export type GeoMapLayerView<Window> = Readonly<{
  scope: GeoMapLayerScope;
  windowKey: string;
  window: Window;
}>;

export type GeoMapLayerRead<Window> = GeoMapLayerView<Window> &
  Readonly<{ fetch: Readonly<{ signal: AbortSignal; cache: 'no-store'; redirect: 'manual' }> }>;

export type GeoMapLayerResult<Data> =
  | Readonly<{ state: 'ready'; data: Data }>
  | Readonly<{ state: 'concealed' | 'unavailable' }>;

export type GeoMapLayerState<Data> = GeoMapLayerResult<Data> | Readonly<{ state: 'inactive' | 'loading' }>;

function sameView<Window>(previous: GeoMapLayerView<Window> | null, next: GeoMapLayerView<Window> | null) {
  return (
    previous === next ||
    (previous !== null &&
      next !== null &&
      previous.scope.viewerKey === next.scope.viewerKey &&
      previous.scope.localityKey === next.scope.localityKey &&
      previous.scope.accessRevision === next.scope.accessRevision &&
      previous.windowKey === next.windowKey)
  );
}

/**
 * Scope keys identify the active read. The loader obtains current Kernel authorization on every request.
 * The window key covers the complete query, including zoom and filters. Input views are immutable.
 * Clear the displayed dynamic source synchronously on each state without data.
 */
export function createGeoMapLayers<Window, Data>(options: {
  load: (request: GeoMapLayerRead<Window>) => Promise<GeoMapLayerResult<Data>>;
  onChange: (state: GeoMapLayerState<Data>) => void;
}) {
  let view: GeoMapLayerView<Window> | null = null;
  let current: AbortController | undefined;
  let disposed = false;

  async function read(next: GeoMapLayerView<Window>, signal: AbortSignal) {
    if (signal.aborted) return;
    let result: GeoMapLayerResult<Data>;
    try {
      result = await options.load({ ...next, fetch: { signal, cache: 'no-store', redirect: 'manual' } });
    } catch {
      result = { state: 'unavailable' };
    }
    if (!signal.aborted) options.onChange(result);
  }

  async function replace(next: GeoMapLayerView<Window> | null) {
    const previous = current;
    const request = new AbortController();
    current = request;
    view = next;
    previous?.abort();
    if (request.signal.aborted) return;
    options.onChange({ state: next === null ? 'inactive' : 'loading' });
    if (next !== null) await read(next, request.signal);
  }

  return {
    async setView(next: GeoMapLayerView<Window> | null) {
      if (!disposed && !sameView(view, next)) await replace(next);
    },
    async invalidate() {
      if (!disposed && view !== null) await replace(view);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const previous = current;
      current = undefined;
      view = null;
      previous?.abort();
      options.onChange({ state: 'inactive' });
    },
  };
}
