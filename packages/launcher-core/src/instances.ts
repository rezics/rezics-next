import {
  minecraftLoaderVersion,
  parseInstallSource,
  rezicsSubjectIdPattern,
  type ArchivedInstance,
  type ArchivedMinecraftInstance,
  type Instance,
  type GameStorageReview,
  type InstallationIssue,
  type LocalGameArchiveChange,
  type LocalInstanceInput,
  type MinecraftInstanceInput,
  type MinecraftSelection,
  type MinecraftSettings,
  type MinecraftWorldVersionRisk,
  type ModrinthPackInstallControl,
  nativeSaveDirectory,
  nativeSaveFormat,
  type OpenSourceArtifact,
  type OpenSourceInstallation,
  type PackageInstallControl,
  type VisualNovelInspection,
  type VisualNovelInspectionInput,
  type VisualNovelInstallation,
  type VisualNovelSettingsPatch,
} from '@rezics/launcher-contract';
import { createHash, randomUUID } from 'node:crypto';
import { constants, copyFile, mkdir, readdir, realpath, rename, rm } from 'node:fs/promises';
import { dirname, isAbsolute, join, parse, relative } from 'node:path';
import { moveDirectoryIfVacant, type LinuxDirectoryRename } from './directory-move.ts';
import {
  copyMinecraftFiles,
  copyMinecraftMigrationWorlds,
  copyMinecraftUpgradeWorlds,
  instanceFolder,
  reclaimInstanceStages,
  type MigrationWorld,
} from './instance-files.ts';
import { libraryExecutableKey } from './library-import.ts';
import { readBounded } from './extensions/registry.ts';
import { reportPackageInstall } from './installed.ts';
import type { MinecraftInstallation } from './minecraft-launch-metadata.ts';
import { managedHome, restoreGameFiles, applyStorage } from './open-source-release/storage.ts';
export { managedHome } from './open-source-release/storage.ts';
import { GameDownloads, verifiedGameFile } from './open-source-release/downloads.ts';
import { confirmMinecraftWorldCopy, minecraftWorldsSaveRoot } from './saved-worlds.ts';
import { fileInfo, humanText, Locks, pathnameId, reclaimLocalTree, storagePath, writeJson } from './storage.ts';
import type { SaveRoot } from './saves.ts';
import { isRenpySaveName, renpySaveDirectory } from './visual-novel.ts';
import { inspectVisualNovelInstallation } from './visual-novel-engines.ts';
import { scanVisualNovelFolders, visualNovelInstallationKey } from './visual-novel-discovery.ts';
import type { LocalVisualNovelInspection } from './visual-novel-metadata.ts';

export function managedSaveDirectory(game: LocalInstance) {
  const saves = game.openSource?.artifact.saves;
  if (!saves) return;
  if (
    !nativeSaveDirectory.test(saves.directory) ||
    !nativeSaveFormat.test(saves.format) ||
    typeof saves.portable !== 'boolean'
  )
    throw new Error('The installed game has an invalid save declaration.');
  return saves.directory;
}

export type ManagedGameRelease = OpenSourceInstallation & { artifact: OpenSourceArtifact };

export type LocalInstance = Omit<Instance, 'kind' | 'openSource'> & {
  kind: 'local' | 'visual-novel';
  executable: string;
  launchArguments?: string[];
  // Per-profile defaults for the selector. Only modProfile authorizes a session.
  modChoices?: Record<string, string[]>;
  workingDirectory: string;
  saveDirectory?: string;
  channelSeed?: string;
  managedDirectory?: string;
  transferDirectory?: string;
  cleanupDirectory?: string;
  renpySaveName?: string;
  openSource?: ManagedGameRelease;
};

export type MinecraftInstance = Omit<Instance, 'kind' | 'minecraft' | 'openSource'> & {
  kind: 'minecraft';
  minecraft: NonNullable<Instance['minecraft']>;
  installation?: MinecraftInstallation;
  lastPreparationId?: string;
  archiveGeneration?: string;
};

export type StoredInstance = LocalInstance | MinecraftInstance;

function resolveStoredInstance(record: StoredInstance): StoredInstance {
  if (record.kind !== 'minecraft') {
    if (record.tracking !== 'confirm' && record.tracking !== 'handoff') delete record.tracking;
    if (record.installSource !== undefined) {
      try {
        record.installSource = parseInstallSource(record.installSource);
      } catch {
        // An unreadable annotation must not hide the installation or expose arbitrary fields.
        delete record.installSource;
      }
    }
    return record;
  }
  const { minecraft } = record;
  if (minecraft.loader !== 'vanilla') {
    const loader = minecraftLoaderVersion(minecraft);
    if (typeof loader !== 'string' || !loader.trim()) {
      throw new Error('This Minecraft instance has no selected loader version.');
    }
  }
  return record;
}

