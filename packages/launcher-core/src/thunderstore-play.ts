import {
  thunderstoreSelection,
  type ActiveThunderstoreProfile,
  type ThunderstoreSelection,
} from '@rezics/launcher-contract';
import { dirname, join, parse, relative } from 'node:path';
import * as v from 'valibot';
import { hashArtifactFile, maxArtifactSize } from './artifact.ts';
import type { LinuxDirectoryRename } from './directory-move.ts';
import { importInfo } from './extensions/mod-files.ts';
import { revisionOf } from './extensions/registry.ts';
import { pathContains, pathOverlaps, type Instances, type LocalInstance, type StoredInstance } from './instances.ts';
import { LaunchFailure, launchIssues } from './launch-issues.ts';
import { installedSteamBuild, steamBuild } from './steam-installation.ts';
import { fileInfo, storagePath } from './storage.ts';
import {
  bootstrap,
  deploy,
  deploymentNames,
  recoverDeployment,
  requireVacant,
  runtimePath,
  sessionFile,
  stageRuntime,
  verifyRuntime,
} from './thunderstore-deployment.ts';
import { slug, treeDigest } from './thunderstore-share.ts';
import { directoryId, readProfile, treeFiles, type ProfileKey } from './thunderstore-storage.ts';
import type { ProfileOperation } from './thunderstore.ts';

const select = v.object({
  community: slug,
  profile: slug,
  roots: v.pipe(v.array(v.string()), v.maxLength(256)),
});
const changed = 'The game, selection or profile changed. Review the setup again in Mod profiles.';
const pending = 'Finish recovery in Mod profiles before changing this installation.';
const blocked = (summary: string) => new LaunchFailure({ ...launchIssues.thunderstore, summary });

function imported(game: StoredInstance) {
  if (game.kind !== 'local' || game.openSource) throw new Error('Choose a local game you imported.');
  return game;
}

async function installation(root: string, game: LocalInstance, signal?: AbortSignal) {
  const { dir, name, ext } = parse(game.executable);
  if (dir === dirname(dir) || relative(dir, game.workingDirectory) || pathOverlaps(dir, await storagePath(root)))
    throw new Error('Use the game executable in its own working folder, separate from Library storage.');
  if (ext.toLowerCase() !== '.exe' || !(await fileInfo(join(dir, name + '_Data')))?.isDirectory())
    throw new Error('Choose the Windows Unity game executable beside its matching _Data folder.');
  const exe = await importInfo(game.executable);
  if (exe?.links !== 1 || !exe.bytes || exe.bytes > maxArtifactSize)
    throw new Error('Choose the original game executable without links.');
  const hash = await hashArtifactFile(game.executable, exe.bytes, 'sha256', signal);
  if (!hash) throw new Error(changed);
  return revisionOf(
    game.id,
    game.executable,
    await directoryId(dir),
    exe.identity,
    hash,
    await installedSteamBuild(game),
  );
}

