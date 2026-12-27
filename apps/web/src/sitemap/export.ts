import { cleanupSitemapExportSegment } from './workflow.ts';
import {
  maxBytes,
  maxIndexEntries,
  packShards,
  sitemapIndexXml,
  type SitemapFamily,
  type SitemapShard,
} from './pack.ts';
import { readIndexPage, type IndexPosition } from './inventory.ts';

export type SitemapExportFeed<Item> = {
  type: string;
  read(cursor: string | null): Promise<{ items: Item[]; next: string | null }>;
  family(item: Item): SitemapFamily | null;
  key?(item: Item): string;
};

export type SitemapObject = { key?: string; etag: string; uploaded: string };
export type SitemapObjectPage = { objects: SitemapObject[]; cursor: string | null };
export type SitemapWriteCondition = { ifMatch?: string; ifNoneMatch?: boolean };
export type SitemapRead = { maxBytes: number; etag?: string; range?: { offset: number; length: number } };

export interface SitemapStore {
  head(key: string): Promise<SitemapObject | null>;
  get(key: string, read?: SitemapRead): Promise<Uint8Array | null>;
  put(key: string, value: string | Uint8Array, condition?: SitemapWriteCondition): Promise<SitemapObject | null>;
  /** One lexicographically ordered native page, at most 1,000 objects; null ends the listing. */
  list(prefix: string, cursor?: string | null): Promise<SitemapObjectPage>;
  delete(key: string): Promise<void>;
}

/** Adapts R2's conditional writes and paged listings to the export's small store contract. */
export function sitemapR2Store(bucket: R2Bucket): SitemapStore {
  const object = (key: string, etag: string, uploaded: Date): SitemapObject => ({
    key,
    etag,
    uploaded: uploaded.toISOString(),
  });
  return {
    async head(key) {
      const value = await bucket.head(key);
      return value ? object(key, value.httpEtag, value.uploaded) : null;
    },
    async get(key, read) {
      const range = read?.range;
      const value = await bucket.get(key, {
        ...(range ? { range } : {}),
        ...(read?.etag ? { onlyIf: new Headers({ 'if-match': read.etag }) } : {}),
      });
      if (!value || !('body' in value)) return null;
      const expected = range ? Math.min(range.length, value.size - range.offset) : value.size;
      const part = value.range;
      const wrongRange =
        range &&
        (part
          ? 'suffix' in part ||
            (part.offset ?? 0) !== range.offset ||
            (part.length !== undefined && part.length !== expected && part.length !== range.length)
          : expected !== value.size);
      if (
        value.size > (read?.maxBytes ?? maxBytes) ||
        (read?.etag !== undefined && read.etag !== value.httpEtag) ||
        wrongRange
      ) {
        await value.body.cancel();
        throw new Error(`Invalid sitemap object or range ${key}`);
      }
      const bytes = new Uint8Array(await value.arrayBuffer());
      if (bytes.length !== expected) throw new Error(`Incomplete sitemap read ${key}`);
      return bytes;
    },
    async put(key, value, condition) {
      // Snapshots carry the quoted HTTP ETag, which the binding accepts through conditional headers.
      const onlyIf = condition?.ifMatch
        ? new Headers({ 'if-match': condition.ifMatch })
        : condition?.ifNoneMatch
          ? { etagDoesNotMatch: '*' }
          : undefined;
      const stored = await bucket.put(key, value, {
        ...(onlyIf ? { onlyIf } : {}),
        httpMetadata: {
          contentType: key.endsWith('.xml')
            ? 'application/xml; charset=utf-8'
            : key.endsWith('.xml.gz')
              ? 'application/gzip'
              : 'application/json; charset=utf-8',
        },
      });
      return stored ? object(key, stored.httpEtag, stored.uploaded) : null;
    },
    async list(prefix, cursor) {
      const page = await bucket.list({ prefix, limit: 1_000, ...(cursor ? { cursor } : {}) });
      return {
        objects: page.objects.map((value) => object(value.key, value.httpEtag, value.uploaded)),
        cursor: page.truncated ? page.cursor : null,
      };
    },
    async delete(key) {
      await bucket.delete(key);
    },
  };
}

async function* listedObjects(store: SitemapStore, prefix: string): AsyncGenerator<SitemapObject> {
  let cursor: string | null = null;
  do {
    const page = await store.list(prefix, cursor);
    yield* page.objects;
    cursor = page.cursor;
  } while (cursor !== null);
}

