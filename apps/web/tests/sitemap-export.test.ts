import { expect, test } from 'bun:test';
import { gunzipSync } from 'node:zlib';
import {
  exportSitemapFeedSegment,
  exportSitemaps,
  publishSitemapExport,
  sitemapR2Store,
  startDailySitemapExport,
  type SitemapExportFeed,
  type SitemapExportOptions,
  type SitemapObject,
  type SitemapRead,
  type SitemapStore,
  type SitemapStepRunner,
  type SitemapWriteCondition,
} from '../src/sitemap/export.ts';
import { sitemapIndexXml, type SitemapFamily } from '../src/sitemap/pack.ts';
import { cleanupSitemapExportSegment } from '../src/sitemap/workflow.ts';
import { sitemapResponse } from '../src/sitemap/serve.ts';

const origin = 'https://public.example';
const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const;
const startTime = Date.parse('2026-10-20T03:00:00.000Z');
const encoder = new TextEncoder();

type Stored = SitemapObject & { body: Uint8Array };

class MemoryStore implements SitemapStore {
  readonly objects = new Map<string, Stored>();
  readonly counts = { head: 0, get: 0, put: 0, list: 0, delete: 0 };
  readonly putKeys: string[] = [];
  time = startTime;

  async head(key: string): Promise<SitemapObject | null> {
    this.counts.head += 1;
    const object = this.objects.get(key);
    return object ? { etag: object.etag, uploaded: object.uploaded } : null;
  }

  async get(key: string, read?: SitemapRead): Promise<Uint8Array | null> {
    this.counts.get += 1;
    const object = this.objects.get(key);
    if (!object || (read?.etag && read.etag !== object.etag)) return null;
    if (read && object.body.length > read.maxBytes) throw new Error(`Oversized ${key}`);
    const range = read?.range;
    return range ? object.body.slice(range.offset, range.offset + range.length) : object.body.slice();
  }

  async put(key: string, value: string | Uint8Array, condition?: SitemapWriteCondition): Promise<SitemapObject | null> {
    this.counts.put += 1;
    this.putKeys.push(key);
    const previous = this.objects.get(key);
    if (condition?.ifMatch !== undefined && previous?.etag !== condition.ifMatch) return null;
    if (condition?.ifNoneMatch && previous) return null;
    const body = typeof value === 'string' ? encoder.encode(value) : new Uint8Array(value);
    const etag = await digest(body);
    const uploaded = new Date(this.time).toISOString();
    const stored = { etag, uploaded, body };
    this.objects.set(key, stored);
    return { etag, uploaded };
  }

  async list(prefix: string, cursor: string | null = null) {
    this.counts.list += 1;
    const keys = [...this.objects.keys()]
      .filter((key) => key.startsWith(prefix) && (cursor === null || key > cursor))
      .sort();
    const page = keys.slice(0, 1_000);
    return {
      objects: page.map((key) => ({
        key,
        etag: this.objects.get(key)!.etag,
        uploaded: this.objects.get(key)!.uploaded,
      })),
      cursor: keys.length > page.length ? page.at(-1)! : null,
    };
  }

  async delete(key: string): Promise<void> {
    this.counts.delete += 1;
    this.objects.delete(key);
  }

  text(key: string): string {
    const object = this.objects.get(key);
    if (!object) throw new Error(`missing ${key}`);
    return new TextDecoder().decode(object.body);
  }
}

class MemorySteps implements SitemapStepRunner {
  readonly calls: string[] = [];
  readonly attempts = new Map<string, number>();
  maxFamilies = 0;
  before?: (name: string) => Promise<void>;

  async do<T>(
    name: string,
    run: () => Promise<T>,
    retry: { limit: number; delay: (error: unknown, retry: number) => number },
  ): Promise<T> {
    this.calls.push(name);
    await this.before?.(name);
    for (let attempt = 0; ; attempt += 1) {
      this.attempts.set(name, (this.attempts.get(name) ?? 0) + 1);
      try {
        return await run();
      } catch (error) {
        if (attempt >= retry.limit) throw error;
        retry.delay(error, attempt + 1);
      }
    }
  }
}

function family(id: string, lastmod = '2026-10-19T00:00:00.000Z'): SitemapFamily {
  return {
    paths: Object.fromEntries(locales.map((locale) => [locale, `/subjects/${id}-${locale}`])) as SitemapFamily['paths'],
    lastmod,
  };
}

