import {
  extensionIdPattern,
  maxExtensionBytes,
  reviewExtensionPermissions,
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
import { DependencyGraph } from './dependencies.ts';
import { checkOrigin, type ExtensionCatalogue, type RevokedRelease } from './catalogue.ts';
import { assertGitHubExtensionUpdate, fetchGitHubExtension } from './github.ts';
import { ProviderError } from './provider-protocol.ts';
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

async function readExtensionFile(file: string) {
  if (typeof file !== 'string' || !isAbsolute(file)) throw new Error('Choose an absolute extension file path.');
  const bytes = await readBounded(file, maxExtensionBytes);
  const source = { kind: 'file' as const, sha256: sha256(bytes) };
  return { manifest: parse(bytes), source, bytes };
}

export async function validateExtensionFile(file: string) {
  const result = await readExtensionFile(file);
  await checkScripts(result.manifest);
  return result;
}

export async function packExtension(manifest: string, file: string) {
  if (!isAbsolute(file) || !file.endsWith('.rezext')) throw new Error('Choose a new .rezext file.');
  const input = await validateExtensionFile(manifest);
  // Export the validated document only. Never walk the author's directory.
  const bytes = Buffer.from(JSON.stringify(input.manifest));
  await writeFile(file, bytes, { flag: 'wx', flush: true });
  return { id: input.manifest.id, version: input.manifest.version, file, sha256: sha256(bytes) };
}

type Copy = {
  content: string;
  source: ExtensionOrigin;
  settings: Record<string, boolean>;
  permissionVersion: number;
  receipt: string;
};
type Saved = {
  current: Copy;
  previous?: Copy;
  previousReceipt?: string;
  enabled: boolean;
  generation: string;
  checksum: string;
};
// Two base64 documents plus bounded settings, origins and receipts.
const recordLimit = maxExtensionBytes * 3;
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

function verifyUpdate(
  previous: Pick<WorkbenchExtension, 'manifest' | 'source'>,
  source: ExtensionOrigin,
  manifest: ExtensionManifest,
) {
  if (source.kind !== previous.source.kind)
    throw new Error('Remove the installed extension before changing its source.');
  if (source.kind === 'github' && previous.source.kind === 'github') {
    assertGitHubExtensionUpdate(previous.source, source);
    if (
      lt(manifest.version, previous.manifest.version) ||
      (manifest.version === previous.manifest.version && previous.source.tag !== source.tag)
    ) {
      throw new Error('Choose a newer GitHub release for this extension.');
    }
  }
}

function sealCopy(
  content: string,
  source: ExtensionOrigin,
  manifest: ExtensionManifest,
  settings: Copy['settings'],
): Copy {
  const grants = reviewExtensionPermissions(manifest);
  return {
    content,
    source,
    settings,
    permissionVersion: grants.version,
    receipt: revisionOf(source, settings, grants),
  };
}

function readCopy(id: string, copy: Copy) {
  const { source, content, settings } = copy;
  if (typeof content !== 'string') throw new Error('Invalid installed extension.');
  const bytes = Buffer.from(content, 'base64');
  if (bytes.length > maxExtensionBytes || bytes.toString('base64') !== content || source.sha256 !== sha256(bytes)) {
    throw new Error('The installed extension has changed.');
  }
  const manifest = parse(bytes);
  checkOrigin(source, manifest, bytes.length);
  if (manifest.id !== id || (source.kind === 'github' && source.tag.replace(/^v/u, '') !== manifest.version)) {
    throw new Error('The extension does not match its recorded origin.');
  }
  const expected = sealCopy(content, source, manifest, settingsFor(manifest, settings));
  if (JSON.stringify(copy) !== JSON.stringify(expected)) throw new Error('Review the extension permissions again.');
  return manifest;
}

function saveRecord(current: Copy, enabled: boolean, previous?: Copy): Saved {
  // Even reverting settings or rolling back to identical bytes must invalidate outstanding reviews.
  const generation = randomUUID();
  const checksum = revisionOf(generation, enabled, current.receipt, previous?.receipt);
  return { current, enabled, generation, checksum, ...(previous && { previous, previousReceipt: previous.receipt }) };
}

function artifactKey({ id, version }: Pick<ExtensionManifest, 'id' | 'version'>, digest: string) {
  return revisionOf(id, version, digest);
}

const revokedMessage = 'REZICS revoked this extension file. Choose another release.';

export class ExtensionRegistry {
  private readonly directory: string;
  private readonly preferences: string;
  private readonly revocations: string;
  private readonly queue = new Locks();
  private readonly pendingRevocations = new Map<string, RevokedRelease>();
  private readonly running = new Map<AbortController, Set<string>>();

  constructor(
    root: string,
    private readonly fetcher: typeof fetch,
    private readonly catalogue?: ExtensionCatalogue,
  ) {
    this.directory = join(root, 'workbench');
    this.preferences = join(this.directory, 'preferences.json');
    this.revocations = join(this.directory, 'revocations');
  }

  private path(id: string) {
    return join(this.directory, 'extension-' + checkId(id) + '.json');
  }

  private async checkDirectories() {
    await checkLocalDirectory(this.directory, 'workbench');
    await checkLocalDirectory(this.revocations, 'extension revocations');
  }

  private revocationFile(key: string) {
    return join(this.revocations, key + '.json');
  }

  async revoke(release: RevokedRelease) {
    const key = artifactKey(release, release.sha256);
    // Stop admitted scripts immediately, even if a loader still holds the registry lock.
    this.pendingRevocations.set(key, release);
    for (const [controller, keys] of this.running) {
      if (keys.has(key)) controller.abort(new Error(revokedMessage));
    }
    await this.queue.run('registry', async () => {
      try {
        await this.checkDirectories();
        await writeJson(this.revocationFile(key), release);
        this.pendingRevocations.delete(key);
      } catch {
        // Keep enforcing the decision in this host if storage fails.
        throw new Error(
          'REZICS revoked this file. Check profile storage and retry the status check before closing REZICS Library.',
        );
      }
    });
  }

  private async revocation(manifest: ExtensionManifest, source: ExtensionOrigin) {
    const key = artifactKey(manifest, source.sha256);
    const file = this.revocationFile(key);
    const pending = this.pendingRevocations.get(key);
    if (!pending && !(await fileInfo(file))) return;
    try {
      const entry: RevokedRelease = pending ?? JSON.parse((await readBounded(file, 8192)).toString());
      if (
        entry.id === manifest.id &&
        entry.version === manifest.version &&
        entry.sha256 === source.sha256 &&
        typeof entry.reason === 'string' &&
        entry.reason.length <= 1000
      )
        return { reason: entry.reason };
    } catch {
      // A damaged reason must not lift the block on the file named by this marker.
    }
    return {};
  }

  async execute<T>(
    state: WorkbenchState,
    owner: WorkbenchExtension,
    game: string | undefined,
    run: (signal: AbortSignal) => Promise<T>,
  ) {
    const ids = new Set([owner.manifest.id]);
    if (game?.includes('/')) ids.add(game.split('/')[0]!);
    const keys = new Set<string>();
    for (const id of ids) {
      const entry = state.extensions.find((extension) => extension.manifest.id === id)!;
      const key = artifactKey(entry.manifest, entry.source.sha256);
      if (entry.revocation || this.pendingRevocations.has(key)) throw new Error(revokedMessage);
      keys.add(key);
      for (const dependency of entry.manifest.dependencies ?? []) if (!dependency.optional) ids.add(dependency.id);
    }
    const controller = new AbortController();
    this.running.set(controller, keys);
    try {
      const value = await run(controller.signal);
      controller.signal.throwIfAborted();
      return value;
    } catch (error) {
      // Preserve the applied outcome when a mod write committed before an interrupted refresh.
      if (error instanceof ProviderError && error.code === 'interrupted') controller.signal.throwIfAborted();
      throw error;
    } finally {
      this.running.delete(controller);
    }
  }

  private async initialRevision() {
    const marker = join(this.directory, 'removal.json');
    return (await fileInfo(marker)) ? sha256(await readBounded(marker, 128)) : undefined;
  }

  private async removeRecord(file: string) {
    // A first-install approval must not become valid again after uninstall, even across restarts.
    // Rotate a single profile marker before removal without keeping a history of removed IDs.
    await writeJson(join(this.directory, 'removal.json'), randomUUID());
    await unlink(file);
  }

  private async read(id: string) {
    const path = this.path(id);
    if (!(await fileInfo(path))) return;
    const bytes = await readBounded(path, recordLimit);
    const saved = JSON.parse(bytes.toString()) as Saved;
    const { current, previous, enabled, generation, previousReceipt } = saved;
    if (
      typeof enabled !== 'boolean' ||
      typeof generation !== 'string' ||
      saved.checksum !== revisionOf(generation, enabled, current.receipt, previousReceipt)
    )
      throw new Error('Invalid installed extension.');
    const manifest = readCopy(id, current);
    const revocation = await this.revocation(manifest, current.source);
    const extension: WorkbenchExtension = {
      manifest,
      ...(revocation && { revocation }),
      source: current.source,
      enabled,
      settings: current.settings,
      revision: revocation ? revisionOf(sha256(bytes), 'revoked') : sha256(bytes),
      installationRevision: saved.checksum,
    };
    if (previous || previousReceipt) {
      try {
        if (!previous || previous.receipt !== previousReceipt) throw new Error('Invalid previous copy.');
        const prior = readCopy(id, previous);
        verifyUpdate({ manifest: prior, source: previous.source }, current.source, manifest);
        const revoked = await this.revocation(prior, previous.source);
        if (revoked) {
          extension.revokedBackup = { version: prior.version, source: previous.source, ...revoked };
          return { saved, extension };
        }
        extension.rollback = {
          version: prior.version,
          source: previous.source,
          permissions: reviewExtensionPermissions(prior, manifest),
        };
        return { saved, extension, prior };
      } catch {
        // Damage confined to the older copy must not disable a healthy installation.
        return { saved, extension, damagedBackup: true };
      }
    }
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
    const bytes = await readBounded(file, recordLimit);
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
    } else await this.removeRecord(data.file);
  }

  private async inspect() {
    await this.checkDirectories();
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
    const records = new Map<string, NonNullable<Awaited<ReturnType<ExtensionRegistry['read']>>>>();
    for (const id of ids.slice(0, maximumInstalled)) {
      try {
        const current = await this.read(id);
        if (current) records.set(id, current);
        if (current?.damagedBackup) issues.push('The previous copy of ' + id + ' is damaged. Rollback is unavailable.');
      } catch {
        issues.push('Could not load ' + id + '. Check its installation in the workbench folder.');
        if (extensionIdPattern.test(id)) await offerRepair(id);
      }
    }
    const graph = new DependencyGraph([...records.values()].map((record) => record.extension));
    const extensions: WorkbenchExtension[] = [];
    for (const [id, { extension, prior }] of records) {
      const dependencyPlan = graph.plan(id);
      const restore = prior && graph.preview(prior);
      extensions.push({
        ...extension,
        dependencyPlan,
        activationRevision: revisionOf(graph.pins(id)),
        revision: revisionOf(graph.pins(id, true), dependencyPlan, restore),
        ...(extension.rollback && restore && { rollback: { ...extension.rollback, dependencyPlan: restore.plan } }),
      });
    }
    const state: WorkbenchState = {
      ...settings,
      safeMode: settings.safeMode || process.env.REZICS_LAUNCHER_SAFE_MODE === '1',
      extensions,
      issues,
      ...(repairs.length && { repairs }),
    };
    return { state, graph, records, ids };
  }

  private async snapshot() {
    return (await this.inspect()).state;
  }

  list() {
    return this.withSnapshot(async (state) => state);
  }

  withSnapshot<T>(use: (state: WorkbenchState) => Promise<T>) {
    return this.queue.run('registry', async () => use(await this.snapshot()));
  }

  async review(source: ExtensionSource, signal?: AbortSignal, revision?: string): Promise<ExtensionReview> {
    signal?.throwIfAborted();
    if (source.kind !== 'github' && source.kind !== 'file' && !(source.kind === 'catalogue' && this.catalogue))
      throw new Error('Choose a listed release, GitHub or a local extension file.');
    const updateId = source.kind === 'github' ? source.updateId : undefined;
    // Resolve the pinned source locally. Keep the registry available during the network request.
    const update =
      updateId === undefined
        ? undefined
        : await this.queue.run(
            'registry',
            async () => {
              await this.checkDirectories();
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
        : source.kind === 'catalogue'
          ? await this.catalogue!.download(source, signal)
          : await readExtensionFile(source.file);
    const { manifest } = result;
    if (update && manifest.id !== updateId) throw new Error('This GitHub release belongs to another extension.');
    await this.checkDirectories();
    if (await this.revocation(manifest, result.source)) throw new Error(revokedMessage);
    await checkScripts(manifest);
    // Close the download window before taking the local registry lock.
    if (revision !== undefined && source.kind === 'catalogue') await this.catalogue!.published(source, signal);
    return this.queue.run(
      'registry',
      async () => {
        const { graph, records, ids } = await this.inspect();
        if (await this.revocation(manifest, result.source)) throw new Error(revokedMessage);
        const installed = records.get(manifest.id);
        if (!installed && (await fileInfo(this.path(manifest.id))))
          throw new Error('Repair the installed extension before replacing it.');
        const previous = installed?.extension;
        if (update && previous?.revision !== update.revision)
          throw new Error('The extension changed. Check for updates again.');
        if (previous) verifyUpdate(previous, result.source, manifest);
        else if (ids.length >= maximumInstalled) throw new Error('Remove an extension to make space.');
        const permissions = reviewExtensionPermissions(manifest, previous?.manifest);
        const candidate = graph.preview(manifest);
        const review: ExtensionReview = {
          dependencyPlan: candidate.plan,
          permissions,
          manifest,
          source: result.source,
          revision: revisionOf(
            this.directory,
            manifest.id,
            result.source,
            previous?.revision ?? (await this.initialRevision()),
            previous?.revokedBackup,
            permissions,
            graph.pins(manifest.id, true),
            candidate,
          ),
          ...(installed && {
            replaces: {
              version: installed.extension.manifest.version,
              enabled: installed.extension.enabled,
              identical: installed.extension.source.sha256 === result.source.sha256,
            },
            installationRevision: installed.saved.checksum,
          }),
        };
        if (revision !== undefined) {
          if (revision !== review.revision)
            throw new Error('The extension or its installation changed. Review it again.');
          // Reviewing identical bytes again does not consume the offline restore point.
          if (review.replaces?.identical) return review;
          const current = sealCopy(
            Buffer.from(result.bytes).toString('base64'),
            result.source,
            manifest,
            settingsFor(manifest, previous?.settings),
          );
          const backup = previous?.revocation ? installed?.prior && installed.saved.previous : installed?.saved.current;
          const saved = saveRecord(current, previous?.enabled ?? true, backup);
          if (this.pendingRevocations.has(artifactKey(manifest, result.source.sha256))) throw new Error(revokedMessage);
          signal?.throwIfAborted();
          await writeJson(this.path(manifest.id), saved);
          // Capture the committed record under the lock. A later list may already see a replacement.
          review.installationRevision = saved.checksum;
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
        const { records, state } = await this.inspect();
        const current = records.get(checkId(change.id));
        if (
          !current ||
          state.extensions.find((entry) => entry.manifest.id === change.id)?.revision !== change.revision
        ) {
          throw new Error('The extension changed. Refresh the installed list.');
        }
        const { saved, extension } = current;
        if (change.action === 'remove') await this.removeRecord(this.path(change.id));
        else if (change.action === 'rollback') {
          if (extension.revokedBackup) throw new Error(revokedMessage);
          if (!saved.previous || !current.prior) throw new Error('No verified previous copy is available.');
          await checkScripts(current.prior);
          const refreshed = (await this.snapshot()).extensions.find((entry) => entry.manifest.id === change.id);
          if (refreshed?.revision !== change.revision)
            throw new Error('The extension changed. Review the previous copy again.');
          if (this.pendingRevocations.has(artifactKey(current.prior, saved.previous.source.sha256)))
            throw new Error(revokedMessage);
          await writeJson(this.path(change.id), saveRecord(saved.previous, saved.enabled));
        } else {
          if (
            change.action === 'enable' &&
            (extension.revocation ||
              this.pendingRevocations.has(artifactKey(extension.manifest, extension.source.sha256)))
          ) {
            throw new Error(revokedMessage);
          }
          let copy = saved.current;
          if (change.action === 'configure') {
            if (
              typeof change.key !== 'string' ||
              !Object.hasOwn(extension.settings, change.key) ||
              typeof change.value !== 'boolean'
            )
              throw new Error('Choose an available extension setting.');
            copy = sealCopy(copy.content, copy.source, extension.manifest, {
              ...extension.settings,
              [change.key]: change.value,
            });
          } else if (change.action === 'enable' || change.action === 'disable')
            saved.enabled = change.action === 'enable';
          else throw new Error('Choose an extension action.');
          await writeJson(
            this.path(change.id),
            saveRecord(copy, saved.enabled, current.prior || extension.revokedBackup ? saved.previous : undefined),
          );
        }
      }
      return this.snapshot();
    });
  }
}
