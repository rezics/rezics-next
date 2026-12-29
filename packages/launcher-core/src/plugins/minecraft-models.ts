import {
  isMinecraftModelScope,
  type MinecraftLoader,
  type MinecraftModelProvider,
  type MinecraftModelsListing,
  type MinecraftModelPreview,
  type MinecraftModelToggle,
  type ModrinthPackPreview,
} from '@rezics/launcher-contract';
import { randomUUID } from 'node:crypto';
import type { BigIntStats } from 'node:fs';
import { link, open, unlink } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { hashArtifactFile } from '../artifact.ts';
import { pathOverlaps } from '../instances.ts';
import { pathnameId } from '../storage.ts';
import { forbidden } from './minecraft-models-privacy.ts';
import {
  checkedFolder,
  disabled,
  ensureFolder,
  formatOf,
  hash,
  modelId,
  occupied,
  portable,
  snapshot,
  vacant,
  type ModelTarget,
  type Tree,
} from './minecraft-models-folder.ts';
import { changed, identity, infoAt, inspectResource, regular, stamp, unsafe } from './minecraft-models-review.ts';

type ReadPack = () => Promise<ModrinthPackPreview | null>;
type Access = <T>(
  id: string,
  work: (game: string, loader: MinecraftLoader, readPack: ReadPack) => Promise<T>,
) => Promise<T>;
type Resolver = (instanceId: string, providerId: string) => Promise<MinecraftModelProvider | undefined>;
type Input = string | MinecraftModelToggle;
const ysm: MinecraftModelProvider = {
  id: 'ysm',
  title: 'Yes Steve Model',
  modId: 'yes_steve_model',
  folder: 'config/yes_steve_model/custom',
  format: 'ysm',
};

function selection(target: ModelTarget, tree: Tree, input: Input) {
  const active = tree.mods.filter((mod) => mod.enabled);
  if (active.length !== 1)
    throw new Error('Enable exactly one compatible copy of ' + target.provider.modId + ' in Mods, then refresh.');
  const mod = active[0]!;
  if (typeof input === 'string') {
    if (
      !isAbsolute(input) ||
      resolve(input) !== input ||
      pathOverlaps(target.root, input) ||
      input.split(/[\\/]/u).some((part) => forbidden.test(part) || /^yes_steve_model$/iu.test(part)) ||
      (process.platform === 'win32' && !/^[a-z]:\\/iu.test(input))
    ) {
      throw new Error('Choose an original local file outside Library storage and protected model folders.');
    }
    const name = basename(input).replace(/\.(zip|ysm)$/iu, (ext) => ext.toLowerCase());
    const format = formatOf(name, target.provider);
    if (!format || disabled.test(name) || !portable(name))
      throw new Error('Choose a supported resource with a portable name.');
    vacant(tree, name);
    return { mod, name, format, source: input, action: 'import' } as const;
  }
  const file = tree.files.find((item) => item.name === input.name);
  if (file?.owner === 'pack') throw new Error('Use Modrinth Packs to manage this resource.');
  if (
    file?.owner !== 'local' ||
    file.format === 'folder' ||
    typeof input.enabled !== 'boolean' ||
    file.enabled === input.enabled ||
    file.revision !== input.revision
  )
    throw new Error(changed);
  const name = input.enabled ? file.name.replace(disabled, '') : file.name + '.disabled';
  return {
    mod,
    name,
    format: file.format,
    source: join(tree.folder, file.name),
    action: input.enabled ? 'enable' : 'disable',
  } as const;
}

async function review(target: ModelTarget, tree: Tree, input: Input, signal: AbortSignal) {
  const { mod, name, format, source, action } = selection(target, tree, input);
  const { original, details } = await inspectResource(
    source,
    target.provider,
    format,
    signal,
    undefined,
    action === 'disable',
  );
  const preview: MinecraftModelPreview = {
    action,
    provider: target.provider,
    mod,
    name,
    modelId: modelId(name),
    format,
    ...details,
  };
  const revision = hash(tree.base, tree.ids, input, stamp(original), preview);
  return { preview, revision, source, original };
}

async function same(path: string, original: BigIntStats, links: bigint) {
  const current = await infoAt(path);
  return (
    current?.isFile() &&
    identity(current) === identity(original) &&
    current.nlink === links &&
    current.mtimeNs === original.mtimeNs &&
    current.size === original.size
  );
}

async function publish(source: string, original: BigIntStats, destination: string, folder: BigIntStats) {
  async function matches() {
    const current = await checkedFolder(dirname(destination), folder.dev);
    return !!current && identity(current) === identity(folder);
  }
  const before = await infoAt(source);
  if (
    !(await matches()) ||
    dirname(source) !== dirname(destination) ||
    !regular(before) ||
    stamp(before) !== stamp(original)
  ) {
    throw new Error(changed);
  }
  // Never replace a file that appeared between the scan and publication.
  try {
    await link(source, destination);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST') throw new Error(occupied);
    throw new Error('Could not publish this resource. Check folder access and hard link support.');
  }
  try {
    if (!(await matches()) || !(await same(source, original, 2n)) || !(await same(destination, original, 2n)))
      throw new Error(changed);
    await unlink(source);
  } catch (error) {
    if ((await matches()) && (await same(destination, original, 2n))) await unlink(destination);
    throw error;
  }
}