function pagesFeed(
  type: string,
  pages: readonly { items: string[]; next: string | null }[],
): SitemapExportFeed<string> & {
  cursors: (string | null)[];
} {
  const cursors: (string | null)[] = [];
  const byCursor = new Map<string | null, number>();
  let input: string | null = null;
  for (const [index, page] of pages.entries()) {
    byCursor.set(input, index);
    input = page.next;
  }
  return {
    type,
    cursors,
    async read(cursor) {
      cursors.push(cursor);
      const index = byCursor.get(cursor);
      if (index === undefined) throw new Error(`unexpected cursor ${cursor}`);
      return pages[index]!;
    },
    family: (id) => family(id),
  };
}

function options<Item>(store: MemoryStore, runner: MemorySteps, feeds: readonly SitemapExportFeed<Item>[], extra = {}) {
  return {
    runId: 'sitemaps-2026-10-20',
    origin,
    store,
    runner,
    feeds,
    now: () => new Date(store.time),
    ...extra,
  } satisfies SitemapExportOptions;
}

async function digest(bytes: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function listedPaths(xml: string): string[] {
  return [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]!);
}

async function listedFamilies(store: MemoryStore, type: string): Promise<string[]> {
  const paths = listedPaths(store.text('index.xml'));
  const keys = paths
    .map((path) => new URL(path).pathname)
    .filter((path) => path.startsWith(`/sitemap-${type}-`))
    .map((path) => `shards/${path.slice('/sitemap-'.length)}`);
  const found: string[] = [];
  for (const key of keys) {
    const body = await store.get(key);
    if (!body) throw new Error(`index listed missing ${key}`);
    const xml = gunzipSync(body).toString('utf8');
    for (const match of xml.matchAll(/<loc>https:\/\/public\.example\/en\/subjects\/([^<]+)-en<\/loc>/g)) {
      found.push(match[1]!);
    }
  }
  return found;
}

function subjectShard(index: number) {
  return {
    key: `shards/subjects-${index.toString(16).padStart(24, '0')}.xml.gz`,
    uploaded: new Date(startTime).toISOString(),
  };
}

test('an oversized provisional segment retains one excess key and can still restart', async () => {
  const store = new MemoryStore();
  const feed = pagesFeed('subjects', [{ items: [], next: null }]);
  const config = options(store, new MemorySteps(), [feed]);
  const part = `runs/${config.runId}/parts/subjects/0000.json`;
  const replay = {
    async do<T>(): Promise<T> {
      return {
        next: 'expired',
        files: Array.from({ length: 50_003 }, (_, index) => subjectShard(index)),
        previousIds: [],
        cursorRejected: false,
      } as T;
    },
  };
  expect(await exportSitemapFeedSegment(config.runId, feed, { ...config, runner: replay }, 0, 1)).toBe(false);
  expect(JSON.parse(store.text(part))).toHaveLength(50_001);
  const restarted = {
    ...feed,
    async read(cursor: string | null) {
      if (cursor === 'expired') throw Object.assign(new Error('expired cursor'), { status: 400 });
      return feed.read(cursor);
    },
  };
  expect(await exportSitemapFeedSegment(config.runId, restarted, config, 1)).toBe(true);
  expect(store.objects.has(part)).toBe(false);
  expect(store.text(`runs/${config.runId}/subjects.json`)).toBe('[]');
});

test('terminal assembly refuses excess parts before persisting or cleaning up the feed', async () => {
  const store = new MemoryStore();
  const feed = pagesFeed('subjects', [
    { items: [], next: 'resume' },
    { items: [], next: null },
  ]);
  const config = options(store, new MemorySteps(), [feed]);
  const base = `runs/${config.runId}`;
  const state = `${base}/state/subjects.json`;
  const part = `${base}/parts/subjects/0000.json`;
  await store.put(state, JSON.stringify({ segment: 1, cursor: 'resume', restarted: false }));
  await store.put(part, JSON.stringify(Array.from({ length: 50_001 }, (_, index) => subjectShard(index))));
  await expect(exportSitemapFeedSegment(config.runId, feed, config, 1)).rejects.toThrow(/50,?000/);
  expect(feed.cursors).toEqual(['resume']);
  expect(store.objects.has(`${base}/subjects.json`)).toBe(false);
  expect(store.objects.has(state)).toBe(true);
  expect(store.objects.has(part)).toBe(true);
});

test('an oversized union stops at the first excess key and keeps the previous index', async () => {
  const store = new MemoryStore();
  const indexSnapshot = await store.put('index.xml', 'prior');
  const subjects = Array.from({ length: 50_000 }, (_, index) => subjectShard(index));
  const first = { ...subjectShard(0), key: 'shards/agents-000000000000000000000000.xml.gz' };
  const agents = [first];
  Object.defineProperty(agents, 1, {
    get() {
      throw new Error('examined another key');
    },
  });
  await expect(
    publishSitemapExport({
      runId: 'oversize',
      origin,
      store,
      indexSnapshot,
      filesByFeed: new Map([
        ['subjects', subjects],
        ['agents', agents],
      ]),
      now: new Date(startTime),
    }),
  ).rejects.toThrow(/50,?000/);
  expect(store.counts.head).toBe(0);
  expect(store.putKeys).toEqual(['index.xml']);
  expect(store.text('index.xml')).toBe('prior');
});