export type SitemapRetryPolicy = {
  limit: number;
  delay(error: unknown, retry: number): number;
  shouldRetry(error: unknown): boolean;
};

export interface SitemapStepRunner {
  do<T>(name: string, run: () => Promise<T>, retry: SitemapRetryPolicy): Promise<T>;
}

export type SitemapExportOptions<Item = unknown> = {
  runId: string;
  origin: string;
  store: SitemapStore;
  runner: SitemapStepRunner;
  feeds: readonly SitemapExportFeed<Item>[];
  now?: () => Date;
  log?: (record: { message: 'sitemap export failed'; feed: string; step: string; error: unknown }) => void;
  pack?: (origin: string, families: readonly SitemapFamily[]) => Promise<SitemapShard[]>;
};

export type SitemapWorkflowStarter = {
  create(options: { id: string; params?: Record<string, unknown> }): Promise<unknown>;
};

export type SitemapWorkflowBinding = SitemapWorkflowStarter & {
  get(id: string): Promise<{ status(): Promise<{ status: string; error?: { message?: string } }> }>;
};

export type SitemapExportFile = { key: string; uploaded: string };
type ExportFile = SitemapExportFile;
type PageBatch = {
  next: string | null;
  files: ExportFile[];
  lastKey: string | undefined;
  previousIds: string[];
  cursorRejected: boolean;
};

const indexKey = 'index.xml';
const defaultPack = packShards;
const batchFamilyLimit = 2_000;
const packFamilyLimit = 3_000;
const batchRequestLimit = 20;
const retryLimit = 5;
const retryBaseMs = 10_000;
const fileName = /^shards\/([a-z]+)-([0-9a-f]{24})\.xml\.gz$/;

class NoProgressError extends Error {
  constructor(feed: string) {
    super(`Feed ${feed} made no progress in item order`);
    this.name = 'NoProgressError';
  }
}

class CursorRestartError extends Error {
  constructor(feed: string) {
    super(`Feed ${feed} rejected its cursor twice`);
    this.name = 'CursorRestartError';
  }
}

class StaleIndexError extends Error {
  constructor() {
    super('Sitemap export could not conditionally replace a newer index');
    this.name = 'StaleIndexError';
  }
}

function record(error: unknown): Record<string, unknown> {
  return error !== null && typeof error === 'object' ? (error as Record<string, unknown>) : {};
}

function statusOf(error: unknown): number | undefined {
  const value = record(error);
  if (typeof value.status === 'number') return value.status;
  const response = record(value.response);
  return typeof response.status === 'number' ? response.status : undefined;
}

function isCursorRejection(error: unknown): boolean {
  return statusOf(error) === 400;
}

function retryAfterMs(error: unknown): number {
  const value = record(error);
  const direct = value.retryAfterMs ?? value.retryAfter;
  if (typeof direct === 'number' && Number.isFinite(direct)) return direct > 1_000 ? direct : direct * 1_000;
  const headers = record(value.headers);
  const response = record(value.response);
  const responseHeaders = record(response.headers);
  const raw =
    typeof headers.get === 'function'
      ? (headers.get as (name: string) => string | null)('retry-after')
      : typeof responseHeaders.get === 'function'
        ? (responseHeaders.get as (name: string) => string | null)('retry-after')
        : undefined;
  if (typeof raw !== 'string') return 0;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1_000);
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

export function sitemapRetryDelay(error: unknown, retry: number): number {
  const exponential = retryBaseMs * 2 ** Math.max(0, retry - 1);
  return Math.max(exponential, retryAfterMs(error));
}

export function shouldRetrySitemapStep(error: unknown): boolean {
  return !(error instanceof NoProgressError || error instanceof CursorRestartError || error instanceof StaleIndexError);
}

export function sitemapStepRetryPolicy(): SitemapRetryPolicy {
  return { limit: retryLimit, delay: sitemapRetryDelay, shouldRetry: shouldRetrySitemapStep };
}

function parseUploaded(value: string, key: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) throw new Error(`R2 object ${key} has an invalid upload time`);
  return date.toISOString();
}

function filePath(key: string): string {
  const match = fileName.exec(key);
  if (!match) throw new Error(`Invalid sitemap shard key ${key}`);
  return `/sitemap-${match[1]}-${match[2]}.xml.gz`;
}