export function instanceView(record: StoredInstance): Instance {
  const { id, name, kind, subjectId, minecraft } = record;
  const openSource = record.kind === 'local' && record.openSource;
  return {
    id,
    name,
    kind,
    ...(record.removed && { removed: record.removed }),
    ...(record.kind !== 'minecraft' && record.cleanupDirectory && { storageCleanup: true }),
    ...(subjectId && { subjectId }),
    ...(kind !== 'minecraft' && !openSource && record.tracking && { tracking: record.tracking }),
    ...(kind !== 'minecraft' && record.installSource && { installSource: record.installSource }),
    ...(kind === 'local' && !openSource && record.modProfile && { modProfile: record.modProfile }),
    ...(minecraft && { minecraft }),
    ...(openSource && {
      ...(record.updateChannel && { updateChannel: record.updateChannel }),
      openSource: {
        packageId: openSource.packageId,
        releaseId: openSource.releaseId,
        version: openSource.version,
        ...(openSource.artifact.saves && { saves: openSource.artifact.saves }),
      },
    }),
  };
}

const recordLimit = 16 * 1024 ** 2;
const recoveryFile = 'instance.recovery.json';

async function writeRecord(home: string, record: StoredInstance) {
  await writeJson(join(home, 'instance.json'), record);
  // A full disk while refreshing the optional recovery copy cannot undo the committed record.
  await writeJson(join(home, recoveryFile), record).catch(() => {});
}

function parseRecord(bytes: Uint8Array, id: string) {
  const record: StoredInstance = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (record?.id !== id || !['minecraft', 'local', 'visual-novel'].includes(record.kind)) {
    throw new Error('The installation record does not match this folder.');
  }
  humanText(record.name, 160, 'game name');
  if (record.kind === 'minecraft') {
    if (typeof record.minecraft?.version !== 'string' || typeof record.minecraft.loader !== 'string')
      throw new Error('Missing Minecraft version.');
  } else {
    if (!isAbsolute(record.executable) || !isAbsolute(record.workingDirectory))
      throw new Error('Missing game location.');
    if (record.openSource) {
      const { releaseId, packageId, version, artifact } = record.openSource;
      if (
        ![releaseId, packageId, version, artifact?.sha256].every((value) => typeof value === 'string' && value) ||
        !Number.isSafeInteger(artifact.size)
      )
        throw new Error('Missing game release identity.');
    }
  }
  return resolveStoredInstance(record);
}

async function inspectDamaged(
  home: string,
  id: string,
): Promise<{ issue: InstallationIssue; record?: StoredInstance }> {
  const current = join(home, 'instance.json');
  const entry = await fileInfo(current);
  if (entry && !entry.isFile()) return { issue: { id, reason: 'unreadable' } };
  const bytes = entry ? await readBounded(current, recordLimit) : undefined;
  const issue: InstallationIssue = { id, reason: bytes ? 'invalid' : 'missing' };
  const backup = await readBounded(join(home, recoveryFile), recordLimit).catch(() => undefined);
  if (!backup) return { issue };
  const record = parseRecord(backup, id);
  const revision = createHash('sha256')
    .update(String(bytes?.length))
    .update(':')
    .update(bytes ?? '')
    .update(backup)
    .digest('hex');
  issue.recovery = { name: record.name, revision };
  return { issue, record };
}

function compareInstances(left: Instance, right: Instance) {
  return left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
}

function archiveRevision(record: MinecraftInstance) {
  return createHash('sha256').update(JSON.stringify(record)).digest('hex');
}

async function externalPath(path: string, field: string, directory: boolean) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw new Error(`Select an absolute ${field} path.`);
  const actual = await realpath(path);
  const info = await fileInfo(actual);
  if (!(directory ? info?.isDirectory() : info?.isFile())) throw new Error(`Select a valid ${field}.`);
  return actual;
}

export function parseSubjectId(value: string) {
  const id = humanText(value, 36, 'REZICS Subject ID').toLowerCase();
  if (!rezicsSubjectIdPattern.test(id)) {
    throw new Error('Enter a valid REZICS Subject ID.');
  }
  return id;
}

export function pathContains(directory: string, path: string) {
  const offset = relative(directory, path);
  return (
    offset === '' ||
    (offset !== '..' && !offset.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) && !isAbsolute(offset))
  );
}

export function pathOverlaps(left: string, right: string) {
  return pathContains(left, right) || pathContains(right, left);
}

export class Instances {
  private readonly root: string;
  private readonly archive: string;
  private readonly duplicateStages: string;
  private readonly deletionStages: string;
  readonly gameDownloads: GameDownloads;
  private readonly lifecycle = new Locks();
  private readonly localChanges = new Locks();
  private startup: Promise<void> | undefined;

  constructor(
    private readonly dataDir: string,
    private readonly linuxRenameDirectory?: LinuxDirectoryRename,
  ) {
    this.root = join(dataDir, 'instances');
    this.archive = join(this.root, '.archive');
    this.duplicateStages = join(this.root, '.duplicate-staging');
    this.deletionStages = join(this.root, '.archive-deleting');
    this.gameDownloads = new GameDownloads(this.root);
  }

  directory(id: string) {
    return join(this.root, pathnameId(id));
  }

  gamePath(id: string) {
    return join(this.directory(id), 'game');
  }

  async find(id: string): Promise<StoredInstance> {
    await instanceFolder(this.root);
    const stored = await this.read(this.directory(id), id);
    if (!stored || stored.removed) throw new Error('That game instance does not exist.');
    return stored;
  }

  findActiveInstallation(id: string, signal?: AbortSignal) {
    return this.mutate(
      id,
      async () => {
        const instance = await this.read(this.directory(id), id);
        return instance?.removed ? undefined : instance;
      },
      signal,
    );
  }

