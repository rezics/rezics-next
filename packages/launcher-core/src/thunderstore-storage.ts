import { lstat, opendir, realpath } from 'node:fs/promises';
import { join, relative } from 'node:path';
import * as v from 'valibot';
import { hashArtifactFile } from './artifact.ts';
import { identityOf, importInfo } from './extensions/mod-files.ts';
import { readBounded } from './extensions/registry.ts';
import { fileInfo } from './storage.ts';
import { ThunderstorePaths } from './thunderstore-package.ts';
import { type FileDigest, readPortable, sha256, slug, treeDigest } from './thunderstore-share.ts';

export const profileKey = v.strictObject({ community: slug, profile: slug });
export type ProfileKey = v.InferOutput<typeof profileKey>;

export async function directoryId(folder: string) {
  const info = await lstat(folder, { bigint: true });
  if (!info.isDirectory() || relative(folder, await realpath(folder))) {
    throw new Error('Choose a Thunderstore profile folder without links.');
  }
  return identityOf(info);
}

// Discovery reads names only. A damaged receipt must not hide the other profiles.
export async function listProfiles(root: string) {
  const home = join(root, 'thunderstore');
  const keys: ProfileKey[] = [];
  if (!(await fileInfo(home))) return keys;
  await directoryId(home);
  for await (const community of await opendir(home)) {
    if (!community.isDirectory() || !v.is(slug, community.name)) continue;
    const folder = join(home, community.name);
    await directoryId(folder);
    for await (const entry of await opendir(folder)) {
      if (entry.isDirectory() && v.is(slug, entry.name)) keys.push({ community: community.name, profile: entry.name });
    }
  }
  return keys.sort((a, b) => a.community.localeCompare(b.community) || a.profile.localeCompare(b.profile));
}

const receipt = v.object({
  community: slug,
  profile: slug,
  overlaySha256: sha256,
  portable: v.object({ sha256 }),
  files: v.pipe(
    v.array(
      v.object({
        path: v.string(),
        bytes: v.pipe(v.number(), v.safeInteger(), v.minValue(0), v.maxValue(128 * 1024 ** 2)),
        sha256,
        pin: v.optional(v.string()),
        action: v.picklist(['install', 'seed', 'preserve', 'import']),
      }),
    ),
    v.minLength(1),
    v.maxLength(22_048),
  ),
});

export async function profileReceipt(root: string, key: ProfileKey) {
  const { community, profile } = v.parse(profileKey, key);
  let directory = root;
  for (const name of ['thunderstore', community, profile]) {
    directory = join(directory, name);
    await directoryId(directory);
  }
  const path = join(directory, 'lock.json');
  if ((await importInfo(path))?.links !== 1) throw new Error('The profile receipt is missing or linked.');
  const lock = v.parse(receipt, JSON.parse((await readBounded(path, 64 * 1024 ** 2)).toString()));
  if (lock.profile !== profile || lock.community !== community || treeDigest(lock.files) !== lock.overlaySha256)
    throw new Error('The profile receipt changed or belongs elsewhere.');
  return { directory, lock };
}

export async function readProfile(root: string, key: ProfileKey, signal?: AbortSignal) {
  const { directory, lock } = await profileReceipt(root, key);
  const { info } = await readPortable(join(directory, 'profile.r2z'), signal);
  if (info.sha256 !== lock.portable.sha256 || info.community !== key.community || info.profileName !== key.profile)
    throw new Error('The portable profile changed or belongs elsewhere.');
  const pins = new Set(info.pins);
  const paths = new ThunderstorePaths();
  for (const file of lock.files) {
    paths.add(file.path, 'installed profile');
    const config = file.path.startsWith('BepInEx/config/');
    const preserved = file.action === 'preserve' && (config || file.path === 'doorstop_config.ini');
    const imported = file.action === 'import' && config;
    if (file.pin ? !pins.has(file.pin) : !preserved && !imported)
      throw new Error('A file is missing its Thunderstore package.');
  }
  return { ...key, directory, files: lock.files, overlaySha256: lock.overlaySha256, portable: info };
}

export async function treeFiles(directory: string, signal?: AbortSignal) {
  const files: FileDigest[] = [];
  const paths = new ThunderstorePaths();
  let remaining = 544 * 1024 ** 2;
  let entries = 0;
  async function visit(folder: string, prefix: string) {
    await directoryId(folder);
    for await (const entry of await opendir(folder)) {
      signal?.throwIfAborted();
      if (++entries > 22_048 * 16) throw new Error('The installed tree exceeds the profile entry limit.');
      const path = prefix + entry.name;
      const source = join(folder, entry.name);
      paths.add(path, 'installed profile', entry.isDirectory());
      if (entry.isDirectory()) {
        await visit(source, path + '/');
        continue;
      }
      const info = await importInfo(source);
      if (info?.links !== 1 || files.length >= 22_048 || info.bytes > remaining)
        throw new Error('An installed file is linked or exceeds the size limit.');
      remaining -= info.bytes;
      const sha256 = await hashArtifactFile(source, info.bytes, 'sha256', signal);
      if (!sha256) throw new Error('A profile file changed while reading it.');
      files.push({ path, bytes: info.bytes, sha256 });
    }
  }
  await visit(directory, '');
  return files;
}
