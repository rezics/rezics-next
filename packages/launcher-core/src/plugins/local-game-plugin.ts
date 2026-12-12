import {
  localGameArguments,
  localGamePlugin,
  localGameSettingsPatch,
  type LocalGameSettings,
  type LocalGameSettingsPatch,
} from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, realpath } from 'node:fs/promises';
import { dirname, extname, isAbsolute, parse, relative, sep } from 'node:path';
import {
  instanceView,
  parseSubjectId,
  pathOverlaps,
  type Instances,
  type LocalInstance,
  type StoredInstance,
} from '../instances.ts';
import { discoverLocalSave } from '../local-save-discovery.ts';
import { fileInfo, storagePath } from '../storage.ts';

export type LocalGamePluginOptions = {
  instances: Pick<Instances, 'find' | 'saveRoots'>;
  dataDir: string;
};

function localGame(instance: StoredInstance) {
  if (instance.kind !== 'local') throw new Error('Choose a local game.');
  return instance;
}

function playerGame(instance: LocalInstance) {
  if (instance.kind !== 'local' || instance.openSource !== undefined) {
    throw new Error('Only games you imported can use local game settings.');
  }
}

function revision(instance: LocalInstance) {
  return createHash('sha256').update(JSON.stringify(instance)).digest('hex');
}

function contains(directory: string, path: string) {
  const offset = relative(directory, path);
  return !isAbsolute(offset) && offset !== '..' && !offset.startsWith('..' + sep);
}

function absolutePath(value: unknown) {
  if (typeof value !== 'string' || !isAbsolute(value) || value.includes('\0')) {
    throw new Error('Choose an absolute file or folder path.');
  }
  return value;
}

type Location = 'executable' | 'workingDirectory' | 'saveDirectory';
const unavailable = {
  executable: 'Choose an existing game executable with permission to run.',
  workingDirectory: 'Choose an existing, accessible working folder.',
  saveDirectory: 'Choose an existing, accessible save folder.',
};

async function checkedPath(path: string, field: Location, profile: string | undefined, selected = false) {
  const file = field === 'executable';
  const actual = await realpath(absolutePath(path)).catch(() => undefined);
  const info = actual && (await fileInfo(actual).catch(() => undefined));
  if (!actual || !info || !(file ? info.isFile() : info.isDirectory()) || (!selected && relative(actual, path))) {
    throw new Error(unavailable[field]);
  }
  if (profile && contains(profile, actual)) throw new Error('Choose a location outside the Launcher data folder.');
  if (file && process.platform === 'win32' && extname(actual).toLowerCase() !== '.exe') {
    throw new Error('Choose a Windows game executable (.exe).');
  }
  await access(actual, field === 'saveDirectory' ? constants.R_OK : constants.X_OK).catch(() => {
    throw new Error(unavailable[field]);
  });
  return actual;
}

export function checkSaveLocation(folder: string, profile: string, game: LocalInstance) {
  if (
    parse(folder).root === folder ||
    pathOverlaps(folder, profile) ||
    contains(folder, game.executable) ||
    contains(folder, game.workingDirectory)
  ) {
    throw new Error('Choose a dedicated save folder separate from the game files and Launcher data.');
  }
}

function argumentsFor(instance: LocalInstance) {
  return instance.launchArguments === undefined ? [] : localGameArguments(instance.launchArguments);
}