test('replayed shard keys occupy one entry with the last upload time', async () => {
  const store = new MemoryStore();
  const file = subjectShard(1);
  await store.put(file.key, 'present');
  const prior = { ...file, uploaded: '2026-10-19T00:00:00.000Z' };
  const files = Array.from({ length: 50_000 }, () => prior);
  files.push(file);
  await publishSitemapExport({
    runId: 'repeat',
    origin,
    store,
    indexSnapshot: null,
    filesByFeed: new Map([['subjects', files]]),
    now: new Date(startTime),
  });
  expect(store.counts.head).toBe(1);
  expect(listedPaths(store.text('index.xml'))).toHaveLength(1);
  expect(store.text('index.xml')).toContain('<lastmod>2026-10-20T03:00:00Z</lastmod>');
});

test('an export reads short and empty pages from three feeds until next is null and publishes each family once', async () => {
  const store = new MemoryStore();
  const runner = new MemorySteps();
  const subjects = pagesFeed('subjects', [
    { items: ['subject-a'], next: 's1' },
    { items: [], next: 's2' },
    { items: ['subject-b'], next: null },
  ]);
  const agents = pagesFeed('agents', [
    { items: [], next: 'a1' },
    { items: ['agent-a'], next: null },
  ]);
  const boards = pagesFeed('boards', [{ items: ['board-a', 'board-b'], next: null }]);

  await exportSitemaps(options(store, runner, [subjects, agents, boards]));

  expect(subjects.cursors).toEqual([null, 's1', 's2']);
  expect(agents.cursors).toEqual([null, 'a1']);
  expect(boards.cursors).toEqual([null]);
  const indexPaths = listedPaths(store.text('index.xml')).map((path) => new URL(path).pathname);
  for (const type of ['subjects', 'agents', 'boards']) {
    const ownFiles = indexPaths.filter((path) => path.startsWith(`/sitemap-${type}-`));
    expect(ownFiles.length).toBeGreaterThan(0);
    expect(new Set(ownFiles).size).toBe(ownFiles.length);
    expect(await listedFamilies(store, type)).toEqual(
      type === 'subjects' ? ['subject-a', 'subject-b'] : type === 'agents' ? ['agent-a'] : ['board-a', 'board-b'],
    );
  }
});

test('the R2 store replaces an index from its HTTP ETag and refuses a stale replacement', async () => {
  let etag = '"first-index"';
  const uploaded = new Date(startTime);
  const bucket = {
    async head() {
      return { httpEtag: etag, uploaded };
    },
    async get(_key: string, options: R2GetOptions) {
      if (!(options.onlyIf instanceof Headers) || options.onlyIf.get('if-match') !== etag) return { httpEtag: etag };
      expect(options.range).toEqual({ offset: 2, length: 5 });
      return {
        httpEtag: etag,
        size: 5,
        range: { offset: 2, length: 3 },
        body: new ReadableStream(),
        arrayBuffer: async () => encoder.encode('end').buffer,
      };
    },
    async put(_key: string, _value: unknown, options: R2PutOptions) {
      if (!(options.onlyIf instanceof Headers) || options.onlyIf.get('if-match') !== etag) return null;
      etag = '"second-index"';
      return { httpEtag: etag, uploaded };
    },
  } as unknown as R2Bucket;
  const store = sitemapR2Store(bucket);
  const previous = await store.head('index.xml');

  expect(previous?.etag).toBe('"first-index"');
  const read = { etag: previous!.etag, maxBytes: 5, range: { offset: 2, length: 5 } };
  expect(await store.get('index.xml', read)).toEqual(encoder.encode('end'));
  expect(await store.put('index.xml', 'second', { ifMatch: previous!.etag })).toMatchObject({
    etag: '"second-index"',
  });
  expect(await store.put('index.xml', 'stale', { ifMatch: previous!.etag })).toBeNull();
  expect(await store.get('index.xml', read)).toBeNull();
  expect((await store.head('index.xml'))?.etag).toBe('"second-index"');
});

