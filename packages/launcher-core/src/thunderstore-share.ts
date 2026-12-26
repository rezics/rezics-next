import { isPortableFilename, isThunderstoreName } from '@rezics/launcher-contract';
import { buffer } from 'node:stream/consumers';
import * as v from 'valibot';
import { ZipFile } from 'yazl';
import { revisionOf } from './extensions/registry.ts';
import type { ManualModRequirement } from './manual-mod-acquisition.ts';
import { digest, parsePin, readArchive, readArchiveFile, ThunderstorePaths } from './thunderstore-package.ts';

export const slug = v.pipe(v.string(), v.check(isThunderstoreName, 'Choose a portable community and profile name.'));
export const sha256 = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/u));
const part = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const portableMod = v.strictObject({
  name: v.string(),
  version: v.strictObject({ major: part, minor: part, patch: part }),
  source: v.literal('Thunderstore'),
  enabled: v.literal(true, 'Profiles with disabled packages are unsupported. No packages were enabled.'),
  bytes: v.pipe(v.number(), v.safeInteger(), v.minValue(1), v.maxValue(256 * 1024 ** 2)),
  sha256,
  dependencies: v.pipe(v.array(v.string()), v.maxLength(256)),
  loaderRoot: v.optional(v.string()),
});
const recipe = 'rezics.thunderstore.bepinex/1';
const portableManifest = v.strictObject({
  profileName: slug,
  community: slug,
  mods: v.pipe(v.array(portableMod), v.minLength(1), v.maxLength(256)),
  rezics: v.strictObject({
    recipe: v.literal(recipe, 'Unsupported Thunderstore layout recipe.'),
    roots: v.pipe(v.array(v.string()), v.minLength(1), v.maxLength(256)),
    inputSha256: sha256,
    outputSha256: sha256,
  }),
});

export type PackagePin = {
  pin: string;
  bytes: number;
  sha256: string;
  dependencies: string[];
  loaderRoot?: string | undefined;
};
export type FileDigest = { path: string; bytes: number; sha256: string };
export type Portable = Awaited<ReturnType<typeof readPortable>>;
export function treeDigest(files: FileDigest[]) {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : 1));
  return revisionOf(sorted.map(({ path, bytes, sha256 }) => [path, bytes, sha256]));
}

function inputDigest(community: string, roots: string[], packages: PackagePin[], config: FileDigest[]) {
  return revisionOf(
    recipe,
    community,
    roots,
    packages.map((pkg) => [pkg.pin, pkg.bytes, pkg.sha256, pkg.dependencies, pkg.loaderRoot ?? null]),
    treeDigest(config),
  );
}

// Compute the exported tree from the original package defaults and the explicitly shared config.
// The player's unselected overrides must never influence a portable fingerprint.
export function sharedTree(base: FileDigest[], config: FileDigest[]) {
  const files = new Map(base.map((file) => [file.path, file]));
  for (const file of config) files.set(file.path, file);
  const paths = new ThunderstorePaths();
  for (const path of files.keys()) paths.add(path, 'shared profile');
  return treeDigest([...files.values()]);
}

