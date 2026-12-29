import { link, mkdir, mkdtemp, opendir, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import * as v from 'valibot';
import {
  directoryId,
  listProfiles,
  profileReceipt,
  readProfile,
  treeFiles,
  type ProfileKey,
} from './thunderstore-storage.ts';
import { randomUUID } from 'node:crypto';
import { pathOverlaps } from './instances.ts';
import { ManualModAcquisition } from './manual-mod-acquisition.ts';
import { moveDirectoryIfVacant, type LinuxDirectoryRename } from './directory-move.ts';
import { importInfo } from './extensions/mod-files.ts';
import { readBounded, revisionOf } from './extensions/registry.ts';
import { fileInfo, reclaimLocalTree } from './storage.ts';
import {
  digest,
  inspectPackage,
  packageBudget,
  packageSource,
  parsePin,
  readArchiveFile,
  readThunderstorePackage,
  ThunderstorePaths,
} from './thunderstore-package.ts';
import {
  type Portable,
  portableProfile,
  readPortable,
  requirements,
  sha256,
  sharedConfig,
  sharedTree,
  slug,
  treeDigest,
} from './thunderstore-share.ts';

const configSelection = v.optional(v.pipe(v.array(v.string()), v.maxLength(256)));
const fields = {
  community: slug,
  profile: slug,
  exportConfig: configSelection,
};
const packages = v.pipe(v.array(packageSource), v.minLength(1), v.maxLength(256));
const receive = { ...fields, importProfile: v.string(), importConfig: configSelection };
const requestSchema = v.union([
  v.strictObject({
    ...fields,
    packages,
    roots: v.pipe(v.array(v.string()), v.minLength(1), v.maxLength(256)),
    copyConfigFrom: v.optional(slug),
  }),
  v.strictObject({ ...receive, packages }),
  v.strictObject({ ...receive, job: sha256 }),
]);

export type ThunderstoreRequest = v.InferOutput<typeof requestSchema>;
export type ThunderstoreReview = Awaited<ReturnType<ThunderstoreProfiles['review']>>;
type OverlayFile = {
  path: string;
  pin?: string | undefined;
  source: string;
  action: 'install' | 'seed' | 'preserve' | 'import';
  data: Buffer;
};
const stale = 'The Thunderstore request, inputs or profile folder changed. Review the profile again.';

async function location(root: string, { community, profile }: ThunderstoreRequest) {
  const parent = join(root, 'thunderstore');
  const folder = join(parent, community);
  const directory = join(folder, profile);
  const identities = [await directoryId(root)];
  for (const path of [parent, folder]) {
    if (!(await fileInfo(path))) break;
    identities.push(await directoryId(path));
  }
  if (await fileInfo(directory))
    throw new Error('Choose a new Thunderstore profile name. Existing profiles stay intact.');
  return { parent, folder, directory, identities };
}

async function resolvePackages(
  archives: v.InferOutput<typeof packages>,
  roots: string[],
  incoming?: Portable,
  signal?: AbortSignal,
) {
  const sources = new Map(archives.map((source) => [source.pin, source]));
  if (sources.size !== archives.length) throw new Error('Provide each Thunderstore archive pin once.');
  const budget = packageBudget();
  const paths = new ThunderstorePaths();
  const files = new Map<string, OverlayFile>();
  const records: Awaited<ReturnType<typeof readThunderstorePackage>>['record'][] = [];
  let loader: string | undefined;

  // Insert each exact pin once. Repeated edges and cycles cannot trigger repeated reads.
  const selected = new Map<string, string>();
  function select(pin: string) {
    const key = parsePin(pin).id.toLowerCase();
    const prior = selected.get(key);
    if (prior && prior !== pin) throw new Error(`Conflicting Thunderstore pins ${prior} and ${pin}.`);
    selected.set(key, pin);
  }
  for (const pin of roots) select(pin);
  for (const pin of selected.values()) {
    signal?.throwIfAborted();
    const source = sources.get(pin);
    if (!source) throw new Error(`Missing the exact Thunderstore archive for ${pin}.`);
    const expected = incoming?.info.packages[records.length];
    if (incoming) {
      if (
        !expected ||
        expected.pin !== pin ||
        (source.sha256 && source.sha256 !== expected.sha256) ||
        (source.loaderRoot !== undefined && source.loaderRoot !== expected.loaderRoot)
      )
        throw new Error(`The selected digest, order or loader role differs from the shared profile for ${pin}.`);
    }
    const loaderRoot = expected?.loaderRoot ?? source.loaderRoot;
    if (loaderRoot !== undefined) {
      if (loader) throw new Error(`Choose one BepInEx loader. Both ${pin} and ${loader} declare a loader root.`);
      loader = pin;
    }
    const pkg = await readThunderstorePackage(
      { ...source, loaderRoot, sha256: expected?.sha256 ?? source.sha256 },
      budget,
      signal,
    );
    if (
      expected &&
      (pkg.record.bytes !== expected.bytes ||
        JSON.stringify(pkg.record.dependencies) !== JSON.stringify(expected.dependencies))
    )
      throw new Error(`The size or dependency list differs from the shared profile for ${pin}.`);
    records.push(pkg.record);
    for (const dependency of pkg.record.dependencies) select(dependency);
    for (const { source, path, seed, data } of pkg.files) {
      paths.add(path, pin);
      files.set(path, { path, pin, source, action: seed ? 'seed' : 'install', data });
    }
  }
  if (!files.size) throw new Error('The selected packages contain no profile files.');
  const base = [...files.values()].map(({ path, data }) => ({ path, ...digest(data) }));
  if (
    incoming &&
    (records.length !== incoming.info.packages.length ||
      sharedTree(base, incoming.info.config) !== incoming.info.outputSha256)
  )
    throw new Error('The generated BepInEx tree differs from the locked output.');
  return { records, files, paths, base };
}

async function preserveConfig(
  previous: string,
  { paths, files }: Awaited<ReturnType<typeof resolvePackages>>,
  signal?: AbortSignal,
) {
  const overlay = join(previous, 'overlay');
  await directoryId(previous);
  await directoryId(overlay);
  const bepinex = join(overlay, 'BepInEx');
  if (await fileInfo(bepinex)) await directoryId(bepinex);
  let entries = 0;
  let remaining = 32 * 1024 ** 2;

  async function copy(path: string, directory: boolean) {
    signal?.throwIfAborted();
    if (++entries > 2_048) throw new Error('The saved configuration has too many entries.');
    const file = join(overlay, path);
    if (directory) {
      paths.add(path, 'saved configuration', true);
      await directoryId(file);
      for await (const entry of await opendir(file)) await copy(path + '/' + entry.name, entry.isDirectory());
      return;
    }
    if (files.get(path)?.action !== 'seed') paths.add(path, 'saved configuration');
    if ((await importInfo(file))?.links !== 1) throw new Error('Saved configuration must contain unlinked files.');
    const data = await readBounded(file, remaining);
    remaining -= data.length;
    files.set(path, { path, source: path, action: 'preserve', data });
  }
  if (await fileInfo(join(overlay, 'doorstop_config.ini'))) await copy('doorstop_config.ini', false);
  if (await fileInfo(join(bepinex, 'config'))) await copy('BepInEx/config', true);
}

async function acquiredSources(queue: ManualModAcquisition, incoming: Portable, job: string, signal?: AbortSignal) {
  if (queue.idFor(requirements(incoming)) !== job)
    throw new Error('Select the manual request for this shared profile.');
  const files = await queue.files(job, signal);
  return incoming.info.packages.map(({ pin }) => ({ pin, file: files.get(pin)! }));
}

async function plan(root: string, queue: ManualModAcquisition, request: ThunderstoreRequest, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const input = v.parse(requestSchema, request);
  const target = await location(root, input);
  const incoming = 'importProfile' in input ? await readPortable(input.importProfile, signal) : undefined;
  if (incoming && incoming.info.community !== input.community)
    throw new Error('The shared profile belongs to another community.');
  const roots = 'roots' in input ? input.roots : incoming!.info.roots;
  const sources = 'packages' in input ? input.packages : await acquiredSources(queue, incoming!, input.job, signal);
  const selection = await resolvePackages(sources, roots, incoming, signal);
  const copyConfigFrom = 'copyConfigFrom' in input ? input.copyConfigFrom : undefined;
  if (copyConfigFrom) await preserveConfig(join(target.folder, copyConfigFrom), selection, signal);
  const { files, records, paths } = selection;
  if (incoming && 'importConfig' in input) {
    for (const path of input.importConfig ?? []) {
      const data = sharedConfig(incoming.files, path);
      if (files.get(path)?.action !== 'seed') paths.add(path, 'shared configuration');
      files.set(path, { path, source: path.slice('BepInEx/'.length), action: 'import', data });
    }
  }
  const portable = await portableProfile(input, roots, records, selection.base, files);
  const output = [...files.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
  const manifest = output.map(({ data, ...file }) => ({ ...file, ...digest(data) }));
  const overlaySha256 = treeDigest(manifest);
  const summary = {
    community: input.community,
    profile: input.profile,
    roots,
    copyConfigFrom,
    imported: incoming?.info,
    files: manifest,
    overlaySha256,
    matchesImported: incoming && overlaySha256 === incoming.info.outputSha256,
    portable: { ...portable.info, matchesLocal: portable.info.outputSha256 === overlaySha256 },
  };
  const detail = {
    ...summary,
    directory: target.directory,
    packages: records,
    importProfile: 'importProfile' in input ? input.importProfile : undefined,
  };
  const revision = revisionOf('thunderstore-v1', target.identities, detail);
  const review = { ...detail, revision };
  // Do not include personal archive paths or the Library data directory in the saved receipt.
  const lock = { ...summary, revision, packages: records.map(({ file: _file, ...pkg }) => pkg) };
  return { target, input, review, lock, output, portable: portable.archive };
}

const checkRequest = v.strictObject({ community: slug, profile: slug, packages: v.optional(packages) });
export type ProfileOperation = {
  signal: AbortSignal;
  progress?(completed: number, total: number): void;
  commit?(): void;
};

export class ThunderstoreProfiles {
  constructor(
    private readonly root: string,
    private readonly linuxRename?: LinuxDirectoryRename,
    private readonly queue = new ManualModAcquisition(root),
  ) {}

  list() {
    return listProfiles(this.root);
  }

  read(key: ProfileKey, signal?: AbortSignal) {
    return readProfile(this.root, key, signal);
  }

  async inspectPackages(paths: string[], signal?: AbortSignal) {
    if (!paths.length || paths.length > 256) throw new Error('Choose between 1 and 256 Thunderstore archives.');
    const budget = packageBudget();
    const archives = [];
    for (const path of paths) {
      signal?.throwIfAborted();
      archives.push(await inspectPackage(path, budget, signal));
    }
    return archives;
  }

  async inspect(file: string, showConfig?: string, signal?: AbortSignal) {
    const { info, files } = await readPortable(file, signal);
    const text =
      showConfig === undefined
        ? undefined
        : new TextDecoder('utf-8', { fatal: true }).decode(sharedConfig(files, showConfig));
    return { ...info, text };
  }

  async export(key: ProfileKey, expected: string, destination: string, operation?: ProfileOperation) {
    const signal = operation?.signal;
    if (destination !== resolve(destination) || !/\.r2z$/iu.test(destination) || pathOverlaps(this.root, destination))
      throw new Error('Choose a new .r2z file outside Library storage.');
    const parent = dirname(destination);
    const folder = await directoryId(parent);
    const { directory, portable } = await this.read(key, signal);
    const archive = await readArchiveFile(join(directory, 'profile.r2z'), 16 * 1024 ** 2);
    if (portable.sha256 !== expected || digest(archive).sha256 !== expected)
      throw new Error('The shared profile changed. Review the export again.');
    const stage = join(parent, '.rezics-' + randomUUID() + '.tmp');
    try {
      await writeFile(stage, archive, { flag: 'wx', mode: 0o600, flush: true, signal });
      if ((await directoryId(parent)) !== folder || (await fileInfo(destination)))
        throw new Error('Choose a new file. The destination changed or already exists.');
      signal?.throwIfAborted();
      operation?.commit?.();
      await link(stage, destination);
    } finally {
      if ((await directoryId(parent)) === folder) await unlink(stage).catch(() => {});
    }
  }

  async acquire(file: string, signal?: AbortSignal, expected?: string) {
    const incoming = await readPortable(file, signal);
    if (expected && incoming.info.sha256 !== expected) throw new Error('The shared profile changed. Choose it again.');
    return this.queue.begin(requirements(incoming), signal);
  }

  async check(request: v.InferOutput<typeof checkRequest>, signal?: AbortSignal) {
    const { community, profile, packages } = v.parse(checkRequest, request);
    const { directory, lock } = await profileReceipt(this.root, { community, profile });
    const unavailable: { scope: 'overlay' | 'rebuild'; reason: string }[] = [];
    try {
      if (treeDigest(await treeFiles(join(directory, 'overlay'), signal)) !== lock.overlaySha256)
        throw new Error('The installed tree differs from the reviewed profile.');
    } catch (error) {
      signal?.throwIfAborted();
      unavailable.push({
        scope: 'overlay',
        reason: error instanceof Error ? error.message : 'Could not verify installed files.',
      });
    }
    try {
      const incoming = await readPortable(join(directory, 'profile.r2z'), signal);
      if (incoming.info.sha256 !== lock.portable.sha256) throw new Error('The portable archive changed.');
      if (incoming.info.outputSha256 !== lock.overlaySha256)
        throw new Error('The portable profile excludes private settings used in this installation.');
      const job = this.queue.idFor(requirements(incoming));
      if (!packages && !(await this.queue.list()).includes(job))
        throw new Error('Provide the exact ZIPs or start manual acquisition for this profile.');
      const sources = packages ?? (await acquiredSources(this.queue, incoming, job, signal));
      await resolvePackages(sources, incoming.info.roots, incoming, signal);
    } catch (error) {
      signal?.throwIfAborted();
      unavailable.push({
        scope: 'rebuild',
        reason: error instanceof Error ? error.message : 'Could not verify rebuild inputs.',
      });
    }
    return {
      directory,
      overlaySha256: lock.overlaySha256,
      available: !unavailable.some((failure) => failure.scope === 'overlay'),
      rebuildable: !unavailable.some((failure) => failure.scope === 'rebuild'),
      externallyConditioned: true,
      unavailable,
    };
  }

  async reviewConfig(request: ThunderstoreRequest, revision: string, path: string, signal?: AbortSignal) {
    if (!path.startsWith('BepInEx/config/')) throw new Error('Choose a profile settings file.');
    const { review, output } = await plan(this.root, this.queue, request, signal);
    const file = output.find((item) => item.path === path);
    if (!file || revision !== review.revision) throw new Error(stale);
    if (file.data.byteLength > 8 * 1024 ** 2) throw new Error('This settings file exceeds the export limit.');
    return new TextDecoder('utf-8', { fatal: true }).decode(file.data);
  }

  async review(request: ThunderstoreRequest, signal?: AbortSignal) {
    return (await plan(this.root, this.queue, request, signal)).review;
  }

  async apply(request: ThunderstoreRequest, revision: string, signal?: AbortSignal, operation?: ProfileOperation) {
    const { target, input, review, lock, output, portable } = await plan(this.root, this.queue, request, signal);
    if (revision !== review.revision) throw new Error(stale);
    signal?.throwIfAborted();
    const parents = [this.root, target.parent, target.folder];
    const identities = [...target.identities];
    for (const [index, path] of parents.entries()) {
      if (!identities[index]) {
        await mkdir(path, { mode: 0o700 });
        identities.push(await directoryId(path));
      } else if (identities[index] !== (await directoryId(path))) throw new Error(stale);
    }
    const stage = await mkdtemp(join(target.folder, '.staging-'));
    const stageId = await directoryId(stage);
    const options = { flag: 'wx', mode: 0o600, flush: true, signal };
    try {
      let count = 0;
      for (const file of output) {
        signal?.throwIfAborted();
        const destination = join(stage, 'overlay', file.path);
        await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
        await writeFile(destination, file.data, options);
        operation?.progress?.(++count, output.length);
      }
      await writeFile(join(stage, 'profile.r2z'), portable, options);
      await writeFile(join(stage, 'lock.json'), JSON.stringify(lock, null, 2), options);
      const current = await location(this.root, input);
      if (identities.join() !== current.identities.join() || stageId !== (await directoryId(stage)))
        throw new Error(stale);
      signal?.throwIfAborted();
      operation?.commit?.();
      await moveDirectoryIfVacant(stage, target.directory, this.linuxRename);
      return review;
    } catch (error) {
      if ((await directoryId(stage).catch(() => undefined)) === stageId) await reclaimLocalTree(stage);
      throw error;
    }
  }
}