async function saveShard(store: SitemapStore, type: string, shard: SitemapShard): Promise<ExportFile> {
  if (!/^[a-z]+$/.test(type)) throw new Error(`Sitemap feed type must contain lowercase letters: ${type}`);
  if (!/^[0-9a-f]{24}$/.test(shard.digest)) throw new Error(`Invalid sitemap shard digest for ${type}`);
  const key = `shards/${type}-${shard.digest}.xml.gz`;
  const existing = await store.head(key);
  if (existing) return { key, uploaded: parseUploaded(existing.uploaded, key) };
  const written = await store.put(key, shard.gzip, { ifNoneMatch: true });
  if (written) return { key, uploaded: parseUploaded(written.uploaded, key) };
  const raced = await store.head(key);
  if (!raced) throw new Error(`Sitemap shard ${key} was not present after a conditional write`);
  return { key, uploaded: parseUploaded(raced.uploaded, key) };
}

function itemId<Item>(feed: SitemapExportFeed<Item>, item: Item): string {
  if (typeof item === 'string' || typeof item === 'number') return String(item);
  if (typeof item === 'object' && item !== null && 'id' in item && typeof item.id === 'string') return item.id;
  throw new Error(`Feed ${feed.type} returned an item without an id`);
}

async function readBatch<Item>(
  feed: SitemapExportFeed<Item>,
  cursor: string | null,
  lastKey: string | undefined,
  previousIds: readonly string[],
  store: SitemapStore,
  origin: string,
  pack: (origin: string, families: readonly SitemapFamily[]) => Promise<SitemapShard[]>,
): Promise<PageBatch> {
  const families: SitemapFamily[] = [];
  const files = new Map<string, ExportFile>();
  let familyCount = 0;
  const flush = async () => {
    for (const shard of await pack(origin, families)) {
      const file = await saveShard(store, feed.type, shard);
      files.set(file.key, file);
    }
    families.length = 0;
  };
  let lastPageKey = lastKey;
  let lastPageIds = [...previousIds];
  let next = cursor;
  let requests = 0;
  while ((requests === 0 || next !== null) && requests < batchRequestLimit && familyCount < batchFamilyLimit) {
    let page: { items: Item[]; next: string | null };
    try {
      page = await feed.read(next);
    } catch (error) {
      if (isCursorRejection(error))
        return { next: null, files: [], lastKey: undefined, previousIds: [], cursorRejected: true };
      throw error;
    }
    requests += 1;
    if (feed.key) {
      if (page.items.length > 0) {
        const firstKey = feed.key(page.items[0]!);
        if (lastPageKey !== undefined && firstKey <= lastPageKey) throw new NoProgressError(feed.type);
        lastPageKey = feed.key(page.items.at(-1)!);
      }
      lastPageIds = [];
    } else {
      const ids = page.items.map((item) => itemId(feed, item));
      const previous = new Set(lastPageIds);
      if (ids.some((id) => previous.has(id))) throw new NoProgressError(feed.type);
      lastPageIds = ids;
    }
    for (const item of page.items) {
      const value = feed.family(item);
      if (value) {
        // A bounded native subject window can expand to several admitted views per source id. Finish
        // that exact window/cursor while retaining the existing packing bound.
        if (families.length === packFamilyLimit) await flush();
        families.push(value);
        familyCount += 1;
      }
    }
    next = page.next;
  }
  await flush();
  return { next, files: [...files.values()], lastKey: lastPageKey, previousIds: lastPageIds, cursorRejected: false };
}