  async gameInstallState(id: string) {
    const local = await this.read(this.directory(id), id);
    if (local?.removed === 'uninstalled')
      return local.kind === 'local' && local.cleanupDirectory ? ('cleanup' as const) : ('uninstalled' as const);
    if (await this.readArchive(id)) return 'archived' as const;
    return;
  }

  async storageRecord(id: string) {
    const record = await this.read(this.directory(id), id);
    if (record?.kind !== 'local' || (record.removed && !record.cleanupDirectory))
      throw new Error('Choose an installed game.');
    return record;
  }

  applyGameStorage(
    review: GameStorageReview,
    guard: (record: LocalInstance, work: () => Promise<void>) => Promise<void>,
  ) {
    return this.mutate(review.instanceId, async () => {
      const current = await this.storageRecord(review.instanceId);
      return guard(current, () =>
        applyStorage(current, this.directory(review.instanceId), review, (next) => this.write(next)),
      );
    });
  }

  async write(record: StoredInstance) {
    await instanceFolder(this.root, true);
    const home = this.directory(record.id);
    await instanceFolder(home, true);
    await writeRecord(home, record);
    return instanceView(record);
  }

  async activeRecords(issues?: InstallationIssue[]) {
    await this.recoverLifecycle();
    return (await this.recordsAt(this.root, undefined, issues)).sort(compareInstances);
  }

  // Include archived registrations and explicit save folders when considering a directory share.
  async localGameLocations(signal?: AbortSignal): Promise<(LocalInstance & { archived?: true })[]> {
    await this.recoverLifecycle();
    return this.localChanges.run(
      'installations',
      async () => {
        const local = (games: StoredInstance[]) =>
          games.filter((game): game is LocalInstance => game.kind !== 'minecraft');
        const active = local(await this.recordsAt(this.root, signal));
        const archived = local(await this.recordsAt(this.archive, signal));
        return [...active, ...archived.map((game) => ({ ...game, archived: true as const }))];
      },
      signal,
    );
  }

  async list() {
    return (await this.activeRecords()).map(instanceView);
  }

  visualNovelInstallations() {
    return this.libraryInstallations(true);
  }

  async libraryInstallations(novelsOnly = false): Promise<VisualNovelInstallation[]> {
    await this.recoverLifecycle();
    return this.localChanges.run('installations', () => this.readInstallations(novelsOnly));
  }

  // Presets need every owner, including archived duplicates that import suggestions merge.
  async localRegistrations() {
    await this.recoverLifecycle();
    return this.localChanges.run('installations', () => this.readInstallations(false, true));
  }

  private async readInstallations(novelsOnly: boolean, byRegistration = false) {
    await instanceFolder(this.root);
    const installations = new Map<string, VisualNovelInstallation>();
    for (const root of [this.archive, this.root]) {
      for (const record of await this.recordsAt(root)) {
        if (record.kind === 'minecraft' || (novelsOnly && record.kind !== 'visual-novel')) continue;
        const { executable, workingDirectory } = record;
        const key = byRegistration ? join(root, record.id) : visualNovelInstallationKey(executable, workingDirectory);
        installations.set(key, {
          executable,
          workingDirectory,
          instance: instanceView(record),
          ...(root === this.archive && { archived: true }),
        });
      }
    }
    return [...installations.values()];
  }

  async withLibraryImport<T>(
    work: (
      installed: VisualNovelInstallation[],
      commit: (input: LocalInstanceInput) => Promise<Instance>,
    ) => Promise<T>,
    signal: AbortSignal,
  ): Promise<T> {
    await this.recoverLifecycle();
    return this.localChanges.run(
      'installations',
      async () => {
        const installed = await this.readInstallations(false);
        const registered = new Set(installed.map((record) => libraryExecutableKey(record.executable)));
        let active = true;
        try {
          return await work(installed, async (input) => {
            if (!active || input.kind !== 'local') throw new Error('Choose a game from the current scan.');
            const game = await this.localRecord(input);
            const key = libraryExecutableKey(game.executable);
            signal.throwIfAborted();
            if (!active || registered.has(key))
              throw new Error('This executable is already registered. Check your library and archived instances.');
            registered.add(key);
            try {
              return await this.write(game);
            } catch (error) {
              registered.delete(key);
              throw error;
            }
          });
        } finally {
          active = false;
        }
      },
      signal,
    );
  }

  renameMinecraft(id: string, name: string): Promise<Instance> {
    return this.mutate(id, async () => {
      const source = await this.activeMinecraft(id);
      return this.write({ ...source, name: humanText(name, 120, 'instance name') });
    });
  }

  duplicateMinecraft(id: string, name: string, copyWorlds: boolean): Promise<Instance> {
    return this.mutate(id, async () => {
      const source = await this.activeMinecraft(id);
      const copy: MinecraftInstance = {
        ...source,
        id: `game-${randomUUID()}`,
        name: humanText(name, 120, 'instance name'),
      };
      return this.stageMinecraftCopy(copy, (staging) => copyMinecraftFiles(this.directory(id), staging, copyWorlds));
    });
  }

