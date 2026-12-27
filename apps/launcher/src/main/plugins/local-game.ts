import { localGameSettingsPatch, type LocalGameApi, type LocalGameSettingsPatch } from '@rezics/launcher-contract';
import type { Launcher } from '@rezics/launcher-core';
import { createHash } from 'node:crypto';
import { access, realpath, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { isLocationRepair, type RepairReview } from '../../shared/agent-cloud';
import type { Picker } from '../../shared/desktop';
import type { DesktopRpcHandlers } from '../rpc-types';
import { reviewRevision, text } from '../rpc-values';

type SettingsHost = LocalGameApi & Pick<Launcher, 'checkLocalGameExecutable'>;

export type PreparedRepair = {
  review: RepairReview;
  apply(signal: AbortSignal): Promise<void>;
};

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
  phase: 'review' | 'save',
  signal: AbortSignal,
) {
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
  const inspectProgram = () =>
    location(executable, true).catch(() => {
      throw new Error('Choose an accessible game executable without links.');
    });
  if (patch.executable !== undefined) {
    if (process.platform === 'win32' && extname(executable).toLowerCase() !== '.exe')
      throw new Error('Choose a Windows game executable (.exe).');
    program = await inspectProgram();
    // Saving repeats file validation here and checks ownership inside the core write lock.
    if (phase === 'review' && relative(current.executable, executable)) {
      await core.checkLocalGameExecutable(executable, signal);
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
  if (program !== undefined && program !== (await inspectProgram()))
    throw new Error('The selected program changed. Choose the file again.');
  signal.throwIfAborted();
  const revision = createHash('sha256')
    .update(JSON.stringify([id, expected, patch, program, work, saves]))
    .digest('hex');
  return { current, locations: { executable, workingDirectory, saveDirectory, saveAvailable: !!saves, revision } };
}

export function localGameDesktop(
  core: SettingsHost,
  chosen: (value: unknown, field: Picker) => string,
  clearPaths: () => void,
  publishInstalled: () => void,
) {
  let active: AbortController | undefined;
  async function inspect(phase: 'review' | 'save', id: string, patch: LocalGameSettingsPatch, expected: string) {
    active?.abort();
    active = new AbortController();
    return reviewPaths(core, id, patch, expected, phase, active.signal);
  }
  async function save(
    id: string,
    patch: LocalGameSettingsPatch,
    expected: string,
    reviewed: unknown,
    signal?: AbortSignal,
  ) {
    if (patch.executable !== undefined || patch.workingDirectory !== undefined || patch.saveDirectory !== undefined) {
      const approved = reviewRevision(reviewed, 'game locations');
      const { locations } = await inspect('save', id, patch, expected);
      if (locations.revision !== approved)
        throw new Error('The selected files or folders changed. Review the locations again.');
      // A different native selection can supersede the review during file validation.
      localGameSettingsPatch(patch, chosen);
    }
    signal?.throwIfAborted();
    const instance = await core.updateLocalGameSettings(id, patch, expected);
    clearPaths();
    publishInstalled();
    return instance;
  }
  const handlers: Pick<DesktopRpcHandlers, keyof LocalGameApi> = {
    readLocalGameSettings: (id) => core.readLocalGameSettings(text(id)),
    async updateLocalGameSettings(id, value, revision, reviewed) {
      const expected = reviewRevision(revision, 'current game settings');
      return save(text(id), localGameSettingsPatch(value, chosen), expected, reviewed);
    },
  };
  return {
    handlers,
    async reviewLocalGameLocations(id: unknown, value: unknown, revision: unknown) {
      const expected = reviewRevision(revision, 'current game settings');
      const { locations } = await inspect('review', text(id), localGameSettingsPatch(value, chosen), expected);
      return locations;
    },
    async prepareAgentRepair(
      id: string,
      value: unknown,
      revision: unknown,
      reviewed: unknown,
    ): Promise<PreparedRepair> {
      const patch = localGameSettingsPatch(value, chosen);
      if (!isLocationRepair(patch)) throw new Error('Offer only the new program and its folders.');
      const expected = reviewRevision(revision, 'current game settings');
      const { current, locations } = await inspect('review', id, patch, expected);
      if (locations.revision !== reviewed || !relative(current.executable, locations.executable))
        throw new Error('Review the replacement program and folders again.');
      localGameSettingsPatch(patch, chosen);
      const { name, installSource, executable, workingDirectory, saveDirectory, defaultSaveDirectory } = current;
      const review: RepairReview = {
        original: {
          name,
          ...(installSource && { installSource }),
          executable,
          workingDirectory,
          saveDirectory,
          defaultSaveDirectory,
        },
        locations,
        patch,
      };
      return {
        review,
        async apply(signal) {
          signal.throwIfAborted();
          await save(id, localGameSettingsPatch(patch, chosen), expected, reviewed, signal);
        },
      };
    },
    abandonRendererRequests() {
      active?.abort();
    },
  };
}
