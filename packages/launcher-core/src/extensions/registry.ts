import {
  extensionIdPattern,
  maxExtensionBytes,
  validateExtensionManifest,
  type ExtensionEdit,
  type ExtensionManifest,
  type ExtensionOrigin,
  type ExtensionReview,
  type ExtensionSource,
  type WorkbenchExtension,
  type WorkbenchState,
} from '@rezics/launcher-contract';
import { createHash, randomUUID } from 'node:crypto';
import { open, readdir, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { lt } from 'semver';
import { checkLocalDirectory, fileInfo, Locks, writeJson } from '../storage.ts';
import { assertGitHubExtensionUpdate, fetchGitHubExtension, isGitHubExtensionSource } from './github.ts';
import { checkScripts } from './runtime.ts';

function sha256(bytes: Uint8Array | string) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function revisionOf(...values: unknown[]) {
  return sha256(JSON.stringify(values));
}

export async function readBounded(file: string, limit: number) {
  const info = await fileInfo(file);
  if (!info?.isFile() || info.size > limit) throw new Error('Choose a regular file within the size limit.');
  const handle = await open(file, 'r');
  try {
    const result = Buffer.alloc(info.size + 1);
    const current = await handle.stat();
    if (
      current.dev !== info.dev ||
      current.ino !== info.ino ||
      !current.isFile() ||
      current.size !== info.size ||
      (await handle.read(result, 0, result.length, 0)).bytesRead !== info.size
    ) {
      throw new Error('This file changed. Review it again.');
    }
    return result.subarray(0, info.size);
  } finally {
    await handle.close();
  }
}

function parse(bytes: Uint8Array) {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('Expected a UTF-8 JSON extension manifest.');
  }
  return validateExtensionManifest(value);
}

export async function validateExtensionFile(file: string) {
  if (typeof file !== 'string' || !isAbsolute(file)) throw new Error('Choose an absolute extension file path.');
  const bytes = await readBounded(file, maxExtensionBytes);
  const source = { kind: 'file' as const, sha256: sha256(bytes) };
  const manifest = parse(bytes);
  await checkScripts(manifest);
  return { manifest, source, bytes };
}

export async function packExtension(manifest: string, file: string) {
  if (!isAbsolute(file) || !file.endsWith('.rezext')) throw new Error('Choose a new .rezext file.');
  const input = await validateExtensionFile(manifest);
  // Export the validated document only. Never walk the author's directory.
  const bytes = Buffer.from(JSON.stringify(input.manifest));
  await writeFile(file, bytes, { flag: 'wx', flush: true });
  return { id: input.manifest.id, version: input.manifest.version, file, sha256: sha256(bytes) };
}

type Saved = { content: string; source: ExtensionOrigin; enabled: boolean; settings: Record<string, boolean> };
type Settings = { safeMode: boolean; favorites: string[] };
const maximumInstalled = 48;

function checkId(id: string) {
  if (typeof id !== 'string' || !extensionIdPattern.test(id)) throw new Error('Choose a valid extension ID.');
  return id;
}

function checkFavorites(ids: string[]) {
  if (!Array.isArray(ids) || ids.length > 100 || new Set(ids).size !== ids.length) {
    throw new Error('Choose up to 100 distinct favorite extensions.');
  }
  return ids.map(checkId);
}

function settingsFor(manifest: ExtensionManifest, previous?: Record<string, boolean>) {
  return Object.fromEntries(
    (manifest.contributes.settings ?? []).map((setting) => {
      const value = previous?.[setting.id];
      return [setting.id, typeof value === 'boolean' ? value : setting.default];
    }),
  );
}

function verifyUpdate(previous: WorkbenchExtension, source: ExtensionOrigin, manifest: ExtensionManifest) {
  if (source.kind !== previous.source.kind)
    throw new Error('Remove the installed extension before changing its source.');
  if (source.kind === 'github' && previous.source.kind === 'github') {
    assertGitHubExtensionUpdate(previous.source, source);
    if (
      lt(manifest.version, previous.manifest.version) ||
      (manifest.version === previous.manifest.version && previous.source.sha256 !== source.sha256)
    ) {
      throw new Error('Choose a newer GitHub release for this extension.');
    }
  }
}

export class ExtensionRegistry {
  private readonly directory: string;
  private readonly preferences: string;
  private readonly queue = new Locks();

  constructor(
    root: string,
    private readonly fetcher: typeof fetch,
  ) {
    this.directory = join(root, 'workbench');
    this.preferences = join(this.directory, 'preferences.json');
  }