  publishMinecraftFolder(
    revision: string,
    name: string,
    selection: MinecraftSelection,
    populate: (gameDir: string) => Promise<void>,
    signal: AbortSignal,
  ): Promise<Instance> {
    if (!/^[a-f0-9]{64}$/u.test(revision)) throw new Error('Review the Minecraft folder again.');
    // The same source and reviewed selection claim the same destination, even after a restart.
    const id = `game-import-${revision}`;
    return this.mutate(
      id,
      async () => {
        await instanceFolder(this.root, true);
        await instanceFolder(this.archive);
        if (await fileInfo(this.directory(id)))
          throw new Error('Already imported. Open the existing instance in Library.');
        if (await fileInfo(join(this.archive, id)))
          throw new Error('Already imported. Restore it from Archived instances.');
        const record = { ...this.minecraftRecord({ name, ...selection }, selection), id };
        return this.stageMinecraftCopy(record, (staging) => populate(join(staging, 'game')), signal);
      },
      signal,
    );
  }

  private async stageMinecraftCopy(
    record: MinecraftInstance,
    populate: (staging: string) => Promise<void>,
    signal?: AbortSignal,
  ) {
    await instanceFolder(this.duplicateStages, true);
    const staging = join(this.duplicateStages, `game-${randomUUID()}`);
    await mkdir(staging);
    try {
      await populate(staging);
      signal?.throwIfAborted();
      await writeRecord(staging, record);
      signal?.throwIfAborted();
      await this.move(staging, this.directory(record.id));
      return instanceView(record);
    } catch (error) {
      await reclaimLocalTree(staging);
      throw error;
    }
  }