test('unchanged files keep their upload time, and changing one feed rewrites only that feed file', async () => {
  const store = new MemoryStore();
  const firstFeeds = [
    pagesFeed('subjects', [{ items: ['subject-a'], next: null }]),
    pagesFeed('agents', [{ items: ['agent-a'], next: null }]),
  ];
  await exportSitemaps(options(store, new MemorySteps(), firstFeeds));
  const before = new Map(
    [...store.objects].filter(([key]) => key.startsWith('shards/')).map(([key, object]) => [key, object.uploaded]),
  );
  const shardPuts = store.putKeys.filter((key) => key.startsWith('shards/')).length;

  store.time += 24 * 60 * 60 * 1000;
  await exportSitemaps(
    options(
      store,
      new MemorySteps(),
      [
        pagesFeed('subjects', [{ items: ['subject-a'], next: null }]),
        pagesFeed('agents', [{ items: ['agent-a'], next: null }]),
      ],
      { runId: 'day-two' },
    ),
  );
  expect(store.putKeys.filter((key) => key.startsWith('shards/')).length - shardPuts).toBe(0);
  for (const [key, uploaded] of before) expect(store.objects.get(key)?.uploaded).toBe(uploaded);

  const putsBeforeChange = store.putKeys.filter((key) => key.startsWith('shards/')).length;
  store.time += 24 * 60 * 60 * 1000;
  const changed = pagesFeed('agents', [{ items: ['agent-a'], next: null }]);
  changed.family = () => family('agent-a', '2026-10-22T00:00:00.000Z');
  await exportSitemaps(
    options(store, new MemorySteps(), [pagesFeed('subjects', [{ items: ['subject-a'], next: null }]), changed], {
      runId: 'day-three',
    }),
  );
  const changedShardPuts = store.putKeys.filter((key) => key.startsWith('shards/')).length - putsBeforeChange;
  expect(changedShardPuts).toBe(1);
  const current = listedPaths(store.text('index.xml')).map((path) => new URL(path).pathname);
  expect(current.filter((path) => path.startsWith('/sitemap-subjects-'))).toEqual(
    [...before.keys()]
      .filter((key) => key.startsWith('shards/subjects-'))
      .map((key) => `/sitemap-${key.slice('shards/'.length)}`),
  );
  expect(current.filter((path) => path.startsWith('/sitemap-agents-'))).toHaveLength(1);
});

test('a feed that fails after retries leaves the previous index and every file it lists untouched', async () => {
  const store = new MemoryStore();
  await exportSitemaps(options(store, new MemorySteps(), [pagesFeed('subjects', [{ items: ['old'], next: null }])]));
  const previousIndex = store.text('index.xml');
  const previousFiles = [...store.objects]
    .filter(([key]) => key.startsWith('shards/'))
    .map(([key, object]) => [key, new Uint8Array(object.body)] as const);

  const pages = Array.from({ length: 20 }, (_, index) => ({
    items: index === 0 ? ['new'] : [],
    next: `p${index + 1}`,
  }));
  const cursors: (string | null)[] = [];
  const failing: SitemapExportFeed<string> = {
    type: 'subjects',
    async read(cursor) {
      cursors.push(cursor);
      if (cursor === 'p20') throw Object.assign(new Error('upstream unavailable'), { status: 503 });
      const index = cursor === null ? 0 : Number(cursor.slice(1));
      return pages[index]!;
    },
    family: (id) => family(id),
  };
  store.time += 60_000;
  const runner = new MemorySteps();
  await expect(exportSitemaps(options(store, runner, [failing]))).rejects.toThrow(/upstream unavailable/);

  expect(runner.calls).toHaveLength(2);
  expect(runner.attempts.get(runner.calls[1]!)).toBe(6);
  expect(cursors.filter((cursor) => cursor === 'p20')).toHaveLength(6);
  expect(store.text('index.xml')).toBe(previousIndex);
  for (const [key, body] of previousFiles) expect(store.objects.get(key)?.body).toEqual(body);
});

test('a rejected cursor restarts that feed once, while a stalled feed and a second rejection fail', async () => {
  const store = new MemoryStore();
  let rejected = false;
  const restart: SitemapExportFeed<string> = {
    type: 'subjects',
    async read(cursor) {
      if (cursor === 'rejected' && !rejected) {
        rejected = true;
        throw Object.assign(new Error('cursor rejected'), { status: 400 });
      }
      if (cursor === null) return { items: ['subject-a'], next: rejected ? null : 'rejected' };
      throw new Error(`unexpected cursor ${cursor}`);
    },
    family: (id) => family(id),
  };
  await exportSitemaps(options(store, new MemorySteps(), [restart]));
  expect(await listedFamilies(store, 'subjects')).toEqual(['subject-a']);

  const stalled = pagesFeed('subjects', [
    { items: ['once'], next: 'repeat' },
    { items: ['once'], next: null },
  ]);
  await expect(exportSitemaps(options(new MemoryStore(), new MemorySteps(), [stalled]))).rejects.toThrow(
    /no progress/i,
  );

  let rejections = 0;
  const twice: SitemapExportFeed<string> = {
    type: 'subjects',
    async read(cursor) {
      if (cursor === null) return { items: ['subject-a'], next: rejections === 0 ? 'first' : 'second' };
      rejections += 1;
      throw Object.assign(new Error('cursor rejected'), { status: 400 });
    },
    family: (id) => family(id),
  };
  await expect(exportSitemaps(options(new MemoryStore(), new MemorySteps(), [twice]))).rejects.toThrow(
    /rejected.*twice|twice.*rejected/i,
  );
  expect(rejections).toBe(2);
});

