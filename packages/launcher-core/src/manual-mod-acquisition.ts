import { isPortableFilename } from '@rezics/launcher-contract';
import { randomUUID } from 'node:crypto';
import { constants, createWriteStream } from 'node:fs';
import { link, lstat, mkdir, open, opendir, realpath, rename, rm } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import * as v from 'valibot';
import { hashArtifactFile, maxArtifactSize } from './artifact.ts';
import { identityOf, importInfo } from './extensions/mod-files.ts';
import { readBounded, revisionOf } from './extensions/registry.ts';
import { pathOverlaps } from './instances.ts';
import { fileInfo, Locks, reclaimLocalTree, writeJson } from './storage.ts';

const key = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/u));
const release = v.optional(v.pipe(v.string(), v.regex(/^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/u)));
const requirement = v.pipe(
  v.strictObject({
    id: v.pipe(v.string(), v.minLength(1), v.maxLength(512), v.regex(/^[^\p{Cc}\p{Cf}]+$/u)),
    version: release,
    releaseId: release,
    algorithm: v.picklist(['sha256', 'sha512']),
    digest: v.pipe(v.string(), v.regex(/^[a-f0-9]+$/u)),
    size: v.optional(v.pipe(v.number(), v.safeInteger(), v.minValue(1), v.maxValue(maxArtifactSize))),
    filename: v.optional(v.pipe(v.string(), v.check(isPortableFilename))),
    page: v.optional(
      v.pipe(
        v.string(),
        v.maxLength(1024),
        v.url(),
        v.check((value) => {
          const url = new URL(value);
          return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
        }),
      ),
    ),
  }),
  v.check((item) => item.digest.length === (item.algorithm === 'sha256' ? 64 : 128)),
);
const request = v.pipe(v.array(requirement), v.minLength(1), v.maxLength(512));
export class ManualModError extends Error {}
export type ManualModRequirement = v.InferOutput<typeof requirement>;
export type ManualModStatus = {
  job: string;
  state: 'waiting' | 'available';
  items: (ManualModRequirement & { status: 'missing' | 'available' | 'changed' })[];
};

function manifest(value: unknown) {
  const items = v.parse(request, value).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (new Set(items.map((item) => item.id)).size !== items.length) throw new ManualModError('Choose distinct mod IDs.');
  return { items, job: revisionOf('manual-mods/1', items) };
}

// Cache paths never use a literal source ID or suggested filename.
function destination(directory: string, item: ManualModRequirement) {
  return join(directory, revisionOf(item.id) + '.data');
}

async function folder(path: string, create = false) {
  if (create && !(await fileInfo(path))) await mkdir(path, { mode: 0o700 });
  if (!(await fileInfo(path))?.isDirectory() || relative(path, await realpath(path))) {
    throw new ManualModError('Choose an existing manual acquisition folder without links.');
  }
}

async function matches(path: string, item: ManualModRequirement, signal?: AbortSignal) {
  const info = await importInfo(path);
  return (
    info?.links === 1 &&
    info.bytes > 0 &&
    info.bytes <= maxArtifactSize &&
    (item.size === undefined || info.bytes === item.size) &&
    (await hashArtifactFile(path, info.bytes, item.algorithm, signal)) === item.digest
  );
}

// Retain a private copy. An exported file never shares an inode with the cache or the user's download.
async function verifiedCopy(
  file: string,
  directory: string,
  item: ManualModRequirement,
  publish: (stage: string) => Promise<void>,
  signal?: AbortSignal,
) {
  const source = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  const stage = join(directory, '.incoming-' + randomUUID());
  try {
    const info = await source.stat();
    if (
      !info.isFile() ||
      info.nlink !== 1 ||
      !info.size ||
      info.size > maxArtifactSize ||
      (item.size !== undefined && info.size !== item.size)
    )
      throw new ManualModError('Check the file size. Choose a complete local file without links.');
    await pipeline(
      source.createReadStream({ end: info.size }),
      createWriteStream(stage, { flags: 'wx', mode: 0o600, flush: true }),
      { signal },
    );
    if (!(await matches(stage, item, signal)))
      throw new ManualModError(
        'The file does not match the requested digest. Check the version and choose another copy.',
      );
    await folder(directory);
    signal?.throwIfAborted();
    await publish(stage);
  } finally {
    await source.close();
    await rm(stage, { force: true });
  }
}

async function exportTarget(root: string, file: string) {
  if (file !== resolve(file) || !isPortableFilename(basename(file)) || pathOverlaps(root, file))
    throw new ManualModError('Choose a new absolute export path outside Library storage.');
  await folder(dirname(file));
  if (await fileInfo(file)) throw new ManualModError('Choose a new export path. The destination already exists.');
  return identityOf(await lstat(dirname(file), { bigint: true }));
}

export class ManualModAcquisition {
  private readonly locks = new Locks();
  private readonly home: string;

  constructor(private readonly root: string) {
    this.home = join(root, 'manual-mods');
  }

  idFor(requirements: ManualModRequirement[]) {
    return manifest(requirements).job;
  }

  async list() {
    await folder(this.root);
    if (!(await fileInfo(this.home))) return [];
    await folder(this.home);
    const jobs = [];
    for await (const entry of await opendir(this.home)) {
      if (
        entry.isDirectory() &&
        v.is(key, entry.name) &&
        (await fileInfo(join(this.home, entry.name, 'requirements.json')))
      ) {
        jobs.push(entry.name);
      }
    }
    return jobs.sort();
  }