  copyMinecraftUpgrade(
    sourceId: string,
    record: MinecraftInstance,
    signal: AbortSignal,
    commit: (publish: () => Promise<void>) => Promise<void>,
    worlds?: MigrationWorld[],
    confirmation?: MinecraftWorldVersionRisk,
  ): Promise<void> {
    return this.mutate(sourceId, async () => {
      signal.throwIfAborted();
      await instanceFolder(this.duplicateStages, true);
      const target = this.directory(record.id);
      if (await fileInfo(target)) throw new Error('The upgraded copy already exists.');
      const staging = join(this.duplicateStages, pathnameId(record.id));
      await mkdir(staging);
      try {
        const source = this.directory(sourceId);
        const game = join(staging, 'game');
        if (worlds === undefined) await copyMinecraftUpgradeWorlds(source, staging, signal);
        else if (worlds.length) await copyMinecraftMigrationWorlds(source, game, worlds, signal);
        await confirmMinecraftWorldCopy(game, record.minecraft.version, confirmation, undefined, signal);
        signal.throwIfAborted();
        await writeRecord(staging, record);
        await commit(() => this.move(staging, target));
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
    });
  }

  archiveMinecraft(id: string): Promise<void> {
    return this.mutate(id, async () => {
      const record = await this.activeMinecraft(id);
      await this.moveToArchive(id, async () => {
        // A restored instance can be archived again under the same ID.
        await this.write({ ...record, archiveGeneration: randomUUID() });
      });
    });
  }

  async listArchivedMinecraft(): Promise<ArchivedMinecraftInstance[]> {
    return (await this.listArchivedInstances()).filter((instance) => instance.kind === 'minecraft');
  }

  async listArchivedInstances(): Promise<ArchivedInstance[]> {
    await this.recoverLifecycle();
    await instanceFolder(this.root);
    const removed = (await this.recordsAt(this.root, undefined, undefined, true)).filter((record) => record.removed);
    return [...(await this.recordsAt(this.archive)), ...removed]
      .map((record): ArchivedInstance =>
        record.kind === 'minecraft'
          ? { ...instanceView(record), kind: record.kind, revision: archiveRevision(record) }
          : { ...instanceView(record), kind: record.kind },
      )
      .sort(compareInstances);
  }

  restoreArchivedMinecraft(id: string): Promise<Instance> {
    return this.mutate(id, async () => {
      const record = await this.archivedMinecraft(id);
      await this.moveFromArchive(id);
      return instanceView(record);
    });
  }

  setLocalGameArchived(
    id: string,
    archived: boolean,
    beforeArchive: (record: LocalInstance) => Promise<void>,
  ): Promise<LocalGameArchiveChange> {
    return this.mutate(id, async () => {
      const active = await this.read(this.directory(id), id);
      const stored = await this.readArchive(id);
      if (active && stored) throw new Error('This ID is present in both Installed and the archive.');
      const record = active ?? stored;
      if (!record || record.kind === 'minecraft') throw new Error('Choose an imported local game.');
      if (record.cleanupDirectory) throw new Error('Finish storage cleanup before archiving.');
      if (record.removed) {
        if (archived || record.removed !== 'unlinked')
          throw new Error('Reinstall this release from Archived instances.');
        delete record.removed;
        return { status: 'restored' as const, instance: await this.registerLocalGame(record) };
      }
      const instance = instanceView(record);
      if (archived === Boolean(stored)) return { status: 'unchanged', instance };
      // Play already holds the save-folder lock when it checks registrations. Never wait for
      // saves under the installations lock. The per-instance lock spans both checks and the move.
      if (archived) await beforeArchive(record);
      return this.localChanges.run<LocalGameArchiveChange>('installations', async () => {
        if (archived) {
          await this.moveToArchive(id);
          return { status: 'archived', instance };
        }
        await this.moveFromArchive(id);
        return { status: 'restored', instance };
      });
    });
  }

  private async moveToArchive(id: string, beforeMove?: () => Promise<void>) {
    await instanceFolder(this.archive, true);
    const archived = join(this.archive, id);
    const occupied = 'An archived instance already uses this ID.';
    if (await fileInfo(archived)) throw new Error(occupied);
    await beforeMove?.();
    await this.move(this.directory(id), archived, occupied);
  }

  private async moveFromArchive(id: string) {
    const active = this.directory(id);
    const occupied = 'An active instance already uses this ID.';
    if (await fileInfo(active)) throw new Error(occupied);
    await this.move(join(this.archive, id), active, occupied);
  }

  private async move(source: string, destination: string, occupied = 'An instance folder already uses this ID.') {
    try {
      await moveDirectoryIfVacant(source, destination, this.linuxRenameDirectory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST' || (await fileInfo(destination))) {
        throw new Error(occupied);
      }
      throw error;
    }
  }

  deleteArchivedMinecraft(id: string, expectedRevision: string): Promise<void> {
    return this.mutate(id, async () => {
      const record = await this.archivedMinecraft(id);
      if (archiveRevision(record) !== expectedRevision) {
        throw new Error('This archive entry changed. Review the archived instance again before deleting it.');
      }
      await instanceFolder(this.deletionStages, true);
      const tomb = join(this.deletionStages, `game-${randomUUID()}`);
      await this.move(join(this.archive, id), tomb);
      try {
        await reclaimLocalTree(tomb);
      } catch {
        throw new Error(
          'The instance was removed from the archive. Launcher will retry removing its files after reopening.',
        );
      }
    });
  }

  private async recordsAt(root: string, signal?: AbortSignal, issues?: InstallationIssue[], includeRemoved = false) {
    signal?.throwIfAborted();
    if (!(await instanceFolder(root))) return [];
    const homes = await readdir(root, { withFileTypes: true });
    const games: StoredInstance[] = [];
    for (const entry of homes) {
      signal?.throwIfAborted();
      if (!entry.isDirectory() || !entry.name.startsWith('game-')) continue;
      const home = join(root, entry.name);
      try {
        const record = await this.read(home, entry.name);
        if (record) {
          if (!record.removed || includeRemoved) games.push(record);
          continue;
        }
      } catch {
        // Discovery may skip an unreadable record. Direct lookups must still fail closed.
      }
      if (issues) {
        try {
          issues.push((await inspectDamaged(home, pathnameId(entry.name))).issue);
        } catch {
          issues.push({ id: entry.name, reason: 'unreadable' });
        }
      }
    }
    return games;
  }

  private async read(home: string, id: string): Promise<StoredInstance | undefined> {
    if (!(await fileInfo(home))?.isDirectory()) return;
    const metadata = join(home, 'instance.json');
    if (!(await fileInfo(metadata))?.isFile()) return;
    return parseRecord(await readBounded(metadata, recordLimit), id);
  }

  restoreRecord(id: string, revision: string) {
    return this.mutate(id, async () => {
      const home = this.directory(id);
      if (!(await instanceFolder(home))) throw new Error('The installation folder no longer exists.');
      const { issue, record } = await inspectDamaged(home, id);
      if (!record || issue.recovery?.revision !== revision) throw new Error('Review the damaged record again.');
      const metadata = join(home, 'instance.json');
      if (issue.reason !== 'missing') {
        const bytes = await readBounded(metadata, recordLimit);
        let valid = false;
        try {
          parseRecord(bytes, id);
          valid = true;
        } catch {
          /* Preserve the unreadable original below. */
        }
        if (valid) throw new Error('This installation is already readable. Refresh the library.');
        await copyFile(metadata, join(home, 'instance-damaged-' + randomUUID() + '.json'), constants.COPYFILE_EXCL);
      }
      await writeRecord(home, record);
      return instanceView(record);
    });
  }

  private async activeMinecraft(id: string): Promise<MinecraftInstance> {
    const record = await this.find(id);
    if (record.kind !== 'minecraft') throw new Error('Choose a Minecraft instance.');
    return record;
  }

  private async archivedMinecraft(id: string): Promise<MinecraftInstance> {
    const record = await this.readArchive(id);
    if (record?.kind !== 'minecraft') throw new Error('Choose an archived Minecraft instance.');
    return record;
  }

  private async readArchive(id: string) {
    await instanceFolder(this.archive);
    return this.read(join(this.archive, id), id);
  }

  private async mutate<T>(id: string, work: () => Promise<T>, signal?: AbortSignal) {
    const key = pathnameId(id);
    await this.recoverLifecycle();
    return this.lifecycle.run(
      key,
      async () => {
        await instanceFolder(this.root);
        signal?.throwIfAborted();
        return work();
      },
      signal,
    );
  }

  private recoverLifecycle() {
    return (this.startup ??= (async () => {
      if (await instanceFolder(this.root)) {
        await Promise.all([
          reclaimInstanceStages(this.duplicateStages),
          reclaimInstanceStages(this.deletionStages),
          this.gameDownloads.recover(),
        ]);
      }
    })().catch((error: unknown) => {
      this.startup = undefined;
      throw error;
    }));
  }

  async discoverVisualNovels(path: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const root = await externalPath(path, 'games folder', true);
    const data = await storagePath(this.dataDir);
    if (pathContains(data, root)) throw new Error('Choose a games folder outside the Library data folder.');
    return scanVisualNovelFolders(
      root,
      data,
      await this.visualNovelInstallations(),
      (executable, directory) => this.inspectVisualNovelPackage(executable, directory),
      signal,
    );
  }

  async inspectVisualNovel(input: VisualNovelInspectionInput): Promise<VisualNovelInspection> {
    const executable = await externalPath(input.executable, 'game executable', false);
    const directory = input.workingDirectory
      ? await externalPath(input.workingDirectory, 'working folder', true)
      : dirname(executable);
    return this.inspectVisualNovelAt(executable, directory);
  }

  async inspectVisualNovelAt(
    executable: string,
    directory: string,
    savedName?: string,
  ): Promise<VisualNovelInspection> {
    return (await this.inspectVisualNovelPackage(executable, directory, savedName)).metadata;
  }

  private async inspectVisualNovelPackage(
    executable: string,
    directory: string,
    savedName?: string,
  ): Promise<LocalVisualNovelInspection> {
    const { metadata: inspection, ...layout } = await inspectVisualNovelInstallation(executable, directory);
    if (inspection.engine === 'renpy') {
      const { gameSaveDirectory: discovered, ...metadata } = inspection;
      const gameSaveDirectory = discovered && !pathOverlaps(discovered, this.dataDir) ? discovered : undefined;
      const name = savedName ?? inspection.saveName;
      const detectedSaveDirectory =
        name && (await this.checkedRenpySaveDirectory(executable, directory, name, gameSaveDirectory));
      return {
        metadata: {
          ...metadata,
          ...(gameSaveDirectory && { gameSaveDirectory }),
          ...(detectedSaveDirectory && { detectedSaveDirectory }),
        },
        ...layout,
      };
    }
    const { detectedSaveDirectory: detected, ...metadata } = inspection;
    if (!detected) return { metadata: inspection, ...layout };
    const inGame = join(directory, 'game', 'saves');
    if (pathOverlaps(detected, this.dataDir) || (relative(detected, inGame) && pathContains(detected, inGame)))
      return { metadata, ...layout };
    return { metadata: inspection, ...layout };
  }

  private async checkedRenpySaveDirectory(executable: string, directory: string, name: string, game?: string) {
    if (!isRenpySaveName(name)) return;
    try {
      const candidate = await renpySaveDirectory(executable, directory, name);
      if (!candidate) return;
      // Windows can report ENOENT below a file. Only allow missing folders under an existing directory.
      let existing = candidate;
      for (;;) {
        const info = await fileInfo(existing);
        if (info) {
          if (!info.isDirectory()) return;
          break;
        }
        const parent = dirname(existing);
        if (parent === existing) return;
        existing = parent;
      }
      const [path, data, local] = await Promise.all([
        storagePath(candidate),
        storagePath(this.dataDir),
        game && storagePath(game),
      ]);
      if (pathOverlaps(path, data) || (local && pathOverlaps(path, local))) return;
      return path;
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code !== 'ENOTDIR' && code !== 'ELOOP' && code !== 'EACCES' && code !== 'EPERM') throw error;
    }
  }