export async function exportSitemapFeed<Item>(
  runId: string,
  feed: SitemapExportFeed<Item>,
  options: SitemapExportOptions,
): Promise<ExportFile[]> {
  const files = new Map<string, ExportFile>();
  const pack = options.pack ?? defaultPack;
  let cursor: string | null = null;
  let lastKey: string | undefined;
  let previousIds: string[] = [];
  let restarted = false;
  let stepNumber = 0;
  let lastStep = `${feed.type}:0`;
  for (;;) {
    const name = `${feed.type}:${stepNumber}`;
    lastStep = name;
    let result: PageBatch;
    try {
      result = await options.runner.do(
        name,
        () => readBatch(feed, cursor, lastKey, previousIds, options.store, options.origin, pack),
        sitemapStepRetryPolicy(),
      );
    } catch (error) {
      options.log?.({ message: 'sitemap export failed', feed: feed.type, step: name, error });
      throw error;
    }
    if (result.cursorRejected) {
      if (restarted) {
        const error = new CursorRestartError(feed.type);
        options.log?.({ message: 'sitemap export failed', feed: feed.type, step: name, error });
        throw error;
      }
      restarted = true;
      cursor = null;
      lastKey = undefined;
      previousIds = [];
      files.clear();
      stepNumber += 1;
      continue;
    }
    addProvisionalFiles(files, result.files);
    cursor = result.next;
    lastKey = result.lastKey;
    previousIds = result.previousIds;
    stepNumber += 1;
    if (cursor === null) break;
  }
  try {
    if (files.size > maxIndexEntries) throw indexOverflow();
    const keptFiles = [...files.values()];
    await options.store.put(`runs/${runId}/${feed.type}.json`, JSON.stringify(keptFiles));
    return keptFiles;
  } catch (error) {
    options.log?.({ message: 'sitemap export failed', feed: feed.type, step: lastStep, error });
    throw error;
  }
}

export type SitemapFeedSegmentState = {
  segment: number | string;
  cursor: string | null;
  restarted: boolean;
  lastKey?: string;
  previousIds?: string[];
};

function indexOverflow() {
  return new Error(`A sitemap index holds at most ${maxIndexEntries.toLocaleString('en-US')} files`);
}

/** A rejected cursor discards this prefix. Until then keep one real excess key as proof of overflow. */
function addProvisionalFiles(index: Map<string, ExportFile>, files: readonly ExportFile[]) {
  if (index.size > maxIndexEntries) return;
  for (const file of files) {
    index.set(file.key, file);
    if (index.size > maxIndexEntries) return;
  }
}

/** A completed walk cannot shrink. Repeated keys still carry their last upload time. */
function addCompletedFiles(index: Map<string, ExportFile>, files: Iterable<ExportFile>, type?: string) {
  for (const file of files) {
    if (index.size === maxIndexEntries && !index.has(file.key)) throw indexOverflow();
    if (
      type &&
      (typeof file.key !== 'string' || fileName.exec(file.key)?.[1] !== type || typeof file.uploaded !== 'string')
    )
      throw new Error(`Invalid sitemap entry for ${type}`);
    index.set(file.key, file);
  }
}

/** Runs no more than 4,990 feed steps, leaving room for checkpoint and continuation steps in the Workflow instance. */
export async function exportSitemapFeedSegment<Item>(
  runId: string,
  feed: SitemapExportFeed<Item>,
  options: SitemapExportOptions<Item>,
  segment: number,
  maxSteps = 4_990,
): Promise<boolean> {
  const stateKey = `runs/${runId}/state/${feed.type}.json`;
  const partPrefix = `runs/${runId}/parts/${feed.type}/`;
  let state: SitemapFeedSegmentState = { segment, cursor: null, restarted: false };
  if (segment > 0) {
    state = jsonValue<SitemapFeedSegmentState>(await options.store.get(stateKey), stateKey);
    if (Number(state.segment) !== segment) throw new Error(`Sitemap feed ${feed.type} has an unexpected segment state`);
  }
  let cursor = state.cursor;
  let lastKey = typeof state.lastKey === 'string' ? state.lastKey : undefined;
  let previousIds = Array.isArray(state.previousIds)
    ? state.previousIds.filter((id): id is string => typeof id === 'string')
    : [];
  let restarted = state.restarted;
  const files = new Map<string, ExportFile>();
  let stepNumber = 0;
  while (stepNumber < maxSteps) {
    const name = `${feed.type}:${segment}:${stepNumber}`;
    let result: PageBatch;
    try {
      result = await options.runner.do(
        name,
        () => readBatch(feed, cursor, lastKey, previousIds, options.store, options.origin, options.pack ?? defaultPack),
        sitemapStepRetryPolicy(),
      );
    } catch (error) {
      options.log?.({ message: 'sitemap export failed', feed: feed.type, step: name, error });
      throw error;
    }
    stepNumber += 1;
    if (result.cursorRejected) {
      if (restarted) {
        const error = new CursorRestartError(feed.type);
        options.log?.({ message: 'sitemap export failed', feed: feed.type, step: name, error });
        throw error;
      }
      restarted = true;
      cursor = null;
      lastKey = undefined;
      previousIds = [];
      files.clear();
      for await (const part of listedObjects(options.store, partPrefix)) await options.store.delete(part.key!);
      continue;
    }
    addProvisionalFiles(files, result.files);
    cursor = result.next;
    lastKey = result.lastKey;
    previousIds = result.previousIds;
    if (cursor === null) {
      const completed = new Map<string, ExportFile>();
      for await (const part of listedObjects(options.store, partPrefix)) {
        const values = jsonValue<ExportFile[]>(await options.store.get(part.key!), part.key!);
        addCompletedFiles(completed, values);
      }
      addCompletedFiles(completed, files.values());
      const keptFiles = [...completed.values()];
      await options.store.put(`runs/${runId}/${feed.type}.json`, JSON.stringify(keptFiles));
      await options.store.delete(stateKey).catch(() => undefined);
      for await (const part of listedObjects(options.store, partPrefix)) await options.store.delete(part.key!);
      return true;
    }
  }

  if (files.size > 0) {
    const partKey = `${partPrefix}${String(segment).padStart(4, '0')}.json`;
    await options.store.put(partKey, JSON.stringify([...files.values()]));
  }
  await options.store.put(
    stateKey,
    JSON.stringify({
      segment: String(segment + 1).padStart(16, '0'),
      cursor,
      restarted,
      ...(lastKey === undefined ? {} : { lastKey }),
      ...(previousIds.length === 0 ? {} : { previousIds }),
    } satisfies SitemapFeedSegmentState),
  );
  return false;
}