  private path(id: string) {
    return join(this.directory, 'extension-' + checkId(id) + '.json');
  }

  private async read(id: string) {
    const path = this.path(id);
    if (!(await fileInfo(path))) return;
    const saved = JSON.parse((await readBounded(path, maxExtensionBytes * 2)).toString()) as Saved;
    if (
      typeof saved.enabled !== 'boolean' ||
      typeof saved.content !== 'string' ||
      (saved.source.kind !== 'file' && !isGitHubExtensionSource(saved.source))
    ) {
      throw new Error('Invalid installed extension.');
    }
    const bytes = Buffer.from(saved.content, 'base64');
    if (bytes.length > maxExtensionBytes || saved.source.sha256 !== sha256(bytes)) {
      throw new Error('The installed extension has changed.');
    }
    const manifest = parse(bytes);
    if (manifest.id !== id) throw new Error('The extension ID does not match its installation.');
    const extension: WorkbenchExtension = {
      manifest,
      source: saved.source,
      enabled: saved.enabled,
      settings: settingsFor(manifest, saved.settings),
      revision: revisionOf(saved),
    };
    return { saved, extension };
  }

  private async readSettings(): Promise<Settings> {
    if (!(await fileInfo(this.preferences))) return { favorites: [], safeMode: false };
    const settings = JSON.parse((await readBounded(this.preferences, 16 * 1024)).toString());
    if (typeof settings.safeMode !== 'boolean') throw new Error('Invalid workbench preferences.');
    return { safeMode: settings.safeMode, favorites: checkFavorites(settings.favorites) };
  }

  private async installedIds() {
    if (!(await fileInfo(this.directory))) return [];
    return (await readdir(this.directory))
      .filter((name) => name.startsWith('extension-') && name.endsWith('.json'))
      .map((name) => name.slice(10, -5))
      .sort();
  }

  private async repairData(id: string) {
    const file = id === 'preferences' ? this.preferences : this.path(id);
    const bytes = await readBounded(file, maxExtensionBytes * 2);
    return { file, bytes, revision: revisionOf(id, sha256(bytes)) };
  }

  private async quarantine(id: string, revision: string) {
    // Refuse healthy records even if the caller knows a digest. Never move links or unlimited data.
    const state = await this.snapshot();
    const data = await this.repairData(id);
    if (!state.repairs?.some((entry) => entry.id === id && entry.revision === revision) || data.revision !== revision) {
      throw new Error('This record changed. Review the damaged files again.');
    }
    await writeFile(join(this.directory, 'quarantine-' + id + '-' + randomUUID() + '.bak'), data.bytes, {
      mode: 0o600,
      flag: 'wx',
      flush: true,
    });
    if ((await this.repairData(id)).revision !== revision) throw new Error('This record changed during recovery.');
    if (id === 'preferences') {
      // Remain suspended even across a restart until the player explicitly resumes extensions.
      await writeJson(data.file, { safeMode: true, favorites: [] });
    } else await unlink(data.file);
  }

  private async snapshot(): Promise<WorkbenchState> {
    await checkLocalDirectory(this.directory, 'workbench');
    const issues: string[] = [];
    const repairs: NonNullable<WorkbenchState['repairs']> = [];
    const offerRepair = async (id: string) => {
      const data = await this.repairData(id).catch(() => undefined);
      if (data) repairs.push({ id, revision: data.revision });
    };
    const settings = await this.readSettings().catch(async () => {
      issues.push('Preferences could not be read. Extensions have been suspended.');
      await offerRepair('preferences');
      return { favorites: [], safeMode: true };
    });
    const ids = await this.installedIds();
    if (ids.length > maximumInstalled) issues.push('Too many installed extensions. Remove unused extensions.');
    const extensions: WorkbenchExtension[] = [];
    for (const id of ids.slice(0, maximumInstalled)) {
      try {
        const current = await this.read(id);
        if (current) extensions.push(current.extension);
      } catch {
        issues.push('Could not load ' + id + '. Check its installation in the workbench folder.');
        if (extensionIdPattern.test(id)) await offerRepair(id);
      }
    }
    return {
      ...settings,
      safeMode: settings.safeMode || process.env.REZICS_LAUNCHER_SAFE_MODE === '1',
      extensions,
      issues,
      ...(repairs.length && { repairs }),
    };
  }

  list() {
    return this.withSnapshot(async (state) => state);
  }