export function createLocalGamePlugin({ instances, dataDir }: LocalGamePluginOptions) {
  return {
    manifest: localGamePlugin,
    async settings(id: string): Promise<LocalGameSettings> {
      const instance = localGame(await instances.find(id));
      const { name, executable, workingDirectory } = instance;
      const { openSource, subjectId, installSource } = instanceView(instance);
      const profile = openSource ? undefined : await storagePath(dataDir);
      const [root] = await instances.saveRoots(instance);
      if (!root) throw new Error('Could not determine the save folder.');
      const issues: LocalGameSettings['issues'] = {};
      const check = async (path: string, field: Location) => {
        try {
          if (field === 'saveDirectory' && profile) checkSaveLocation(path, profile, instance);
          await checkedPath(path, field, profile);
        } catch (error) {
          issues[field] = error instanceof Error ? error.message : unavailable[field];
        }
      };
      await Promise.all([
        check(executable, 'executable'),
        check(workingDirectory, 'workingDirectory'),
        check(root.path, 'saveDirectory'),
      ]);
      let launchArguments: string[] = [];
      if (!openSource) {
        try {
          launchArguments = argumentsFor(instance);
        } catch {
          issues.launchArguments = 'Replace or clear the invalid launch arguments in Settings.';
        }
      }
      const saveSuggestion =
        profile && !issues.executable && !issues.workingDirectory
          ? await discoverLocalSave(instance, profile)
          : undefined;
      return {
        name,
        revision: revision(instance),
        ...(openSource && { openSource }),
        ...(subjectId && { subjectId }),
        ...(installSource && { installSource }),
        executable,
        workingDirectory,
        defaultWorkingDirectory: workingDirectory === dirname(executable),
        saveDirectory: root.path,
        defaultSaveDirectory: !instance.saveDirectory,
        ...(saveSuggestion && { saveSuggestion }),
        launchArguments,
        issues,
      };
    },

    // The launcher holds the instance lock through this review and the subsequent write.
    async edit(id: string, value: LocalGameSettingsPatch, expectedRevision: string) {
      const current = localGame(await instances.find(id));
      playerGame(current);
      if (expectedRevision !== revision(current)) throw new Error('These game settings changed. Review them again.');
      const patch = localGameSettingsPatch(value, absolutePath);
      const next = { ...current };
      if (patch.installSource === null) delete next.installSource;
      else if (patch.installSource !== undefined) next.installSource = patch.installSource;
      if (patch.subjectId === null) delete next.subjectId;
      else if (patch.subjectId !== undefined) next.subjectId = parseSubjectId(patch.subjectId);
      if (patch.name !== undefined) next.name = patch.name;
      if (patch.launchArguments !== undefined) {
        if (patch.launchArguments.length) next.launchArguments = patch.launchArguments;
        else delete next.launchArguments;
      }
      const profile = await storagePath(dataDir);
      if (patch.executable !== undefined) {
        next.executable = await checkedPath(patch.executable, 'executable', profile, true);
        if (current.workingDirectory === dirname(current.executable)) next.workingDirectory = dirname(next.executable);
      }
      if (patch.workingDirectory === null) {
        next.workingDirectory = await checkedPath(dirname(next.executable), 'workingDirectory', profile);
      } else if (patch.workingDirectory !== undefined) {
        next.workingDirectory = await checkedPath(patch.workingDirectory, 'workingDirectory', profile, true);
      }
      if (patch.saveDirectory === null) delete next.saveDirectory;
      else if (patch.saveDirectory !== undefined) {
        next.saveDirectory = await checkedPath(patch.saveDirectory, 'saveDirectory', profile, true);
      }
      const pathsChanged =
        current.executable !== next.executable ||
        current.workingDirectory !== next.workingDirectory ||
        current.saveDirectory !== next.saveDirectory;
      if (pathsChanged) {
        const [root] = await instances.saveRoots(next);
        if (!root) throw new Error('Could not determine the save folder.');
        checkSaveLocation(root.path, profile, next);
      }
      return { current, next, pathsChanged };
    },

    async folder(instance: LocalInstance) {
      localGame(instance);
      return checkedPath(
        instance.workingDirectory,
        'workingDirectory',
        instance.openSource ? undefined : await storagePath(dataDir),
      );
    },

    async launchArguments(instance: LocalInstance) {
      playerGame(instance);
      const profile = await storagePath(dataDir);
      await Promise.all([
        checkedPath(instance.executable, 'executable', profile),
        checkedPath(instance.workingDirectory, 'workingDirectory', profile),
      ]);
      return argumentsFor(instance);
    },
  };
}