test('daily starts use one UTC id, and an export with an older index ETag cannot replace a newer publication', async () => {
  const created: string[] = [];
  const workflow = {
    async create({ id }: { id: string }) {
      if (created.includes(id)) throw Object.assign(new Error('instance already exists'), { code: 409 });
      created.push(id);
    },
  };
  expect(await startDailySitemapExport(workflow, Date.parse('2026-10-20T03:00:00.000Z'))).toBe(true);
  expect(await startDailySitemapExport(workflow, Date.parse('2026-10-20T22:00:00.000Z'))).toBe(false);
  expect(created).toEqual(['sitemaps-2026-10-20']);

  const store = new MemoryStore();
  await exportSitemaps(
    options(store, new MemorySteps(), [pagesFeed('subjects', [{ items: ['initial'], next: null }])]),
  );
  const blocked = new MemorySteps();
  let entered!: () => void;
  let release!: () => void;
  const isEntered = new Promise<void>((resolve) => (entered = resolve));
  const gate = new Promise<void>((resolve) => (release = resolve));
  blocked.before = async () => {
    entered();
    await gate;
  };
  store.time += 60_000;
  const stale = exportSitemaps(
    options(store, blocked, [pagesFeed('subjects', [{ items: ['stale'], next: null }])], { runId: 'stale-run' }),
  );
  await isEntered;
  await exportSitemaps(
    options(store, new MemorySteps(), [pagesFeed('subjects', [{ items: ['newer'], next: null }])], {
      runId: 'manual-newer-run',
    }),
  );
  const newerIndex = store.text('index.xml');
  release();
  await expect(stale).rejects.toThrow(/stale|conditional|index/i);
  expect(store.text('index.xml')).toBe(newerIndex);
  expect(await listedFamilies(store, 'subjects')).toEqual(['newer']);
});

test('unlisted shard files are kept until seven days after their last published listing', async () => {
  const store = new MemoryStore();
  const run = async (runId: string, ids: string[]) => {
    await exportSitemaps(
      options(store, new MemorySteps(), [pagesFeed('subjects', [{ items: ids, next: null }])], { runId }),
    );
  };
  await run('day-zero', ['old', 'kept']);
  const oldFile = [...store.objects.keys()].find((key) => key.startsWith('shards/subjects-'))!;
  store.time += 6 * 24 * 60 * 60 * 1000;
  await run('day-six', ['kept']);
  expect(store.objects.has(oldFile)).toBe(true);
  store.time += 24 * 60 * 60 * 1000;
  await run('day-seven', ['kept']);
  expect(store.objects.has(oldFile)).toBe(false);
});

test('feed reads, R2 operations and bounded step batches grow linearly through 300,000 families', async () => {
  const metrics: { families: number; reads: number; r2: number; steps: number; held: number }[] = [];
  for (const size of [3_000, 30_000, 300_000]) {
    const store = new MemoryStore();
    const runner = new MemorySteps();
    let reads = 0;
    let packed = 0;
    const feed: SitemapExportFeed<number> = {
      type: 'subjects',
      async read(cursor) {
        reads += 1;
        const start = cursor === null ? 0 : Number(cursor);
        const end = Math.min(start + 1_000, size);
        return {
          items: Array.from({ length: end - start }, (_, offset) => start + offset),
          next: end < size ? String(end) : null,
        };
      },
      family: (id) => family(String(id)),
    };
    await exportSitemaps(
      options(store, runner, [feed], {
        runId: `growth-${size}`,
        pack: async (_origin: string, families: readonly SitemapFamily[]) => {
          runner.maxFamilies = Math.max(runner.maxFamilies, families.length);
          packed += 1;
          const digestValue = String(packed).padStart(24, '0');
          return [
            {
              digest: digestValue,
              families: families.length,
              urls: families.length * 8,
              bytes: families.length,
              gzip: new Uint8Array([packed & 255]),
            },
          ];
        },
      }),
    );
    metrics.push({
      families: size,
      reads,
      r2: store.counts.head + store.counts.get + store.counts.put + store.counts.list + store.counts.delete,
      steps: runner.calls.length,
      held: runner.maxFamilies,
    });
  }

  expect(metrics.map(({ families }) => families)).toEqual([3_000, 30_000, 300_000]);
  expect(metrics.map(({ reads }) => reads)).toEqual([3, 30, 300]);
  expect(metrics.map(({ steps }) => steps)).toEqual([2, 15, 150]);
  expect(metrics.every(({ held }) => held <= 3_000)).toBe(true);
  for (const field of ['reads', 'steps'] as const) {
    const firstRatio = metrics[1]![field] / metrics[0]![field];
    const secondRatio = metrics[2]![field] / metrics[1]![field];
    expect(firstRatio).toBeGreaterThanOrEqual(7);
    expect(firstRatio).toBeLessThanOrEqual(12);
    expect(secondRatio).toBeGreaterThanOrEqual(7);
    expect(secondRatio).toBeLessThanOrEqual(12);
  }
  const firstR2Growth = metrics[1]!.r2 - metrics[0]!.r2;
  const secondR2Growth = metrics[2]!.r2 - metrics[1]!.r2;
  expect(secondR2Growth / firstR2Growth).toBeGreaterThanOrEqual(7);
  expect(secondR2Growth / firstR2Growth).toBeLessThanOrEqual(12);
});