function jsonValue<T>(bytes: Uint8Array | null, key: string): T {
  if (!bytes) throw new Error(`Missing sitemap export metadata ${key}`);
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch (cause) {
    throw new Error(`Invalid sitemap export metadata ${key}`, { cause });
  }
}

export type PublishedRun = { publishedAt: string; indexEtag: string };

export type SitemapPublicationOptions = {
  runId: string;
  origin: string;
  store: SitemapStore;
  runner?: SitemapStepRunner;
  indexSnapshot: SitemapObject | null;
  now: Date;
  log?: SitemapExportOptions['log'];
} & (
  | { filesByFeed: ReadonlyMap<string, readonly SitemapExportFile[]> }
  | { manifests: readonly { type: string; etag: string }[] }
);

const directSteps: SitemapStepRunner = { do: (_name, run) => run() };

// A lost response may leave the immutable input in place. Never replace it underneath a
// checkpointed verification or a previous publication of this run.
async function stageInventory(options: SitemapPublicationOptions, key: string): Promise<string> {
  const unique = new Map<string, ExportFile>();
  if ('manifests' in options) {
    for (const { type, etag } of options.manifests) {
      const manifest = `runs/${options.runId}/${type}.json`;
      // The five registered names produce <128 ASCII bytes per canonical key and timestamp.
      const files = jsonValue<ExportFile[]>(
        await options.store.get(manifest, { etag, maxBytes: 128 * maxIndexEntries }),
        manifest,
      );
      if (!etag || !Array.isArray(files) || files.length > maxIndexEntries)
        throw new Error(`Invalid sitemap feed ${manifest}`);
      addCompletedFiles(unique, files, type);
    }
  } else {
    for (const files of options.filesByFeed.values()) addCompletedFiles(unique, files);
  }
  const xml = sitemapIndexXml(
    options.origin,
    Array.from(unique.values(), (file) => ({
      path: filePath(file.key),
      lastmod: parseUploaded(file.uploaded, file.key),
    })),
  );
  const staged = await options.store.put(key, xml, { ifNoneMatch: true });
  if (staged) return staged.etag;
  const prior = await options.store.head(key);
  if (prior) {
    const bytes = await options.store.get(key, { etag: prior.etag, maxBytes });
    if (bytes && new TextDecoder().decode(bytes) === xml) return prior.etag;
  }
  throw new Error(`Conflicting sitemap inventory ${key}`);
}