export function createThunderstorePlay(
  root: string,
  instances: Instances,
  withClosedGame: <T>(id: string, run: (game: StoredInstance) => Promise<T>) => Promise<T>,
  rename?: LinuxDirectoryRename,
  busy: (id: string) => boolean = () => false,
) {
  const home = (game: StoredInstance) => instances.directory(game.id);
  const hasReceipt = async (game: StoredInstance) =>
    game.kind === 'local' && !!(await fileInfo(sessionFile(home(game))));
  async function recover(game: StoredInstance) {
    if (game.kind !== 'local' || game.openSource) return false;
    return recoverDeployment(home(game), game, rename);
  }
  async function requireRecovered(game: StoredInstance) {
    if (await hasReceipt(game)) throw blocked(pending);
  }

  async function prepare(game: LocalInstance, choice: ThunderstoreSelection, signal?: AbortSignal) {
    const { community, profile, roots } = v.parse(select, choice);
    if (new Set(roots).size !== roots.length) throw new Error('Choose each mod once.');
    const gameFolder = dirname(game.executable);
    const installationId = await installation(root, game, signal);
    await requireVacant(gameFolder);
    const stored = await readProfile(root, { community, profile }, signal);
    const { selected, loader } = thunderstoreSelection(stored.portable.packages, roots);
    const files = stored.files.filter(({ pin }) => !pin || selected.has(pin));
    if (
      !loader ||
      !bootstrap.every((name) =>
        files.some((file) => file.path === name && (file.pin === loader.pin || file.action === 'preserve')),
      ) ||
      !files.some((file) => file.pin === loader.pin && /^BepInEx\/core\/.+\.dll$/u.test(file.path))
    )
      throw new Error('Add one Windows BepInEx pack containing BepInEx/core, winhttp.dll and doorstop_config.ini.');
    // An archive can contain companion scripts for other systems. Keep those out of the game.
    const deployed = files.filter(({ path }) => path.startsWith('BepInEx/') || bootstrap.some((name) => name === path));
    const staged = new Set(deployed);
    const skipped = files.filter((file) => !staged.has(file)).map((file) => file.path);
    const digest = treeDigest(deployed);
    const key = revisionOf(root, game.id, community, profile, digest);
    const runtime = await runtimePath(home(game), gameFolder, key);
    const locations = [runtime, ...deploymentNames.map((name) => join(gameFolder, name))];
    const saves = game.saveDirectory ?? join(game.workingDirectory, 'saves');
    for (const path of [saves, await storagePath(saves)]) {
      if (locations.some((location) => pathOverlaps(location, path)))
        throw new Error('Keep the save folder outside BepInEx, its loader files and the prepared setup.');
    }
    // A different registration can still own a temporarily absent path, even while archived.
    for (const other of await instances.localGameLocations(signal)) {
      if (other.id === game.id) continue;
      const save = other.saveDirectory ?? join(other.workingDirectory, other.kind === 'local' ? 'saves' : 'game/saves');
      if (
        locations.some(
          (location) =>
            pathOverlaps(location, save) ||
            pathContains(location, other.workingDirectory) ||
            pathContains(location, other.executable),
        )
      )
        throw new Error('Another game or save folder uses a BepInEx path. Choose separate locations first.');
    }
    const existing = !!(await fileInfo(runtime));
    const live = existing ? await verifyRuntime(runtime, deployed, signal) : undefined;
    const defaults = new Map(deployed.map((file) => [file.path, file]));
    const effectiveFiles =
      live?.map((file) => {
        const original = defaults.get(file.path);
        return original?.sha256 === file.sha256
          ? original
          : { ...file, pin: original?.pin, action: 'session' as const };
      }) ?? deployed;
    if (!existing && treeDigest(await treeFiles(join(stored.directory, 'overlay'), signal)) !== stored.overlaySha256)
      throw new Error('The installed profile changed. Check the files or rebuild the profile.');
    const revision = revisionOf(installationId, key, stored.portable.sha256, roots);
    const active: ActiveThunderstoreProfile = { community, profile, roots, revision, enabled: selected.size };
    return {
      active,
      profileDigest: stored.portable.sha256,
      customized: selected.size !== stored.portable.pins.length,
      key,
      runtime,
      directory: stored.directory,
      gameFolder,
      packages: stored.portable.packages.filter(({ pin }) => selected.has(pin)),
      files: effectiveFiles,
      skipped,
      existing,
      installationId,
    };
  }

  async function plan(game: LocalInstance, request: ThunderstoreSelection | null, signal?: AbortSignal) {
    await requireRecovered(game);
    const next = request === null ? undefined : await prepare(game, request, signal);
    const detail = {
      instanceId: game.id,
      game: game.name,
      executable: game.executable,
      current: game.modProfile,
      selection: next?.active ?? null,
      runtime: next?.runtime,
      existing: next?.existing,
      packages: next?.packages ?? [],
      files: next?.files ?? [],
      skipped: next?.skipped ?? [],
    };
    const revision = revisionOf(detail, next && (await steamBuild(game)));
    return { next, review: { ...detail, revision } };
  }

  const api = {
    async profile(id: string, key: ProfileKey, signal?: AbortSignal) {
      const game = imported(await instances.find(id));
      const saved = await readProfile(root, key, signal);
      const { sha256, pins } = saved.portable;
      const roots = game.modChoices?.[sha256];
      return {
        ...saved,
        ...(Array.isArray(roots) &&
          roots.length <= pins.length &&
          roots.every((pin) => pins.includes(pin)) && { previousRoots: roots }),
      };
    },
    async pending(id: string) {
      return !busy(id) && (await hasReceipt(imported(await instances.find(id))));
    },
    recover(id: string) {
      return withClosedGame(id, (game) => recover(imported(game)));
    },
    review(id: string, selection: ThunderstoreSelection | null, signal?: AbortSignal) {
      return withClosedGame(id, async (game) => (await plan(imported(game), selection, signal)).review);
    },
    apply(id: string, selection: ThunderstoreSelection | null, revision: string, operation?: ProfileOperation) {
      return withClosedGame(id, async (current) => {
        const game = imported(current);
        const { next, review } = await plan(game, selection, operation?.signal);
        if (review.revision !== revision) throw new Error(changed);
        const updated = { ...game };
        if (next) {
          if (!next.existing) await stageRuntime(next.directory, next.runtime, next.files, rename, operation);
          await requireVacant(next.gameFolder);
          if ((await installation(root, game, operation?.signal)) !== next.installationId) throw new Error(changed);
          updated.modProfile = next.active;
          const choices = { ...game.modChoices };
          if (next.customized) choices[next.profileDigest] = next.active.roots;
          else delete choices[next.profileDigest];
          if (Object.keys(choices).length) updated.modChoices = choices;
          else delete updated.modChoices;
        } else delete updated.modProfile;
        operation?.signal.throwIfAborted();
        if (!next || next.existing) operation?.commit?.();
        return instances.write(updated);
      });
    },
  };
  return {
    api,
    recover,
    requireRecovered,
    async beforePlay(instance: StoredInstance, revision?: string | null) {
      if (instance.kind !== 'local' || instance.openSource) return;
      try {
        const active = instance.modProfile;
        if (revision !== undefined && revision !== (active?.revision ?? null)) throw new Error(changed);
        if (!active) return;
        const next = await prepare(instance, active);
        if (!next.existing || next.active.revision !== active.revision) throw new Error(changed);
        await deploy(home(instance), instance, next.key, rename);
      } catch (error) {
        // Do not put native error paths or archive metadata in shared launch reports.
        throw blocked(
          error instanceof Error && error.message === changed
            ? changed
            : 'BepInEx could not start. Close the game and open Mod profiles to recover or review your selection.',
        );
      }
    },
  };
}
