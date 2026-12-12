import {
  isPortableFilename,
  type MinecraftLoader,
  type MinecraftModelFile,
  type MinecraftModelMod,
  type MinecraftModelProvider,
  type ModrinthPackPreview,
} from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { mkdir, opendir, realpath } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { maxArtifactSize, readMinecraftMod } from '../artifact.ts';
import { isPortableSaveName } from '../saved-worlds.ts';
import { pathKey } from './modrinth-pack-format.ts';
import { forbidden } from './minecraft-models-privacy.ts';
import { changed, identity, infoAt, maxModelBytes, regular, stamp, unsafe } from './minecraft-models-review.ts';

export type ModelTarget = {
  id: string;
  root: string;
  game: string;
  loader: MinecraftLoader;
  provider: MinecraftModelProvider;
  readPack: () => Promise<ModrinthPackPreview | null>;
};

export const disabled = /\.disabled$/iu;
export const occupied = 'This resource name or model ID is already used or reserved by the installed pack.';
export const maxModels = 512;

export function hash(...parts: unknown[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

export function modelId(name: string) {
  return basename(name)
    .replace(disabled, '')
    .replace(/\.(?:zip|ysm)$/iu, '');
}

export function portable(name: string) {
  return (
    isPortableFilename(name) && isPortableSaveName(name.replace(disabled, '') + '.disabled') && !name.includes('\ufffd')
  );
}

export function formatOf(name: string, provider: MinecraftModelProvider): 'ysm' | 'zip' | undefined {
  const lower = name.replace(disabled, '').toLowerCase();
  if (lower.endsWith('.zip')) return 'zip';
  if (provider.format === 'ysm' && lower.endsWith('.ysm')) return 'ysm';
}

export async function checkedFolder(path: string, dev?: bigint) {
  const info = await infoAt(path);
  if (
    info &&
    (!info.isDirectory() ||
      !info.ino ||
      (dev !== undefined && info.dev !== dev) ||
      relative(path, await realpath(path)))
  )
    throw new Error(unsafe);
  return info;
}

async function names(path: string) {
  const names: string[] = [];
  for await (const entry of await opendir(path)) {
    if (names.length >= 4096) throw new Error('A resource folder exceeds 4,096 entries.');
    names.push(entry.name);
  }
  return names.sort();
}

async function modEvidence(target: ModelTarget, dev: bigint) {
  const { loader, provider, game } = target;
  const mods: MinecraftModelMod[] = [];
  const stamps: string[] = [];
  const folder = join(game, 'mods');
  if (loader !== 'vanilla' && (await checkedFolder(folder, dev))) {
    for (const name of await names(folder)) {
      if (
        !/\.jar(?:\.disabled)?$/iu.test(name) ||
        (loader === 'fabric' && (name.startsWith('.') || !name.replace(disabled, '').endsWith('.jar')))
      )
        continue;
      const file = join(folder, name);
      const info = await infoAt(file);
      if (!regular(info) || info.dev !== dev || info.size > BigInt(maxArtifactSize)) continue;
      const mod = await readMinecraftMod(file, loader).catch(() => undefined);
      if (!mod?.ids.includes(provider.modId)) continue;
      const current = await infoAt(file);
      if (!regular(current) || stamp(current) !== stamp(info)) throw new Error(changed);
      mods.push({ name, version: mod.version, enabled: !disabled.test(name) });
      stamps.push(stamp(info));
    }
  }
  return { mods, stamps };
}

async function rootScope(target: ModelTarget) {
  const { root, game, id } = target;
  if (game !== join(root, 'instances', id, 'game')) throw new Error(unsafe);
  const home = dirname(game);
  if (!(await checkedFolder(root))) throw new Error(unsafe);
  const parent = await checkedFolder(dirname(home));
  if (!parent) throw new Error(unsafe);
  const instance = await checkedFolder(home, parent.dev);
  const record = await infoAt(join(home, 'instance.json'));
  if (!instance || !regular(record) || record.dev !== instance.dev) throw new Error(unsafe);
  await checkedFolder(game, instance.dev);
  await checkedFolder(join(game, 'mods'), instance.dev);
  return { instance, record };
}

async function chain(target: ModelTarget, dev: bigint, create = false) {
  const parts = ['game', ...target.provider.folder.split('/')];
  let path = dirname(target.game);
  const ids: string[] = [];
  for (const part of parts) {
    if ((await names(path)).some((name) => pathKey(name) === pathKey(part) && name !== part)) {
      throw new Error('A resource folder has conflicting spelling or case.');
    }
    path = join(path, part);
    let info = await checkedFolder(path, dev);
    if (!info && create) {
      await mkdir(path);
      info = await checkedFolder(path, dev);
    }
    if (!info) break;
    ids.push(identity(info));
  }
  return { ids, exists: ids.length === parts.length };
}

function packReservations(target: ModelTarget, pack: ModrinthPackPreview | null) {
  const reserved = new Set<string>();
  if (pack) {
    const prefix = pathKey(target.provider.folder) + '/';
    for (const { path } of [...pack.files.filter((file) => file.client === 'required'), ...pack.overrides]) {
      const key = pathKey(path);
      if (prefix.startsWith(key + '/')) throw new Error('The installed pack owns this resource path.');
      if (key.startsWith(prefix)) {
        const part = key.slice(prefix.length);
        reserved.add(part.replace(disabled, ''));
        if (formatOf(part, target.provider)) reserved.add(pathKey(modelId(part)));
      }
    }
  }
  return reserved;
}

export async function snapshot(target: ModelTarget) {
  await rootScope(target);
  const pack = await target.readPack();
  const { instance, record } = await rootScope(target);
  const { provider, game } = target;
  const folder = join(game, provider.folder);
  const { ids, exists } = await chain(target, instance.dev);
  const reserved = packReservations(target, pack);
  const { mods, stamps } = await modEvidence(target, instance.dev);
  const base = hash(
    target.id,
    target.loader,
    provider,
    identity(instance),
    stamp(record),
    mods,
    stamps,
    pack?.versionId,
    [...reserved].sort(),
  );
  const found: MinecraftModelFile[] = [];
  const counts = new Map<string, number>();
  const taken = new Set<string>();
  let total = 0;

  function add(file: MinecraftModelFile) {
    if (found.length >= maxModels) throw new Error('Keep at most 512 resources in this collection.');
    const key = pathKey(file.modelId);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    found.push(file);
  }

  async function visit(path: string, parts: string[], parents: string[]) {
    const entries = await names(path);
    total += entries.length;
    if (total > 8192) throw new Error('The resource tree exceeds 8,192 entries.');
    if (
      parts.length &&
      provider.format === 'ysm' &&
      (entries.includes('ysm.json') ||
        (entries.includes('main.json') && entries.includes('arm.json') && entries.some((n) => /\.png$/iu.test(n))))
    ) {
      const name = parts.join('/');
      const prefix = pathKey(name) + '/';
      add({
        name,
        modelId: parts.at(-1)!,
        format: 'folder',
        enabled: true,
        owner: [...reserved].some((entry) => entry.startsWith(prefix)) ? 'pack' : 'folder',
      });
      return;
    }
    const spellings = new Set<string>();
    for (const name of entries) {
      const key = pathKey(name);
      if (spellings.has(key)) throw new Error('Resolve duplicate resource names differing by case or spelling.');
      spellings.add(key);
      if (forbidden.test(name) || name.startsWith('.')) continue;
      const relative = [...parts, name].join('/');
      const location = join(path, name);
      const info = await infoAt(location);
      const format = formatOf(name, provider);
      if (!parts.length) taken.add(key.replace(disabled, ''));
      if (info?.isDirectory()) {
        if (parts.length >= 16) throw new Error('Resource folders can be nested up to 16 levels.');
        if (!portable(name) || !(await checkedFolder(location, instance.dev))) throw new Error(unsafe);
        await visit(location, [...parts, name], [...parents, identity(info)]);
      } else if (format) {
        const id = modelId(name);
        const file = { name: relative, modelId: id, format, enabled: !disabled.test(name) } as const;
        if (
          !regular(info) ||
          info.dev !== instance.dev ||
          !portable(name) ||
          info.size <= 0n ||
          info.size > BigInt(maxModelBytes)
        ) {
          add({ ...file, owner: 'blocked', reason: 'Linked, empty, oversized or unsupported file' });
          continue;
        }
        const bytes = Number(info.size);
        if (reserved.has(pathKey(relative.replace(disabled, ''))) || reserved.has(pathKey(id))) {
          add({ ...file, bytes, owner: 'pack' });
        } else {
          add({ ...file, bytes, owner: 'local', revision: hash(base, parents, relative, stamp(info)) });
        }
      }
    }
  }

  if (exists) await visit(folder, [], ids);
  const files: MinecraftModelFile[] = found.map((file) =>
    file.owner === 'local' && counts.get(pathKey(file.modelId)) !== 1
      ? { ...file, owner: 'blocked', reason: 'Conflicting model ID' }
      : file,
  );
  return { folder, base, ids, instance, exists, files, mods, reserved, counts, taken };
}

export type Tree = Awaited<ReturnType<typeof snapshot>>;

export function vacant(tree: Tree, name: string) {
  const key = pathKey(name);
  const id = pathKey(modelId(name));
  if (tree.reserved.has(key) || tree.reserved.has(id) || tree.taken.has(key) || tree.counts.has(id))
    throw new Error(occupied);
  if (tree.files.length >= maxModels) throw new Error('This collection already contains 512 resources.');
}

export async function ensureFolder(target: ModelTarget, tree: Tree) {
  const { instance } = await rootScope(target);
  if (identity(instance) !== identity(tree.instance)) throw new Error(changed);
  const current = await chain(target, instance.dev);
  if (hash(current.ids) !== hash(tree.ids)) throw new Error(changed);
  const complete = await chain(target, instance.dev, true);
  if (!complete.exists || tree.ids.some((id, i) => id !== complete.ids[i])) throw new Error(changed);
  return complete.ids;
}