  async visualNovel(id: string): Promise<LocalInstance> {
    const instance = await this.find(id);
    if (instance.kind !== 'visual-novel') throw new Error('Choose a visual novel instance.');
    return instance;
  }

  private async selectedSaveFolder(path: string) {
    const folder = await externalPath(path, 'save folder', true);
    if (parse(folder).root === folder || pathOverlaps(folder, this.dataDir)) {
      throw new Error('Choose the game’s save folder outside the Library data folder.');
    }
    return folder;
  }

  async relinkVisualNovel(next: LocalInstance, signal?: AbortSignal) {
    if (next.kind !== 'visual-novel') throw new Error('Choose a visual novel.');
    return this.localChanges.run(
      'installations',
      async () => {
        const key = visualNovelInstallationKey(next.executable, next.workingDirectory);
        const registrations = await this.readInstallations(false, true);
        for (const other of registrations) {
          if (!other.archived && next.id === other.instance.id) continue;
          if (visualNovelInstallationKey(other.executable, other.workingDirectory) === key) {
            throw new Error('Another game already uses this installation. Check your library and archived instances.');
          }
        }
        signal?.throwIfAborted();
        return this.write(next);
      },
      signal,
    );
  }

  async editVisualNovel(instance: LocalInstance, patch: VisualNovelSettingsPatch): Promise<LocalInstance> {
    const next = { ...instance };
    if (patch.name !== undefined) next.name = humanText(patch.name, 120, 'game name');
    if (patch.executable !== undefined) {
      next.executable = await externalPath(patch.executable, 'game executable', false);
      if (instance.executable !== next.executable) delete next.tracking;
      if (instance.workingDirectory === dirname(instance.executable)) next.workingDirectory = dirname(next.executable);
    }
    if (patch.workingDirectory === null) next.workingDirectory = dirname(next.executable);
    else if (patch.workingDirectory !== undefined) {
      next.workingDirectory = await externalPath(patch.workingDirectory, 'working folder', true);
    }
    if (patch.saveDirectory === null) delete next.saveDirectory;
    else if (patch.saveDirectory !== undefined) next.saveDirectory = await this.selectedSaveFolder(patch.saveDirectory);
    if (patch.renpySaveName === null) delete next.renpySaveName;
    else if (patch.renpySaveName !== undefined) {
      if (!isRenpySaveName(patch.renpySaveName)) throw new Error('Invalid Ren’Py save name.');
      next.renpySaveName = patch.renpySaveName;
    }
    if (patch.installSource === null) delete next.installSource;
    else if (patch.installSource !== undefined) next.installSource = parseInstallSource(patch.installSource);
    if (patch.subjectId === null) delete next.subjectId;
    else if (patch.subjectId !== undefined) next.subjectId = parseSubjectId(patch.subjectId);
    return next;
  }