test('cleanup streams bounded R2 listing pages and HEAD errors remain bodyless while failed export preserves old inventory', async () => {
  const store = new MemoryStore();
  const old = `shards/subjects-${'1'.repeat(24)}.xml.gz`;
  const recent = `shards/subjects-${'2'.repeat(24)}.xml.gz`;
  const current = `shards/subjects-${'3'.repeat(24)}.xml.gz`;
  const ancient = store.time - 10 * 24 * 60 * 60 * 1_000;
  store.time = ancient;
  for (const key of [old, recent, current]) await store.put(key, 'shard');
  const retain = async (runId: string, key: string, time: number) => {
    const inventory = await store.put(
      `runs/${runId}/index.xml`,
      sitemapIndexXml(origin, [
        { path: `/sitemap-${key.slice('shards/'.length)}`, lastmod: new Date(ancient).toISOString() },
      ]),
    );
    await store.put(
      `runs/${runId}/published.json`,
      JSON.stringify({ publishedAt: new Date(time).toISOString(), indexEtag: inventory!.etag }),
    );
  };
  await retain('expired', old, ancient);
  // These objects put retained markers beyond the first native history page, in an unfinished old run.
  for (let index = 0; index < 1_001; index += 1)
    await store.put(`runs/partial/parts/${String(index).padStart(4, '0')}`, 'part');
  store.time = startTime;
  // Even a delayed run whose original event is old has just published this inventory.
  await retain('recent', recent, ancient);
  await publishSitemapExport({
    runId: 'current',
    origin,
    store,
    indexSnapshot: null,
    filesByFeed: new Map([['subjects', [{ key: current, uploaded: new Date(ancient).toISOString() }]]]),
    now: new Date(store.time),
  });
  const index = store.text('index.xml');
  const listings: { prefix: string; cursor?: string; limit: number }[] = [];
  const bucket = {
    async list(input: { prefix: string; cursor?: string; limit: number }) {
      listings.push(input);
      const page = await store.list(input.prefix, input.cursor);
      return {
        objects: page.objects.map((object) => ({
          ...object,
          httpEtag: object.etag,
          uploaded: new Date(object.uploaded),
        })),
        truncated: page.cursor !== null,
        ...(page.cursor === null ? {} : { cursor: page.cursor }),
      };
    },
  } as unknown as R2Bucket;
  const native = sitemapR2Store(bucket);
  const paged: SitemapStore = {
    head: (key) => store.head(key),
    get: (key, read) => store.get(key, read),
    put: (key, value, condition) => store.put(key, value, condition),
    delete: (key) => store.delete(key),
    list: (prefix, cursor) => native.list(prefix, cursor),
  };
  const steps: SitemapStepRunner = {
    async do(_name, run) {
      const before = { lists: listings.length, deletes: store.counts.delete, puts: store.counts.put };
      const value = await run();
      expect(listings.length - before.lists).toBeLessThanOrEqual(1);
      expect(store.counts.delete - before.deletes).toBeLessThanOrEqual(100);
      expect(store.counts.put - before.puts).toBeLessThanOrEqual(100);
      return value;
    },
  };
  let segment = 0;
  while (!(await cleanupSitemapExportSegment(paged, steps, 'current', new Date(store.time), segment, 7))) segment += 1;
  expect(segment).toBeGreaterThan(0);
  expect(listings.every((page) => page.limit === 1_000)).toBe(true);
  expect(listings.some((page) => page.prefix === 'runs/' && page.cursor !== undefined)).toBe(true);
  expect(store.objects.has(old)).toBe(false);
  expect(store.objects.has(recent)).toBe(true);
  expect(store.objects.has(current)).toBe(true);
  expect([...store.objects.keys()].some((key) => key.startsWith('runs/partial/'))).toBe(false);
  expect(store.text('index.xml')).toBe(index);
  expect(store.objects.has('runs/recent/published.json')).toBe(true);
  expect([...store.objects.keys()].some((key) => key.startsWith('runs/current/cleanup/'))).toBe(false);
  const beforeFailure = [...store.objects].map(([key, object]) => [key, new Uint8Array(object.body)] as const);
  await expect(
    exportSitemaps(
      options(
        store,
        new MemorySteps(),
        [
          {
            type: 'subjects',
            read: async () => {
              throw new Error('feed failed');
            },
            family,
          },
        ],
        { runId: 'failed' },
      ),
    ),
  ).rejects.toThrow('feed failed');
  for (const [key, body] of beforeFailure) expect(store.objects.get(key)?.body).toEqual(body);
  const missingBucket = { get: async () => null } as unknown as R2Bucket;
  for (const path of ['/sitemap.xml', `/sitemap-subjects-${'4'.repeat(24)}.xml.gz`, '/sitemap-malformed.xml.gz']) {
    const response = (await sitemapResponse(new Request(`${origin}${path}`, { method: 'HEAD' }), {
      SITEMAPS: missingBucket,
    }))!;
    expect(response.status).toBe(path === '/sitemap.xml' ? 503 : 404);
    expect(response.body).toBeNull();
  }
});