  withSnapshot<T>(use: (state: WorkbenchState) => Promise<T>) {
    return this.queue.run('registry', async () => use(await this.snapshot()));
  }

  async review(source: ExtensionSource, signal?: AbortSignal, revision?: string): Promise<ExtensionReview> {
    signal?.throwIfAborted();
    if (source.kind !== 'github' && source.kind !== 'file') throw new Error('Choose GitHub or a local extension file.');
    const updateId = source.kind === 'github' ? source.updateId : undefined;
    // Resolve the pinned source locally. Keep the registry available during the network request.
    const update =
      updateId === undefined
        ? undefined
        : await this.queue.run(
            'registry',
            async () => {
              await checkLocalDirectory(this.directory, 'workbench');
              const installed = (await this.read(updateId))?.extension;
              if (installed?.source.kind !== 'github')
                throw new Error('Choose an installed GitHub extension to update.');
              return { source: installed.source, revision: installed.revision };
            },
            signal,
          );
    const result =
      source.kind === 'github'
        ? await fetchGitHubExtension(source.url, {
            ...(source.sha256 !== undefined && { sha256: source.sha256 }),
            fetch: this.fetcher,
            ...(signal && { signal }),
            ...(update && { previous: update.source }),
          })
        : await validateExtensionFile(source.file);
    const { manifest } = result;
    if (update && manifest.id !== updateId) throw new Error('This GitHub release belongs to another extension.');
    if (source.kind === 'github') await checkScripts(manifest);
    return this.queue.run(
      'registry',
      async () => {
        await checkLocalDirectory(this.directory, 'workbench');
        const previous = (await this.read(manifest.id))?.extension;
        if (update && previous?.revision !== update.revision)
          throw new Error('The extension changed. Check for updates again.');
        if (previous) verifyUpdate(previous, result.source, manifest);
        else if ((await this.installedIds()).length >= maximumInstalled)
          throw new Error('Remove an extension to make space.');
        const review: ExtensionReview = {
          manifest,
          source: result.source,
          revision: revisionOf(manifest.id, result.source, previous?.revision),
          ...(previous && { replaces: previous.manifest.version }),
        };
        if (revision !== undefined) {
          if (revision !== review.revision)
            throw new Error('The extension or its installation changed. Review it again.');
          const saved: Saved = {
            content: Buffer.from(result.bytes).toString('base64'),
            source: result.source,
            enabled: previous?.enabled ?? true,
            settings: settingsFor(manifest, previous?.settings),
          };
          signal?.throwIfAborted();
          await writeJson(this.path(manifest.id), saved);
        }
        return review;
      },
      signal,
    );
  }

  async favorites() {
    return this.queue.run('registry', async () => {
      await checkLocalDirectory(this.directory, 'workbench');
      return (await this.readSettings()).favorites;
    });
  }

  edit(change: ExtensionEdit, expectedFavorites?: string[]) {
    return this.queue.run('registry', async () => {
      await checkLocalDirectory(this.directory, 'workbench');
      if (change.action === 'quarantine') {
        await this.quarantine(change.id, change.revision);
      } else if (change.action === 'safe-mode' || change.action === 'favorites') {
        const settings = await this.readSettings();
        if (change.action === 'safe-mode') {
          if (typeof change.enabled !== 'boolean') throw new Error('Choose a safe mode state.');
          settings.safeMode = change.enabled;
        } else {
          if (expectedFavorites && JSON.stringify(settings.favorites) !== JSON.stringify(expectedFavorites)) {
            throw new Error('Local favorites changed. Preview sync again.');
          }
          settings.favorites = checkFavorites(change.ids);
        }
        await writeJson(this.preferences, settings);
      } else {
        const current = await this.read(change.id);
        if (!current || current.extension.revision !== change.revision) {
          throw new Error('The extension changed. Refresh the installed list.');
        }
        const { saved, extension } = current;
        if (change.action === 'remove') await unlink(this.path(change.id));
        else {
          if (change.action === 'configure') {
            if (
              typeof change.key !== 'string' ||
              !Object.hasOwn(extension.settings, change.key) ||
              typeof change.value !== 'boolean'
            )
              throw new Error('Choose an available extension setting.');
            saved.settings = { ...extension.settings, [change.key]: change.value };
          } else if (change.action === 'enable' || change.action === 'disable')
            saved.enabled = change.action === 'enable';
          else throw new Error('Choose an extension action.');
          await writeJson(this.path(change.id), saved);
        }
      }
      return this.snapshot();
    });
  }
}