async function publishVerifiedIndex(options: SitemapPublicationOptions, key: string, etag: string): Promise<boolean> {
  const { store, indexSnapshot } = options;
  const bytes = await store.get(key, { etag, maxBytes });
  if (!bytes?.length) throw new Error(`Missing verified sitemap inventory ${key}`);
  // On an uncertain or stale write retain the marker. A replay must never withdraw
  // seven-day protection from an already published index.
  const marker = `runs/${options.runId}/published.json`;
  const body = JSON.stringify({ publishedAt: options.now.toISOString(), indexEtag: etag } satisfies PublishedRun);
  if (!(await store.put(marker, body, { ifNoneMatch: true }))) {
    const previous = await store.get(marker, { maxBytes: 1_024 });
    if (!previous || new TextDecoder().decode(previous) !== body) throw new Error(`Conflicting publication ${marker}`);
  }
  const isCurrent = async () => {
    const latest = await store.get(indexKey, { maxBytes });
    return latest?.length === bytes.length && latest.every((byte, i) => byte === bytes[i]);
  };
  try {
    if (await store.put(indexKey, bytes, indexSnapshot ? { ifMatch: indexSnapshot.etag } : { ifNoneMatch: true }))
      return true;
  } catch (error) {
    if (await isCurrent()) return true;
    throw error;
  }
  if (await isCurrent()) return true;
  throw new StaleIndexError();
}

/** Persist only the inventory identity and a byte position between verification steps. */
export async function publishSitemapExport(options: SitemapPublicationOptions): Promise<void> {
  const runner = options.runner ?? directSteps;
  const key = `runs/${options.runId}/index.xml`;
  const retry = sitemapStepRetryPolicy();
  let step = 'stage-index';
  try {
    const etag = await runner.do(step, () => stageInventory(options, key), retry);
    let position: IndexPosition | null = { offset: 0, count: 0 };
    while (position) {
      const start: IndexPosition = position;
      step = `verify-index-${start.offset}`;
      position = await runner.do(
        step,
        async () => {
          const page = await readIndexPage(options.store, key, etag, start);
          for (const shard of page.keys) {
            if (!(await options.store.head(shard))) throw new Error(`Listed sitemap shard ${shard} does not exist`);
          }
          return page.next;
        },
        retry,
      );
    }
    step = 'publish-index';
    await runner.do(step, () => publishVerifiedIndex(options, key, etag), retry);
  } catch (error) {
    options.log?.({ message: 'sitemap export failed', feed: 'publication', step, error });
    throw error;
  }
}

/** Collects a complete inventory, writes children first, and conditionally replaces the index last. */
export async function exportSitemaps<Item>(options: SitemapExportOptions<Item>): Promise<void> {
  const now = options.now?.() ?? new Date();
  const originalIndex = await options.store.head(indexKey);
  const feedTypes = new Set<string>();
  for (const feed of options.feeds) {
    if (!/^[a-z]+$/.test(feed.type)) throw new Error(`Sitemap feed type must contain lowercase letters: ${feed.type}`);
    if (feedTypes.has(feed.type)) throw new Error(`Duplicate sitemap feed type ${feed.type}`);
    feedTypes.add(feed.type);
  }

  const exported = await Promise.all(options.feeds.map((feed) => exportSitemapFeed(options.runId, feed, options)));
  const filesByFeed = new Map(options.feeds.map((feed, index) => [feed.type, exported[index]!]));
  await publishSitemapExport({
    runId: options.runId,
    origin: options.origin,
    store: options.store,
    indexSnapshot: originalIndex,
    filesByFeed,
    now,
    log: options.log,
  });
  try {
    // The standalone entry point uses the same cleanup state machine without adding feed-runner steps.
    let segment = 0;
    while (!(await cleanupSitemapExportSegment(options.store, directSteps, options.runId, now, segment))) segment += 1;
  } catch (error) {
    options.log?.({ message: 'sitemap export failed', feed: 'publication', step: 'cleanup', error });
  }
}

/** Starts the one daily instance named by its UTC calendar day; a duplicate id means the day already started. */
export async function startDailySitemapExport(
  workflow: SitemapWorkflowStarter,
  scheduledTime: number | Date,
): Promise<boolean> {
  const date = scheduledTime instanceof Date ? scheduledTime : new Date(scheduledTime);
  if (!Number.isFinite(date.valueOf())) throw new Error('Sitemap schedule has an invalid timestamp');
  const id = `sitemaps-${date.toISOString().slice(0, 10)}`;
  return startSitemapWorkflow(workflow, id);
}

export async function startSitemapWorkflow(
  workflow: SitemapWorkflowStarter,
  id: string,
  params?: Record<string, unknown>,
): Promise<boolean> {
  try {
    await workflow.create({ id, ...(params ? { params } : {}) });
    return true;
  } catch (error) {
    const value = record(error);
    const message = error instanceof Error ? error.message : String(error);
    if (value.code === 409 || /already exists|duplicate instance/i.test(message)) return false;
    throw error;
  }
}