test('cleanup keeps an unfinished run with a newer object on a later page and stops before sweeping a newer index', async () => {
  const store = new MemoryStore();
  store.time -= 10 * 24 * 60 * 60 * 1_000;
  for (let index = 0; index < 1_001; index += 1)
    await store.put(`runs/pending/${String(index).padStart(4, '0')}`, 'part');
  const shard = `shards/subjects-${'5'.repeat(24)}.xml.gz`;
  await store.put(shard, 'old shard');
  store.time = startTime;
  await store.put('runs/pending/z-new', 'new part');
  const live = `shards/subjects-${'7'.repeat(24)}.xml.gz`;
  store.time -= 10 * 24 * 60 * 60 * 1_000;
  await store.put(live, 'current shard');
  store.time = startTime;
  await store.put(
    'index.xml',
    sitemapIndexXml(origin, [
      {
        path: `/sitemap-subjects-${'7'.repeat(24)}.xml.gz`,
        lastmod: new Date(store.time).toISOString(),
      },
    ]),
  );
  const runner: SitemapStepRunner = { do: (_name, run) => run() };
  let segment = 0;
  while (!(await cleanupSitemapExportSegment(store, runner, 'cleanup', new Date(store.time), segment, 5))) segment += 1;
  expect([...store.objects.keys()].filter((key) => key.startsWith('runs/pending/'))).toHaveLength(1_002);
  expect(store.objects.has(live)).toBe(true);
  store.time -= 10 * 24 * 60 * 60 * 1_000;
  await store.put(shard, 'still old shard');
  store.time = startTime;
  let changed = false;
  const newer: SitemapStepRunner = {
    async do(_name, run) {
      const result = await run();
      if (!changed && typeof result === 'object' && result !== null && 'phase' in result && result.phase === 'shards') {
        changed = true;
        await store.put('index.xml', 'newer index');
      }
      return result;
    },
  };
  await cleanupSitemapExportSegment(store, newer, 'next-cleanup', new Date(store.time), 0);
  expect(changed).toBe(true);
  expect(store.objects.has(shard)).toBe(true);
  expect(store.text('index.xml')).toBe('newer index');
});

test('publication recovers its staged run after an uncertain conditional index write', async () => {
  const store = new MemoryStore();
  const key = `shards/subjects-${'6'.repeat(24)}.xml.gz`;
  await store.put(key, 'shard');
  const files = [{ key, uploaded: new Date(store.time).toISOString() }];
  await store.put('runs/recovered/subjects.json', JSON.stringify(files));
  const put = store.put.bind(store);
  store.put = async (key, value, condition) => {
    const result = await put(key, value, condition);
    if (key === 'index.xml' && result) throw new Error('response lost after publication');
    return result;
  };
  const replay = () =>
    publishSitemapExport({
      runId: 'recovered',
      origin,
      store,
      indexSnapshot: null,
      filesByFeed: new Map([['subjects', files]]),
      now: new Date(store.time),
    });
  await replay();
  expect(store.objects.has('runs/recovered/published.json')).toBe(true);
  expect(listedPaths(store.text('index.xml'))).toEqual([`${origin}/sitemap-subjects-${'6'.repeat(24)}.xml.gz`]);
  // Replaying a successful publication with its original snapshot recovers by the stored index contents.
  await replay();
  expect(store.objects.has(key)).toBe(true);
  const marker = store.text('runs/recovered/published.json');
  await put('index.xml', 'newer index');
  await expect(replay()).rejects.toThrow(/conditional/);
  expect(store.text('index.xml')).toBe('newer index');
  expect(store.text('runs/recovered/published.json')).toBe(marker);
});

