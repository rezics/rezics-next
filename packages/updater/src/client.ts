import {
  channels,
  compare,
  day,
  maxBytes,
  origin,
  path,
  verifyIndex,
  type Envelope,
  type Index,
  type Product,
  type Track,
} from './index';

type Snapshot = {
  revision: number;
  next: number;
  cached?: Envelope;
  skip?: string;
  defer?: { version: string; until: number };
};
export type Preferences = { channel?: Track; tracks?: Partial<Record<Track, Snapshot>> };
export type Store = {
  read: (key: string) => Promise<Preferences | undefined>;
  write: (key: string, value: Preferences) => Promise<void>;
};
export type Target = {
  product: Product;
  version: string;
  store: Store;
  platform: () => Promise<string>;
  open: (url: string) => Promise<unknown>;
};
export const local: Store = {
  async read(key) {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined;
  },
  async write(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  },
};
export async function download(product: Product, channel: Track): Promise<Envelope> {
  const response = await fetch(origin + path(product, channel), {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok || Number(response.headers.get('content-length')) > maxBytes)
    throw Error('Update service is unavailable');
  return response.json();
}
export async function current(product: Product, channel: Track) {
  return verifyIndex(await download(product, channel), product, channel);
}
export const keyFor = (product: Product) => 'rezics.updates.v1.' + product;
const chosen = (prefs: Preferences) => (prefs.channel && channels.includes(prefs.channel) ? prefs.channel : 'stable');
export async function preferred({ product, store }: Target) {
  return chosen((await store.read(keyFor(product))) ?? {});
}

type Action = 'background' | 'manual' | 'prompt';
export function shouldPrompt(status: Snapshot, version: string, now: number) {
  return status.skip !== version && !(status.defer?.version === version && status.defer.until > now);
}
export function compatible(index: Index, platform: string) {
  return (
    index.release?.assets.some((asset) => asset.platform === platform || asset.platform.startsWith(platform + '-')) ??
    false
  );
}

// Serialize tabs, window reopen and a waking extension worker on the same origin.
async function update<T>(
  target: Target,
  run: (prefs: Preferences) => Promise<{ changed: boolean; value: T; failed?: boolean }>,
) {
  const key = keyFor(target.product);
  const work = async () => {
    const prefs = (await target.store.read(key)) ?? {};
    const output = await run(prefs);
    if (output.changed) await target.store.write(key, prefs);
    if (output.failed) throw Error('Update check failed');
    return output.value;
  };
  return navigator.locks ? navigator.locks.request(key, work) : work();
}

export async function choose(target: Target, channel: Track) {
  await update(target, async (prefs) => {
    prefs.channel = channel;
    return { changed: true, value: undefined };
  });
}

export async function postpone(target: Target, index: Index, skip: boolean) {
  if (!index.release) return;
  const version = index.release.version;
  await update(target, async (prefs) => {
    const state = prefs.tracks?.[index.channel];
    if (
      state &&
      (state.revision === index.revision ||
        (state.cached && JSON.parse(state.cached.payload).release?.version === version))
    ) {
      if (skip) state.skip = version;
      state.defer = { version, until: Date.now() + day };
      return { changed: true, value: undefined };
    }
    return { changed: false, value: undefined };
  });
}

export async function check(target: Target, action: Action, ready = () => true) {
  return update<Index | undefined>(target, async (prefs) => {
    const { product, version } = target;
    const channel = chosen(prefs);
    const state = ((prefs.tracks ??= {})[channel] ??= { revision: 0, next: 0 });
    const now = Date.now();
    const due = action === 'manual' || state.next <= now || state.next > now + day;
    const quiet = { value: undefined, changed: due };
    if (!due && (action === 'background' || !state.cached)) return quiet;
    let index: Index;
    try {
      const envelope = due ? await download(product, channel) : state.cached!;
      index = await verifyIndex(envelope, product, channel);
      if (
        index.revision < state.revision ||
        (state.cached && index.revision === state.revision && envelope.payload !== state.cached.payload)
      )
        throw Error('Replayed update');
      if (due) {
        state.cached = envelope;
        state.revision = index.revision;
        state.next = Math.min(now + day / 4, index.expires);
      }
    } catch {
      state.next = now + 15 * 60000;
      delete state.cached;
      return { changed: true, failed: true, value: undefined };
    }
    if (action === 'manual') return { value: index, changed: true };
    if (
      action === 'background' ||
      !index.release ||
      compare(index.release.version, version) <= 0 ||
      !shouldPrompt(state, index.release.version, now) ||
      !compatible(index, await target.platform()) ||
      !ready()
    )
      return quiet;
    // Reserve this reminder before another window can display the same release.
    state.defer = { version: index.release.version, until: Date.now() + day };
    return { value: index, changed: true };
  });
}