  private async load(job: string) {
    const directory = join(this.home, v.parse(key, job));
    await folder(this.root);
    await folder(this.home);
    await folder(directory);
    const receipt = join(directory, 'requirements.json');
    if ((await importInfo(receipt))?.links !== 1) throw new ManualModError('Missing or linked acquisition request.');
    const stored = manifest(JSON.parse((await readBounded(receipt, 4 * 1024 ** 2)).toString()));
    if (stored.job !== job) throw new ManualModError('The manual acquisition request changed.');
    return { directory, items: stored.items };
  }

  // Read the pinned request for a picker or a list entry without hashing every cached archive.
  async requirements(job: string) {
    return this.locks.run(job, async () => (await this.load(job)).items);
  }

  async summary(job: string) {
    return this.locks.run(job, async () => {
      const { directory, items } = await this.load(job);
      const names = new Set(items.map((item) => basename(destination(directory, item))));
      let saved = 0;
      for await (const entry of await opendir(directory)) if (entry.isFile() && names.has(entry.name)) saved++;
      const first = items[0]!;
      return {
        job,
        first: [first.id, first.version, first.releaseId].filter(Boolean).join(' · '),
        count: items.length,
        saved,
      };
    });
  }

  async begin(requirements: ManualModRequirement[], signal?: AbortSignal) {
    const { job, items } = manifest(requirements);
    await this.locks.run(
      'jobs',
      async () => {
        await folder(this.root);
        await folder(this.home, true);
        const directory = join(this.home, job);
        await folder(directory, true);
        const receipt = join(directory, 'requirements.json');
        if (!(await fileInfo(receipt))) await writeJson(receipt, items);
      },
      signal,
    );
    return this.status(job, signal);
  }

  async status(job: string, signal?: AbortSignal): Promise<ManualModStatus> {
    return this.locks.run(job, () => this.scan(job, signal), signal);
  }

  private async scan(job: string, signal?: AbortSignal) {
    const { directory, items } = await this.load(job);
    const report: ManualModStatus = { job, state: 'available', items: [] };
    for (const item of items) {
      signal?.throwIfAborted();
      const path = destination(directory, item);
      const info = await fileInfo(path);
      const status = !info ? 'missing' : info.isFile() && (await matches(path, item, signal)) ? 'available' : 'changed';
      if (status !== 'available') report.state = 'waiting';
      report.items.push({ ...item, status });
    }
    return report;
  }

  private async exportPlan(job: string, id: string, file: string, signal?: AbortSignal) {
    const status = await this.scan(job, signal);
    if (status.state !== 'available') throw new ManualModError('Complete the manual request before exporting.');
    const item = status.items.find((entry) => entry.id === id);
    if (!item) throw new ManualModError('Choose a requested mod ID.');
    const directory = await exportTarget(this.root, file);
    const source = destination(join(this.home, job), item);
    const size = (await importInfo(source))!.bytes;
    const detail = { job, id, file, digest: item.digest, algorithm: item.algorithm, size };
    return { review: { ...detail, revision: revisionOf(directory, detail) }, directory, source, item };
  }

  async reviewExport(job: string, id: string, file: string, signal?: AbortSignal) {
    return this.locks.run(job, async () => (await this.exportPlan(job, id, file, signal)).review, signal);
  }

  async export(job: string, id: string, file: string, revision: string, signal?: AbortSignal) {
    return this.locks.run(
      job,
      async () => {
        const { review, directory, source, item } = await this.exportPlan(job, id, file, signal);
        const stale = 'Review the manual mod export again.';
        if (review.revision !== revision) throw new ManualModError(stale);
        await verifiedCopy(
          source,
          dirname(file),
          item,
          async (stage) => {
            if (directory !== (await exportTarget(this.root, file))) throw new ManualModError(stale);
            signal?.throwIfAborted();
            await link(stage, file);
          },
          signal,
        );
        return review;
      },
      signal,
    );
  }

  async provide(job: string, id: string, file: string, signal?: AbortSignal) {
    await this.locks.run(
      job,
      async () => {
        const { directory, items } = await this.load(job);
        const item = items.find((entry) => entry.id === id);
        if (!item) throw new ManualModError('Choose a requested mod ID.');
        if (
          file !== resolve(file) ||
          pathOverlaps(this.home, file) ||
          relative(file, await realpath(file)) ||
          /\.(?:part|crdownload)$/iu.test(file)
        ) {
          throw new ManualModError('Choose a completed local file without links.');
        }
        await verifiedCopy(
          file,
          directory,
          item,
          async (stage) => {
            await rename(stage, destination(directory, item));
          },
          signal,
        );
      },
      signal,
    );
    return this.status(job, signal);
  }

  async files(job: string, signal?: AbortSignal) {
    const status = await this.status(job, signal);
    if (status.state !== 'available')
      throw new ManualModError('Supply all missing or changed mod files before rebuilding.');
    return new Map(status.items.map((item) => [item.id, destination(join(this.home, job), item)]));
  }

  async cancel(job: string) {
    v.parse(key, job);
    await this.locks.run('jobs', () =>
      this.locks.run(job, async () => {
        const { directory } = await this.load(job);
        const discarded = join(this.home, '.cancelled-' + randomUUID());
        await rename(directory, discarded);
        await reclaimLocalTree(discarded);
      }),
    );
  }
}