export async function readPortable(file: string, signal?: AbortSignal) {
  const bytes = await readArchiveFile(file, 16 * 1024 ** 2);
  const entries = await readArchive(bytes, 'profile.r2z', { entries: 257, expanded: 12 * 1024 ** 2 }, signal);
  const manifest = entries.get('export.r2x');
  if (!manifest || manifest.length > 4 * 1024 ** 2) throw new Error('Expected a portable profile with export.r2x.');
  let metadata: unknown;
  try {
    metadata = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifest));
  } catch {
    throw new Error('Only JSON export.r2x manifests are supported.');
  }
  const { profileName, community, mods, rezics } = v.parse(portableManifest, metadata);
  const packages = mods.map(({ name, version, bytes, sha256, dependencies, loaderRoot }) => {
    const pin = `${name}-${version.major}.${version.minor}.${version.patch}`;
    parsePin(pin);
    if (loaderRoot !== undefined && loaderRoot !== '.') new ThunderstorePaths().add(loaderRoot, pin, true);
    return { pin, bytes, sha256, dependencies, loaderRoot };
  });
  if (new Set(mods.map((mod) => mod.name.toLowerCase())).size !== mods.length) {
    throw new Error('The shared profile lists a package more than once.');
  }
  if (
    packages.reduce((sum, item) => sum + item.bytes, 0) > 512 * 1024 ** 2 ||
    packages.filter((pkg) => pkg.loaderRoot !== undefined).length > 1
  )
    throw new Error('The profile exceeds the archive or loader limit.');
  const byPin = new Map(packages.map((pkg) => [pkg.pin, pkg]));
  const closure = new Set(rezics.roots);
  for (const pin of closure) {
    const pkg = byPin.get(pin);
    if (!pkg) throw new Error(`A required package is absent from the shared profile (${pin}).`);
    for (const dependency of pkg.dependencies) closure.add(dependency);
  }
  const pins = packages.map((pkg) => pkg.pin);
  if ([...closure].some((pin, index) => pin !== pins[index]) || closure.size !== packages.length)
    throw new Error('The shared profile must list exactly the resolved packages in dependency traversal order.');
  entries.delete('export.r2x');
  const files = new Map<string, Buffer>();
  const paths = new ThunderstorePaths();
  let remaining = 8 * 1024 ** 2;
  for (const [source, data] of entries) {
    remaining -= data.length;
    if (!source.startsWith('config/') || remaining < 0)
      throw new Error('A shared profile can only bundle up to 8 MiB under config/.');
    const path = 'BepInEx/' + source;
    paths.add(path, 'shared configuration');
    files.set(path, data);
  }
  const config = [...files].map(([path, data]) => ({ path, ...digest(data) }));
  if (inputDigest(community, rezics.roots, packages, config) !== rezics.inputSha256)
    throw new Error('The declared packages, settings or recipe inputs changed.');
  return { info: { profileName, community, pins, packages, config, ...rezics, ...digest(bytes) }, files };
}

export function thunderstorePage(community: string, pin?: string) {
  const url = 'https://thunderstore.io/c/' + v.parse(slug, community) + '/';
  if (!pin) return url;
  const { id, name } = parsePin(pin);
  return url + 'p/' + id.slice(0, -(name.length + 1)) + '/' + name + '/';
}

export function requirements({ info }: Portable): ManualModRequirement[] {
  return info.packages.map(({ pin, bytes, sha256 }) => {
    const filename = pin + '.zip';
    return {
      id: pin,
      algorithm: 'sha256',
      digest: sha256,
      size: bytes,
      ...(isPortableFilename(filename) && { filename }),
      page: thunderstorePage(info.community, pin),
    };
  });
}

export function sharedConfig(files: Map<string, Buffer>, path: string) {
  const data = files.get(path);
  if (!data) throw new Error(`Missing shared config file (${path}).`);
  return data;
}

export async function portableProfile(
  input: { profile: string; community: string; exportConfig?: string[] | undefined },
  roots: string[],
  packages: PackagePin[],
  base: FileDigest[],
  files: Map<string, { path: string; data: Buffer }>,
) {
  const mods = packages.map(({ pin, bytes, sha256, dependencies, loaderRoot }) => {
    const { id, parts } = parsePin(pin);
    return { name: id, version: parts, enabled: true, source: 'Thunderstore', bytes, sha256, dependencies, loaderRoot };
  });
  const selected = input.exportConfig ?? [];
  if (new Set(selected).size !== selected.length) throw new Error('Select each shared config file once.');
  let remaining = 8 * 1024 ** 2;
  const shared = selected.map((path) => {
    const file = files.get(path);
    if (!path.startsWith('BepInEx/config/') || !file)
      throw new Error(`Select an existing BepInEx/config file (${path}).`);
    remaining -= file.data.length;
    if (remaining < 0) throw new Error('Select at most 8 MiB of configuration to share.');
    return file;
  });
  const config = shared.map(({ path, data }) => ({ path, ...digest(data) }));
  const rezics = {
    recipe,
    roots,
    inputSha256: inputDigest(input.community, roots, packages, config),
    outputSha256: sharedTree(base, config),
  };
  const manifest = Buffer.from(
    JSON.stringify({ profileName: input.profile, community: input.community, mods, rezics }),
  );
  if (manifest.length > 4 * 1024 ** 2) throw new Error('The portable manifest exceeds 4 MiB.');
  const zip = new ZipFile();
  const metadata = { mtime: new Date(1980, 0, 1), mode: 0o100644, forceDosTimestamp: true, compress: false };
  zip.addBuffer(manifest, 'export.r2x', metadata);
  for (const file of shared) zip.addBuffer(file.data, file.path.slice('BepInEx/'.length), metadata);
  zip.end();
  const archive = await buffer(zip.outputStream);
  return { archive, info: { ...rezics, config: selected, ...digest(archive) } };
}
