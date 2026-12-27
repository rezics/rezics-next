const MAX_DEFINITION_ENTRIES = 16;
const MAX_DEFINITION_REQUESTS = 16;
const MAX_RELEASE_ENTRIES = 16;

const storedAtHeader = 'x-rezics-definition-stored-at';

export type DisplayDefinitionCachePorts = {
  fetch(request: Request): Promise<Response>;
  cache(): Cache | undefined;
  now(): number;
  retainImmutableWrite?(write: Promise<void>): void | Promise<void>;
};

export type DisplayDefinitionCache = {
  read<T>(url: string, ttl: number | undefined, parse: (value: unknown) => T, revalidate?: boolean): Promise<T>;
  readRelease<T>(origin: string, digest: string, load: () => Promise<T>): Promise<T>;
};

/** Creates an anonymous display cache whose network, cache storage, and clock are supplied by its adapter. */
export function createDisplayDefinitionCache(ports: DisplayDefinitionCachePorts): DisplayDefinitionCache {
  const definitions = new Map<string, { storedAt: number; value: unknown }>();
  const requests = new Map<string, { result: Promise<unknown>; revalidate: boolean }>();
  let retainedWrites = 0;
  const releases = new Map<string, Promise<unknown>>();

  function remember<T>(map: Map<string, T>, key: string, value: T, limit: number): void {
    map.delete(key);
    map.set(key, value);
    if (map.size > limit) {
      const oldest = map.keys().next();
      if (!oldest.done) map.delete(oldest.value);
    }
  }

  function releaseKey(origin: string, digest: string): string {
    return `${new URL(origin).origin}\u0000${digest}`;
  }

  async function deleteCached(cache: Cache, request: Request): Promise<void> {
    try {
      await cache.delete(request);
    } catch {
      // Cache API storage is an optional acceleration; the validated native read remains usable.
    }
  }

  async function fetchAndValidate<T>(
    url: string,
    ttl: number | undefined,
    parse: (value: unknown) => T,
    revalidate: boolean,
  ): Promise<T> {
    const request = new Request(url, { method: 'GET' });
    const cache = ports.cache();

    if (cache && revalidate) {
      await deleteCached(cache, request);
    } else if (cache) {
      let cached: Response | undefined;
      try {
        cached = (await cache.match(request)) ?? undefined;
      } catch {
        // Continue with memory or the native endpoint when Cache API reads are unavailable.
      }

      if (cached) {
        const storedAt = Number(cached.headers.get(storedAtHeader));
        const fresh = ttl === undefined || (Number.isFinite(storedAt) && ports.now() - storedAt < ttl);
        if (!fresh) {
          await deleteCached(cache, request);
        } else {
          try {
            const value = parse(await cached.json());
            const at = Number.isFinite(storedAt) ? storedAt : ports.now();
            remember(definitions, url, { storedAt: at, value }, MAX_DEFINITION_ENTRIES);
            return value;
          } catch {
            await deleteCached(cache, request);
          }
        }
      }
    }

    const response = await ports.fetch(request);
    if (!response.ok) throw new Error('Definitions read failed');
    const raw = await response.json();
    const value = parse(raw);
    const storedAt = ports.now();
    remember(definitions, url, { storedAt, value }, MAX_DEFINITION_ENTRIES);

    if (cache && (ttl !== undefined || retainedWrites < MAX_DEFINITION_REQUESTS)) {
      const headers = new Headers({
        'content-type': 'application/json',
        'cache-control': ttl === undefined ? 'public, max-age=31536000, immutable' : 'public, max-age=60',
        [storedAtHeader]: String(storedAt),
      });
      try {
        const write = cache.put(request, new Response(JSON.stringify(raw), { headers }));
        if (ttl === undefined && ports.retainImmutableWrite) {
          // The release URL is content-addressed. A mutable pointer must finish its write before refresh.
          retainedWrites++;
          const settled = write.catch(() => undefined).finally(() => retainedWrites--);
          try {
            await ports.retainImmutableWrite(settled);
          } catch {
            await settled;
          }
        } else {
          await write;
        }
      } catch {
        // Keep the validated bounded in-memory value when Cache API writes are unavailable.
      }
    }

    return value;
  }

  async function read<T>(
    url: string,
    ttl: number | undefined,
    parse: (value: unknown) => T,
    revalidate = false,
  ): Promise<T> {
    const pending = requests.get(url);
    if (pending) {
      if (!revalidate || pending.revalidate) return pending.result as Promise<T>;
      // A read started before a rejection may still publish the rejected pointer.
      await pending.result.catch(() => undefined);
      return read(url, ttl, parse, true);
    }
    if (revalidate) definitions.delete(url);
    const remembered = definitions.get(url);
    if (remembered) {
      if (ttl === undefined || ports.now() - remembered.storedAt < ttl) {
        remember(definitions, url, remembered, MAX_DEFINITION_ENTRIES);
        return remembered.value as T;
      }
      definitions.delete(url);
    }

    if (requests.size >= MAX_DEFINITION_REQUESTS) {
      await Promise.race([...requests.values()].map(({ result }) => result.catch(() => undefined)));
      return read(url, ttl, parse, revalidate);
    }

    const result = fetchAndValidate(url, ttl, parse, revalidate);
    requests.set(url, { result, revalidate });
    try {
      return await result;
    } finally {
      requests.delete(url);
    }
  }

  function readRelease<T>(origin: string, digest: string, load: () => Promise<T>): Promise<T> {
    const key = releaseKey(origin, digest);
    const remembered = releases.get(key);
    if (remembered) {
      remember(releases, key, remembered, MAX_RELEASE_ENTRIES);
      return remembered as Promise<T>;
    }

    const request = Promise.resolve().then(load);
    remember(releases, key, request, MAX_RELEASE_ENTRIES);
    void request.then(
      () => undefined,
      () => {
        if (releases.get(key) === request) releases.delete(key);
      },
    );
    return request;
  }

  return { read, readRelease };
}