  private async localRecord(input: LocalInstanceInput): Promise<LocalInstance> {
    const { kind } = input;
    if (kind !== 'local' && kind !== 'visual-novel') throw new Error('Unsupported local game type.');
    const name = humanText(input.name, 120, 'game name');
    const executable = await externalPath(input.executable, 'game executable', false);
    const workingDirectory = input.workingDirectory
      ? await externalPath(input.workingDirectory, 'working folder', true)
      : dirname(executable);
    const saveDirectory = input.saveDirectory ? await this.selectedSaveFolder(input.saveDirectory) : undefined;
    if (input.renpySaveName && !isRenpySaveName(input.renpySaveName)) throw new Error('Invalid Ren’Py save name.');
    return {
      id: `game-${randomUUID()}`,
      name,
      kind,
      ...(input.subjectId && { subjectId: parseSubjectId(input.subjectId) }),
      ...(input.installSource !== undefined && { installSource: parseInstallSource(input.installSource) }),
      executable,
      workingDirectory,
      ...(saveDirectory && { saveDirectory }),
      ...(input.renpySaveName && { renpySaveName: input.renpySaveName }),
    };
  }

  private async requireAvailableExecutable(executable: string, signal?: AbortSignal) {
    const key = libraryExecutableKey(executable);
    for (const root of [this.root, this.archive]) {
      const records = await this.recordsAt(root, signal);
      signal?.throwIfAborted();
      if (!records.some((game) => game.kind !== 'minecraft' && libraryExecutableKey(game.executable) === key)) continue;
      if (root === this.archive) throw new Error('This installation is archived. Restore it from Archived instances.');
      throw new Error('Another installation uses this program. Open that copy in Library or choose a different file.');
    }
  }

  checkLocalGameExecutable(executable: string, signal: AbortSignal) {
    return this.localChanges.run('installations', () => this.requireAvailableExecutable(executable, signal), signal);
  }

  // A preview cannot reserve a program. New imports and moves must check again under the same lock.
  registerLocalGame(record: LocalInstance) {
    return this.localChanges.run('installations', async () => {
      await this.requireAvailableExecutable(record.executable);
      return this.write(record);
    });
  }

  async importLocalGame(input: Omit<LocalInstanceInput, 'kind'>) {
    return this.registerLocalGame(await this.localRecord({ ...input, kind: 'local' }));
  }

  // SDK callers can deliberately register multiple instances for one executable.
  async local(input: LocalInstanceInput) {
    const record = await this.localRecord(input);
    const { kind, executable, workingDirectory } = record;
    return this.localChanges.run('installations', async () => {
      await instanceFolder(this.root);
      const key = visualNovelInstallationKey(executable, workingDirectory);
      const archivedGames = await this.recordsAt(this.archive);
      for (const archived of archivedGames) {
        if (
          archived.kind === kind &&
          visualNovelInstallationKey(archived.executable, archived.workingDirectory) === key
        ) {
          throw new Error('This installation is archived. Restore it from Archived instances.');
        }
      }
      return this.write(record);
    });
  }