export class MinecraftModels {
  constructor(
    private readonly root: string,
    private readonly access: Access,
    private readonly resolveProvider?: Resolver,
  ) {}

  private async provider(id: string, providerId: string) {
    if (providerId === ysm.id) return { ...ysm };
    const resolved = await this.resolveProvider?.(id, providerId);
    if (
      !resolved ||
      resolved.id !== providerId ||
      resolved.format !== 'zip' ||
      !isMinecraftModelScope(resolved.modId, resolved.folder)
    ) {
      throw new Error('This resource provider is unavailable. Check its extension and permissions.');
    }
    const { title, modId, folder, revision } = resolved;
    return { id: providerId, title, modId, folder, format: 'zip' as const, ...(revision && { revision }) };
  }

  private run<T>(id: string, providerId: string, use: (target: ModelTarget, tree: Tree) => Promise<T>) {
    return this.access(pathnameId(id), async (game, loader, readPack) => {
      const provider = await this.provider(id, providerId);
      const target = { id, game, loader, readPack, root: this.root, provider };
      return use(target, await snapshot(target));
    });
  }

  read(id: string, providerId = 'ysm'): Promise<MinecraftModelsListing> {
    return this.run(id, providerId, async ({ provider }, { exists, files, mods }) => ({
      provider,
      exists,
      files,
      mods,
    }));
  }

  inspect(id: string, providerId: string, input: Input, signal: AbortSignal) {
    return this.run(id, providerId, async (target, tree) => {
      const { preview, revision } = await review(target, tree, input, signal);
      return { preview, revision };
    });
  }

  apply(id: string, providerId: string, input: Input, revision: string, signal: AbortSignal) {
    return this.run(id, providerId, async (target, tree) => {
      const checked = await review(target, tree, input, signal);
      if (checked.revision !== revision) throw new Error(changed);
      const { source, original, preview } = checked;
      const destination = join(tree.folder, preview.name);
      const recheck = async (ids: string[]) => {
        signal.throwIfAborted();
        const current = await snapshot(target);
        if (
          current.base !== tree.base ||
          hash(current.ids) !== hash(ids) ||
          hash(await this.provider(id, providerId)) !== hash(target.provider)
        )
          throw new Error(changed);
        selection(target, current, input);
        signal.throwIfAborted();
      };
      await recheck(tree.ids);
      if (typeof input !== 'string') {
        const parent = await checkedFolder(dirname(source), tree.instance.dev);
        if (!parent) throw new Error(changed);
        return publish(source, original, destination, parent);
      }
      const ids = await ensureFolder(target, tree);
      const folder = await checkedFolder(tree.folder, tree.instance.dev);
      if (!folder || identity(folder) !== ids.at(-1)) throw new Error(unsafe);
      signal.throwIfAborted();
      const stage = join(tree.folder, '.rezics-model-' + randomUUID() + '.tmp');
      const handle = await open(stage, 'wx', 0o600);
      let created: BigIntStats | undefined;
      try {
        created = await handle.stat({ bigint: true });
        const copied = await inspectResource(source, target.provider, preview.format, signal, handle);
        if (stamp(copied.original) !== stamp(original) || copied.details.sha256 !== preview.sha256)
          throw new Error(changed);
        await handle.sync();
        const staged = await handle.stat({ bigint: true });
        if (!regular(staged) || staged.size !== BigInt(preview.bytes)) throw new Error(changed);
        await handle.close();
        if ((await hashArtifactFile(stage, preview.bytes, 'sha256', signal)) !== preview.sha256)
          throw new Error(changed);
        await recheck(ids);
        await publish(stage, staged, destination, folder);
      } finally {
        await handle.close();
        const parent = await checkedFolder(tree.folder, tree.instance.dev);
        const info = parent && identity(parent) === identity(folder) ? await infoAt(stage) : undefined;
        if (created && regular(info) && identity(created) === identity(info)) await unlink(stage);
      }
    });
  }

  openFolder(id: string, providerId: string, openPath: (folder: string) => Promise<string>) {
    return this.run(id, providerId, async (target, tree) => {
      const folder = await checkedFolder(tree.folder, tree.instance.dev);
      if (
        !tree.exists ||
        !folder ||
        identity(folder) !== tree.ids.at(-1) ||
        hash(await this.provider(id, providerId)) !== hash(target.provider)
      )
        throw new Error(changed);
      if (await openPath(tree.folder)) throw new Error('Could not open the resource folder.');
    });
  }
}