test('publication resumes at the missing last shard, then retention seeks through both pinned inventories', async () => {
  const store = new MemoryStore();
  const files = Array.from({ length: 501 }, (_, index) => subjectShard(index));
  store.time -= 10 * 86_400_000;
  for (const file of files.slice(0, -1)) await store.put(file.key, 'old');
  const obsolete = subjectShard(900).key;
  await store.put(obsolete, 'obsolete');
  store.time = startTime;
  const manifest = await store.put('runs/window/subjects.json', JSON.stringify(files));
  const completed = new Map<string, unknown>();
  const runner: SitemapStepRunner = {
    async do<T>(name: string, run: () => Promise<T>) {
      if (completed.has(name)) return completed.get(name) as T;
      const before = store.counts.head;
      const value = await run();
      expect(store.counts.head - before).toBeLessThanOrEqual(100);
      expect(JSON.stringify(value).length).toBeLessThan(128);
      completed.set(name, value);
      return value;
    },
  };
  const publish = () =>
    publishSitemapExport({
      runId: 'window',
      origin,
      store,
      runner,
      now: new Date(startTime),
      indexSnapshot: null,
      manifests: [{ type: 'subjects', etag: manifest!.etag }],
    });
  const last = files.at(-1)!.key;
  await expect(publish()).rejects.toThrow(last);
  expect(store.objects.has('index.xml')).toBe(false);
  expect(store.objects.has('runs/window/published.json')).toBe(false);
  expect(store.counts.head).toBe(files.length);
  await store.put(last, 'restored');
  await publish();
  expect(store.counts.head - files.length).toBeLessThanOrEqual(100);
  const index = store.text('index.xml');
  expect(listedPaths(index)).toHaveLength(files.length);

  const get = store.get.bind(store);
  const bytes = new Map<string, number>();
  store.get = async (key, read) => {
    const body = await get(key, read);
    if (key.endsWith('index.xml')) {
      expect(read?.etag).toBe(store.objects.get(key)!.etag);
      expect(read?.range?.length).toBeLessThanOrEqual(24_577);
      bytes.set(key, (bytes.get(key) ?? 0) + body!.length);
    }
    return body;
  };
  const direct: SitemapStepRunner = { do: (_name, run) => run() };
  let segment = 0;
  while (!(await cleanupSitemapExportSegment(store, direct, 'window', new Date(startTime), segment, 3))) segment++;
  for (const key of ['index.xml', 'runs/window/index.xml']) {
    expect(bytes.get(key)).toBeGreaterThanOrEqual(index.length);
    expect(bytes.get(key)).toBeLessThan(2 * index.length);
  }
  expect(store.objects.has(obsolete)).toBe(false);
  for (const file of files) expect(store.objects.has(file.key)).toBe(true);
});

test('a malformed or replaced inventory after a valid prefix stops cleanup before deletion', async () => {
  const entries = Array.from({ length: 120 }, (_, index) => ({
    path: '/sitemap-' + subjectShard(index).key.slice('shards/'.length),
    lastmod: new Date(startTime).toISOString(),
  }));
  // A long host splits an entry at the byte boundary before 100 marks.
  const xml = sitemapIndexXml(`https://${'section.'.repeat(19)}example`, entries);
  for (const change of ['replace', 'truncated', 'extra'] as const) {
    const store = new MemoryStore();
    store.time -= 10 * 86_400_000;
    await store.put(subjectShard(119).key, 'old');
    store.time = startTime;
    await store.put('index.xml', sitemapIndexXml(origin, entries.slice(0, 1)));
    const key = 'runs/recent/index.xml';
    const saved = await store.put(
      key,
      change === 'truncated' ? xml.slice(0, -1) : change === 'extra' ? xml + 'x' : xml,
    );
    await store.put(
      'runs/recent/published.json',
      JSON.stringify({
        publishedAt: new Date(startTime).toISOString(),
        indexEtag: saved!.etag,
      }),
    );
    const get = store.get.bind(store);
    store.get = async (name, read) => {
      const body = await get(name, read);
      if (name === key && read?.range?.offset === 0 && change === 'replace')
        await store.put(key, sitemapIndexXml(origin, entries.slice(0, -1)));
      return body;
    };
    await expect(
      cleanupSitemapExportSegment(store, { do: (_name, run) => run() }, 'cleanup', new Date(startTime), 0),
    ).rejects.toThrow(/inventory/);
    expect(store.counts.delete).toBe(0);
  }
});
