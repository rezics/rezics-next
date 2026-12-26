import { isPortableFilename } from '@rezics/launcher-contract';
import { lstat, mkdir, mkdtemp, opendir, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { buffer } from 'node:stream/consumers';
import * as v from 'valibot';
import { ZipFile } from 'yazl';
import { moveDirectoryIfVacant, type LinuxDirectoryRename } from './directory-move.ts';
import { identityOf, importInfo } from './extensions/mod-files.ts';
import { readBounded, revisionOf } from './extensions/registry.ts';
import { fileInfo, reclaimLocalTree } from './storage.ts';
import { digest, packageSource, parsePin, readThunderstorePackage, ThunderstorePaths } from './thunderstore-package.ts';

const slug = v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9_-]{0,63}$/u), v.check(isPortableFilename));
const requestSchema = v.strictObject({
  community: slug,
  profile: slug,
  roots: v.pipe(v.array(v.string()), v.minLength(1), v.maxLength(256)),
  packages: v.pipe(v.array(packageSource), v.minLength(1), v.maxLength(256)),
  copyConfigFrom: v.optional(slug),
  exportConfig: v.optional(v.pipe(v.array(v.string()), v.maxLength(256))),
});

export type ThunderstoreRequest = v.InferOutput<typeof requestSchema>;
export type ThunderstoreReview = Awaited<ReturnType<ThunderstoreProfiles['review']>>;
type OverlayFile = {
  path: string;
  pin?: string;
  source: string;
  action: 'install' | 'seed' | 'preserve';
  data: Buffer;
};
const config = 'BepInEx/config/';
const stale = 'The Thunderstore request, inputs or profile folder changed. Review the profile again.';

async function directoryId(folder: string) {
  const info = await lstat(folder, { bigint: true });
  if (!info.isDirectory() || relative(folder, await realpath(folder))) {
    throw new Error('Choose a Thunderstore profile folder without links.');
  }
  return identityOf(info);
}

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

async function resolvePackages(input: ThunderstoreRequest, signal?: AbortSignal) {
  const sources = new Map(input.packages.map((source) => [source.pin, source]));
  if (sources.size !== input.packages.length) throw new Error('Provide each Thunderstore archive pin once.');
  const budget = { bytes: 0, expanded: 0, entries: 0 };
  const paths = new ThunderstorePaths();
  const files = new Map<string, OverlayFile>();
  const records = [];
  let loader: string | undefined;

  // Insert each exact pin once. Repeated edges and cycles cannot trigger repeated reads.
  const selected = new Map<string, string>();
  function select(pin: string) {
    const key = parsePin(pin).id.toLowerCase();
    const prior = selected.get(key);
    if (prior && prior !== pin) throw new Error(`Conflicting Thunderstore pins ${prior} and ${pin}.`);
    selected.set(key, pin);
  }
  for (const pin of input.roots) select(pin);
  for (const pin of selected.values()) {
    signal?.throwIfAborted();
    const source = sources.get(pin);
    if (!source) throw new Error(`Missing the exact Thunderstore archive for ${pin}.`);
    if (source.loaderRoot !== undefined) {
      if (loader) throw new Error(`Choose one BepInEx loader. Both ${pin} and ${loader} declare a loader root.`);
      loader = pin;
    }
    const pkg = await readThunderstorePackage(source, budget, signal);
    records.push(pkg.record);
    for (const dependency of pkg.record.dependencies) select(dependency);
    for (const { source, path, seed, data } of pkg.files) {
      paths.add(path, pin);
      files.set(path, { path, pin, source, action: seed ? 'seed' : 'install', data });
    }
  }
  if (!files.size) throw new Error('The selected packages contain no profile files.');
  return { records, files, paths };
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

// This portable profile carries exact pins and only the configuration files chosen for sharing.
async function portableProfile(input: ThunderstoreRequest, pins: string[], files: Map<string, OverlayFile>) {
  const mods = pins.map((pin) => {
    const { id, parts } = parsePin(pin);
    return { name: id, version: parts, enabled: true, source: 'Thunderstore' };
  });
  const manifest = { profileName: input.profile, community: input.community, mods };
  const selected = input.exportConfig ?? [];
  if (new Set(selected).size !== selected.length) throw new Error('Select each shared config file once.');
  let remaining = 8 * 1024 ** 2;
  const shared = selected.map((path) => {
    const file = files.get(path);
    if (!path.startsWith(config) || !file) throw new Error(`Select an existing BepInEx/config file (${path}).`);
    remaining -= file.data.length;
    if (remaining < 0) throw new Error('Select at most 8 MiB of configuration to share.');
    return file;
  });

  const zip = new ZipFile();
  const metadata = { mtime: new Date(1980, 0, 1), mode: 0o100644, forceDosTimestamp: true };
  zip.addBuffer(Buffer.from(JSON.stringify(manifest)), 'export.r2x', metadata);
  for (const file of shared) zip.addBuffer(file.data, file.path.slice('BepInEx/'.length), metadata);
  zip.end();
  return buffer(zip.outputStream);
}

async function plan(root: string, request: ThunderstoreRequest, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const input = v.parse(requestSchema, request);
  const target = await location(root, input);
  const selection = await resolvePackages(input, signal);
  if (input.copyConfigFrom) await preserveConfig(join(target.folder, input.copyConfigFrom), selection, signal);
  const { files, records } = selection;
  const portable = await portableProfile(
    input,
    records.map((pkg) => pkg.pin),
    files,
  );
  const output = [...files.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
  const summary = {
    community: input.community,
    profile: input.profile,
    roots: input.roots,
    copyConfigFrom: input.copyConfigFrom,
    files: output.map(({ data, ...file }) => ({ ...file, ...digest(data) })),
    portable: { config: input.exportConfig ?? [], ...digest(portable) },
  };
  const detail = { ...summary, directory: target.directory, packages: records };
  const revision = revisionOf('thunderstore-v1', target.identities, detail);
  const review = { ...detail, revision };
  // Do not include personal archive paths or the Launcher data directory in the saved receipt.
  const lock = { ...summary, revision, packages: records.map(({ file: _file, ...pkg }) => pkg) };
  return { target, input, review, lock, output, portable };
}

export class ThunderstoreProfiles {
  constructor(
    private readonly root: string,
    private readonly linuxRename?: LinuxDirectoryRename,
  ) {}

  async review(request: ThunderstoreRequest, signal?: AbortSignal) {
    return (await plan(this.root, request, signal)).review;
  }

  async apply(request: ThunderstoreRequest, revision: string, signal?: AbortSignal) {
    const { target, input, review, lock, output, portable } = await plan(this.root, request, signal);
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
      for (const file of output) {
        signal?.throwIfAborted();
        const destination = join(stage, 'overlay', file.path);
        await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
        await writeFile(destination, file.data, options);
      }
      await writeFile(join(stage, 'profile.r2z'), portable, options);
      await writeFile(join(stage, 'lock.json'), JSON.stringify(lock, null, 2), options);
      const current = await location(this.root, input);
      if (identities.join() !== current.identities.join() || stageId !== (await directoryId(stage)))
        throw new Error(stale);
      signal?.throwIfAborted();
      await moveDirectoryIfVacant(stage, target.directory, this.linuxRename);
      return review;
    } catch (error) {
      if ((await directoryId(stage).catch(() => undefined)) === stageId) await reclaimLocalTree(stage);
      throw error;
    }
  }
}