  installOpenSourceGame(
    id: string,
    name: string,
    subjectId: string | undefined,
    openSource: ManagedGameRelease,
    populate: (executable: string, publish: (recovery: string) => Promise<Instance>) => Promise<Instance>,
    control?: PackageInstallControl,
    expectedSubject?: string,
  ) {
    const signal = control?.signal;
    return this.mutate(
      id,
      async () => {
        const active = await this.read(this.directory(id), id);
        signal?.throwIfAborted();
        if (
          active?.kind === 'local' &&
          active.openSource?.packageId === openSource.packageId &&
          active.openSource.releaseId === openSource.releaseId
        ) {
          if (
            active.openSource.artifact.sha256 !== openSource.artifact.sha256 ||
            active.openSource.artifact.size !== openSource.artifact.size ||
            active.openSource.artifact.saves?.directory !== openSource.artifact.saves?.directory ||
            active.openSource.artifact.saves?.format !== openSource.artifact.saves?.format ||
            active.openSource.artifact.saves?.portable !== openSource.artifact.saves?.portable ||
            (expectedSubject !== undefined &&
              (active.subjectId !== expectedSubject || active.openSource.version !== openSource.version))
          ) {
            throw new Error('The published build differs from the installed release.');
          }
          if (!active.removed) return instanceView(active);
          if (active.removed !== 'uninstalled' || active.cleanupDirectory)
            throw new Error('Finish storage cleanup before reinstalling.');
        } else if (active) throw new Error('An instance already uses this ID.');
        if (await this.readArchive(id)) throw new Error('Restore this game from Archived instances.');
        signal?.throwIfAborted();
        const executableName = openSource.artifact.platform === 'win32' ? 'play.exe' : 'play';
        const workingDirectory = this.gamePath(id);
        const record: LocalInstance = {
          id,
          name: humanText(name, 160, 'game name'),
          kind: 'local',
          ...(subjectId && { subjectId: parseSubjectId(subjectId) }),
          openSource,
          channelSeed: randomUUID(),
          workingDirectory,
          executable: join(workingDirectory, executableName),
        };
        const staging = await this.gameDownloads.createStage(openSource);
        try {
          const game = join(staging, 'game');
          await mkdir(game);
          const declared = managedSaveDirectory(record);
          if (declared) await mkdir(join(game, declared), { recursive: true });
          return await populate(join(game, executableName), async (recovery) => {
            await writeRecord(staging, record);
            signal?.throwIfAborted();
            control?.beginCommit?.();
            reportPackageInstall(control, { phase: 'publishing' });
            await rename(recovery, join(staging, verifiedGameFile));
            if (active) {
              await restoreGameFiles(staging, managedHome(active, this.directory(id)), openSource.artifact);
              delete active.removed;
              const restored = await this.write({ ...active, openSource });
              await rm(join(staging, verifiedGameFile), { force: true });
              return restored;
            }
            await this.move(staging, this.directory(id));
            return instanceView(record);
          });
        } finally {
          await this.gameDownloads.releaseStage(staging);
        }
      },
      signal,
    );
  }

  minecraft(input: MinecraftInstanceInput, selection: MinecraftSelection) {
    return this.write(this.minecraftRecord(input, selection));
  }

  private minecraftRecord(
    input: MinecraftInstanceInput,
    selection: MinecraftSelection,
    settings?: MinecraftSettings,
  ): MinecraftInstance {
    return {
      id: `game-${randomUUID()}`,
      name: humanText(input.name, 120, 'instance name'),
      kind: 'minecraft',
      ...(input.subjectId && { subjectId: parseSubjectId(input.subjectId) }),
      minecraft: { ...selection, prepared: false, ...(settings && { settings }) },
    };
  }

  async publishMinecraftImport(
    input: MinecraftInstanceInput,
    selection: MinecraftSelection,
    populate: (instanceDir: string, gameDir: string) => Promise<unknown>,
    settings?: MinecraftSettings,
    control?: ModrinthPackInstallControl,
  ) {
    control?.signal.throwIfAborted();
    const record = this.minecraftRecord(input, selection, settings);
    await instanceFolder(this.root, true);
    const staging = join(this.root, '.modrinth-import');
    const previous = await fileInfo(staging);
    if (previous && !previous.isDirectory()) throw new Error('The Modrinth import staging folder is unavailable.');
    if (previous) await rm(staging, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });
    try {
      await populate(staging, join(staging, 'game'));
      control?.signal.throwIfAborted();
      await writeRecord(staging, record);
      control?.signal.throwIfAborted();
      control?.beginCommit?.();
      await this.move(staging, this.directory(record.id));
      return instanceView(record);
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }

  async saveRoots(instance: StoredInstance): Promise<SaveRoot[]> {
    if (instance.kind === 'minecraft')
      return [{ id: minecraftWorldsSaveRoot, path: join(this.gamePath(instance.id), 'saves') }];
    if (instance.kind === 'local' && instance.openSource) {
      const directory = managedSaveDirectory(instance);
      if (directory)
        return [{ id: 'selected', path: join(managedHome(instance, this.directory(instance.id)), 'game', directory) }];
    }
    if (instance.saveDirectory) return [{ id: 'selected', path: instance.saveDirectory }];
    if (instance.kind === 'local') return [{ id: 'local', path: join(instance.workingDirectory, 'saves') }];
    const { executable, workingDirectory, renpySaveName } = instance;
    const conventional = join(workingDirectory, 'game', 'saves');
    const inspection = await this.inspectVisualNovelAt(executable, workingDirectory, renpySaveName);
    if ((inspection.engine === 'tyrano' || inspection.engine === 'nscripter') && !renpySaveName) return [];
    const inGame = inspection.engine === 'renpy' ? inspection.gameSaveDirectory : conventional;
    const roots: SaveRoot[] = inGame ? [{ id: 'game', path: inGame }] : [];
    const profile =
      inspection.engine === 'renpy'
        ? inspection.detectedSaveDirectory
        : renpySaveName && (await this.checkedRenpySaveDirectory(executable, workingDirectory, renpySaveName, inGame));
    if (profile) roots.push({ id: 'renpy', path: profile });
    if (
      !renpySaveName &&
      inspection.engine === 'kirikiri' &&
      inspection.detectedSaveDirectory &&
      !pathOverlaps(conventional, inspection.detectedSaveDirectory)
    ) {
      roots.push({ id: 'kirikiri', path: inspection.detectedSaveDirectory });
    }
    return roots;
  }
}
