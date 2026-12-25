import type { MinecraftLaunchProfiles, MinecraftSelection } from '@rezics/launcher-contract';
import { type MinecraftFolder, type ResolvedVersion, Version } from '@xmcl/core';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import * as v from 'valibot';
import { checkLocalDirectory, fileInfo, writeJson } from './storage.ts';

const ProfileId = v.pipe(v.string(), v.regex(/^[a-z\d][a-z\d._+-]{0,159}$/iu));
const ProfileIds = v.pipe(v.array(ProfileId), v.minLength(1), v.maxLength(2));
const MetadataPins = v.pipe(
  v.array(v.object({ id: ProfileId, sha256: v.pipe(v.string(), v.regex(/^[a-f\d]{64}$/u)) })),
  v.minLength(1),
  v.maxLength(2),
);
const metadataSizeLimit = 2 * 1024 * 1024;
const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');

export type MinecraftInstallation = {
  versionId: string;
  javaRuntime?: string;
  javaMajor?: number;
  launchMetadata?: v.InferOutput<typeof MetadataPins>;
  loaderOutputsSha256?: string;
};

async function metadataFile(file: string) {
  const entry = await fileInfo(file);
  if (!entry?.isFile() || entry.size > metadataSizeLimit) {
    throw new Error('A Minecraft launch profile is unavailable.');
  }
  return readFile(file);
}

function resolveProfiles(folder: MinecraftFolder, profiles: { id: string; json: string }[]) {
  const hierarchy = profiles.map(({ id, json }, index) => {
    const profile = Version.normalizeVersionJson(json, folder.root);
    if (profile.id !== id || profile.inheritsFrom !== profiles[index + 1]?.id) {
      throw new Error('Minecraft launch profiles do not match the prepared version.');
    }
    return profile;
  });
  return Version.resolve(folder, hierarchy);
}

async function sourceProfile(folder: MinecraftFolder, id: string) {
  const file = folder.getVersionJson(id);
  await checkLocalDirectory(dirname(dirname(file)), 'Minecraft versions');
  await checkLocalDirectory(dirname(file), 'Minecraft version');
  const descriptor = JSON.parse((await metadataFile(file)).toString('utf8'));
  const json = JSON.stringify(descriptor);
  return { descriptor, json, sha256: hash(json) };
}

export async function pinLaunchMetadata(folder: MinecraftFolder, version: ResolvedVersion) {
  const cache = join(folder.root, 'launch-metadata');
  await checkLocalDirectory(cache, 'Minecraft launch metadata');
  const profiles = [];
  for (const id of v.parse(ProfileIds, version.inheritances)) {
    const { descriptor, json, sha256 } = await sourceProfile(folder, id);
    const destination = join(cache, `${sha256}.json`);
    const cached = await metadataFile(destination).catch(() => undefined);
    if (!cached || hash(cached) !== sha256) await writeJson(destination, descriptor);
    profiles.push({ id, json, sha256 });
  }
  const launchMetadata = v.parse(MetadataPins, profiles);
  return { version: resolveProfiles(folder, profiles), launchMetadata };
}

function launchPins(installation: MinecraftInstallation) {
  const pins = v.parse(MetadataPins, installation.launchMetadata);
  if (pins[0]?.id !== installation.versionId) throw new Error('Minecraft launch metadata does not match the instance.');
  return pins;
}

type ProfilePlan = { status: MinecraftLaunchProfiles; replacements?: { file: string; descriptor: unknown }[] };

async function localProfilePlan(
  folder: MinecraftFolder,
  instanceId: string,
  selection: MinecraftSelection,
  installation: MinecraftInstallation,
): Promise<ProfilePlan> {
  if (!installation.launchMetadata) return { status: { state: 'unverified' } };
  const pins = launchPins(installation);
  const cache = join(folder.root, 'launch-metadata');
  await checkLocalDirectory(folder.root, 'Minecraft resources');
  await checkLocalDirectory(cache, 'Minecraft launch metadata');
  const replacements: NonNullable<ProfilePlan['replacements']> = [];
  const profiles: ('game' | 'loader')[] = [];
  const resolved = [];
  for (const { id, sha256 } of pins) {
    const file = join(cache, sha256 + '.json');
    const info = await fileInfo(file);
    if (info && !info.isFile()) return { status: { state: 'unavailable', reason: 'storage' } };
    const bytes = info && info.size <= metadataSizeLimit ? await metadataFile(file) : undefined;
    if (bytes && hash(bytes) === sha256) {
      resolved.push({ id, json: bytes.toString('utf8') });
      continue;
    }
    const source = await sourceProfile(folder, id).catch(() => undefined);
    if (!source || source.sha256 !== sha256) return { status: { state: 'unavailable', reason: 'source' } };
    replacements.push({ file, descriptor: source.descriptor });
    profiles.push(id === selection.version ? 'game' : 'loader');
    resolved.push({ id, json: source.json });
  }
  // Validate the complete inheritance chain before publishing any verified copies.
  resolveProfiles(folder, resolved);
  if (!replacements.length) return { status: { state: 'ready' } };
  const revision = hash(JSON.stringify([instanceId, selection, pins, profiles]));
  return { status: { state: 'repairable', selection, revision, profiles }, replacements };
}

export async function checkLaunchProfiles(
  folder: MinecraftFolder,
  instanceId: string,
  selection: MinecraftSelection,
  installation: MinecraftInstallation,
  revision?: string,
): Promise<MinecraftLaunchProfiles> {
  const plan = await localProfilePlan(folder, instanceId, selection, installation).catch((): ProfilePlan => ({
    status: { state: 'unavailable', reason: 'storage' },
  }));
  if (revision === undefined) return plan.status;
  if (plan.status.state !== 'repairable' || plan.status.revision !== revision || !plan.replacements)
    throw new Error('The installed version or its local files changed. Check the profiles again.');
  try {
    for (const { file, descriptor } of plan.replacements) await writeJson(file, descriptor);
    await readLaunchVersion(folder, installation);
  } catch {
    throw new Error('Could not restore all launch profiles. Check storage access and check the profiles again.');
  }
  return { state: 'ready' };
}

export async function readLaunchVersion(folder: MinecraftFolder, installation: MinecraftInstallation) {
  if (installation.launchMetadata === undefined) return Version.parse(folder, installation.versionId);
  const pins = launchPins(installation);
  const cache = join(folder.root, 'launch-metadata');
  await checkLocalDirectory(cache, 'Minecraft launch metadata');
  const profiles = await Promise.all(
    pins.map(async ({ id, sha256 }) => {
      const bytes = await metadataFile(join(cache, `${sha256}.json`));
      if (hash(bytes) !== sha256) throw new Error('A Minecraft launch profile is damaged.');
      return { id, json: bytes.toString('utf8') };
    }),
  );
  return resolveProfiles(folder, profiles);
}
