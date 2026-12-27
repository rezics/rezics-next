import { localGameSettingsPatch, type LocalGameApi, type LocalGameSettingsPatch } from '@rezics/launcher-contract';
import type { Launcher } from '@rezics/launcher-core';
import { createHash } from 'node:crypto';
import { access, realpath, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import type { LocationReview, Picker } from '../../shared/desktop';
import type { DesktopRpcHandlers } from '../rpc-types';
import { reviewRevision, text } from '../rpc-values';

type SettingsHost = LocalGameApi &
  Pick<Launcher, 'libraryImport' | 'listInstances' | 'listArchivedInstances' | 'visualNovelInstallations'>;

const registered = 'Another installation uses this program. Open that copy in Library or choose a different file.';

async function checkRegistration(core: SettingsHost, id: string, executable: string, signal: AbortSignal) {
  // Use the same active and archived executable index as folder import. Never confirm an import here.
  const scan = await core.libraryImport.scan(dirname(executable), 'folder', signal).catch(() => undefined);
  signal.throwIfAborted();
  const candidate = scan?.preview.games
    .flatMap((game) => game.candidates)
    .find((item) => !relative(item.executable, executable));
  if (candidate) {
    const other = candidate.duplicate;
    if (other?.archived)
      throw new Error(
        'This program belongs to an archived installation. Restore it from Archived instances or choose another file.',
      );
    if (other && other.instanceId !== id) throw new Error(registered);
    return false;
  }

  // Single-file picks can include launchers and helpers deliberately omitted by discovery.
  // Compare the active records one at a time and report the limit of the public archive API.
  for (const game of await core.listInstances()) {
    signal.throwIfAborted();
    if (game.kind !== 'local' || game.id === id) continue;
    const other = await core.readLocalGameSettings(game.id);
    if (!relative(other.executable, executable)) throw new Error(registered);
  }
  for (const other of await core.visualNovelInstallations()) {
    if (!relative(other.executable, executable))
      throw new Error('A visual novel uses this program. Check Library and Archived instances.');
  }
  return (await core.listArchivedInstances()).some((game) => game.kind === 'local');
}

async function location(path: string, file: boolean) {
  const actual = await realpath(path);
  const info = await stat(actual, { bigint: true });
  if (relative(path, actual) || (file ? !info.isFile() : !info.isDirectory())) throw new Error();
  await access(actual, file ? constants.X_OK : constants.R_OK);
  return [info.dev, info.ino, ...(file ? [info.size, info.mtimeNs, info.ctimeNs] : [])].join(':');
}

async function reviewPaths(
  core: SettingsHost,
  id: string,
  patch: LocalGameSettingsPatch,
  expected: string,
  signal: AbortSignal,
): Promise<LocationReview> {
  const current = await core.readLocalGameSettings(id);
  if (current.openSource || current.revision !== expected)
    throw new Error('These game settings changed. Review them again.');
  const executable = patch.executable ?? current.executable;
  const workingDirectory =
    patch.workingDirectory ??
    (patch.workingDirectory === null || current.defaultWorkingDirectory
      ? dirname(executable)
      : current.workingDirectory);
  const saveDirectory =
    patch.saveDirectory ??
    (patch.saveDirectory === null || current.defaultSaveDirectory
      ? join(workingDirectory, 'saves')
      : current.saveDirectory);

  // A player can still repair the backup folder with the game drive disconnected.
  let program: string | undefined;
  let work: string | undefined;
  let archiveUnchecked = false;
  if (patch.executable !== undefined) {
    if (process.platform === 'win32' && extname(executable).toLowerCase() !== '.exe')
      throw new Error('Choose a Windows game executable (.exe).');
    const inspectProgram = () =>
      location(executable, true).catch(() => {
        throw new Error('Choose an accessible game executable without links.');
      });
    program = await inspectProgram();
    if (relative(current.executable, executable)) {
      archiveUnchecked = await checkRegistration(core, id, executable, signal);
      if (program !== (await inspectProgram())) throw new Error('The selected program changed. Choose the file again.');
    }
  }
  if (patch.executable !== undefined || patch.workingDirectory !== undefined) {
    work = await location(workingDirectory, false).catch(() => {
      throw new Error('Choose an accessible working folder or clear it to follow the game executable.');
    });
  }
  const saves = await location(saveDirectory, false).catch((error: NodeJS.ErrnoException) => {
    if (!patch.saveDirectory && error.code === 'ENOENT') return null;
    throw new Error('Choose an accessible save folder without links or clear it to use the default.');
  });
  signal.throwIfAborted();
  const revision = createHash('sha256')
    .update(JSON.stringify([id, expected, patch, program, work, saves, archiveUnchecked]))
    .digest('hex');
  return { executable, workingDirectory, saveDirectory, saveAvailable: !!saves, archiveUnchecked, revision };
}

export function localGameDesktop(
  core: SettingsHost,
  chosen: (value: unknown, field: Picker) => string,
  clearPaths: () => void,
  publishInstalled: () => void,
) {
  let active: AbortController | undefined;
  async function inspect(id: string, patch: LocalGameSettingsPatch, expected: string) {
    active?.abort();
    active = new AbortController();
    return reviewPaths(core, id, patch, expected, active.signal);
  }
  const handlers: Pick<DesktopRpcHandlers, keyof LocalGameApi> = {
    readLocalGameSettings: (id) => core.readLocalGameSettings(text(id)),
    async updateLocalGameSettings(id, value, revision, reviewed) {
      const expected = reviewRevision(revision, 'current game settings');
      const patch = localGameSettingsPatch(value, chosen);
      if (patch.executable !== undefined || patch.workingDirectory !== undefined || patch.saveDirectory !== undefined) {
        const approved = reviewRevision(reviewed, 'game locations');
        const fresh = await inspect(text(id), patch, expected);
        if (fresh.revision !== approved)
          throw new Error('The selected files or folders changed. Review the locations again.');
        // A different native selection can supersede the review during a scan.
        localGameSettingsPatch(patch, chosen);
      }
      const instance = await core.updateLocalGameSettings(text(id), patch, expected);
      clearPaths();
      publishInstalled();
      return instance;
    },
  };
  return {
    handlers,
    reviewLocalGameLocations(id: unknown, value: unknown, revision: unknown) {
      return inspect(
        text(id),
        localGameSettingsPatch(value, chosen),
        reviewRevision(revision, 'current game settings'),
      );
    },
    abandonRendererRequests() {
      active?.abort();
    },
  };
}
