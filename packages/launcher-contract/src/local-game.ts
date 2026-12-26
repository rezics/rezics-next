import { parseInstallSource, type InstallSource } from './install-source.ts';
import type { Instance, OpenSourceInstallation } from './index.ts';

export const localGamePlugin = {
  id: 'local-game',
  hostCommands: {
    'list-thunderstore-profiles': { input: 'none', description: 'List prepared local profiles by community and name.' },
    'read-thunderstore-profile': {
      input: 'json',
      description: 'Inspect installed files and exact dependencies for a community and profile.',
    },
    'preview-thunderstore-play': {
      input: 'json',
      description: 'Review one installed game and selected mods, or return to the original game.',
    },
    'select-thunderstore-profile': {
      input: 'json',
      description: 'Approve the reviewed BepInEx setup for Play with its exact revision.',
    },
    'recover-thunderstore': {
      input: 'text',
      argument: 'instance-id',
      description: 'Return verified BepInEx files after an interrupted session.',
    },
  },
  desktopCommands: [
    'readLocalGameSettings',
    'updateLocalGameSettings',
    'listThunderstoreProfiles',
    'hasThunderstoreRecovery',
    'readThunderstoreProfile',
    'checkThunderstoreProfile',
    'chooseThunderstorePackages',
    'chooseThunderstoreShare',
    'copyThunderstoreProfile',
    'readThunderstoreConfig',
    'openThunderstorePackage',
    'collectThunderstorePackages',
    'previewThunderstoreProfile',
    'saveThunderstoreProfile',
    'exportThunderstoreProfile',
    'previewThunderstorePlay',
    'selectThunderstoreProfile',
    'recoverThunderstore',
    'discardThunderstoreDraft',
  ],
  instanceKind: 'local',
  createsInstance: false,
  contributesLocalImport: false,
  gamePanels: { overview: 'overview', thunderstore: 'game', settings: 'game' },
  libraryPanels: [],
  observesGameSessions: false,
} as const;

export type LocalSaveSuggestion = {
  engine: 'RPG Maker MV' | 'RPG Maker MZ' | "Ren'Py";
  evidence: string[];
  fileCount: number;
  selection: { instanceId: string; game: 'rezics.local'; directory: string; evidenceRevision: string };
};

export type LocalGameSettings = {
  installSource?: InstallSource;
  subjectId?: string;
  name: string;
  revision: string;
  openSource?: OpenSourceInstallation;
  executable: string;
  workingDirectory: string;
  defaultWorkingDirectory: boolean;
  saveDirectory: string;
  defaultSaveDirectory: boolean;
  saveSuggestion?: LocalSaveSuggestion;
  launchArguments: string[];
  issues: Partial<Record<'executable' | 'workingDirectory' | 'saveDirectory' | 'launchArguments', string>>;
};

export type LocalGameSettingsPatch = {
  installSource?: InstallSource | null;
  subjectId?: string | null;
  name?: string;
  executable?: string;
  workingDirectory?: string | null;
  saveDirectory?: string | null;
  launchArguments?: string[];
};

export interface LocalGameApi {
  readLocalGameSettings(id: string): Promise<LocalGameSettings>;
  updateLocalGameSettings(id: string, patch: LocalGameSettingsPatch, revision: string): Promise<Instance>;
}

export const localGameArgumentLimits = { count: 64, length: 1024, total: 8192 } as const;

export function localGameArguments(value: unknown): string[] {
  const { count, length, total } = localGameArgumentLimits;
  if (!Array.isArray(value) || value.length > count) throw new Error(`Use up to ${count} launch arguments.`);
  const result: string[] = [];
  let size = 0;
  for (const argument of value) {
    if (
      typeof argument !== 'string' ||
      !argument.trim() ||
      argument.length > length ||
      /[\x00-\x1f\x7f-\x9f\u2028\u2029]/u.test(argument)
    ) {
      throw new Error(`Enter one argument per line, up to ${length} characters each, without control characters.`);
    }
    size += argument.length;
    if (size > total) throw new Error(`Use up to ${total} characters across all launch arguments.`);
    result.push(argument);
  }
  return result;
}

export function localGameSettingsPatch(
  value: unknown,
  path: (input: unknown, field: 'executable' | 'workingDirectory' | 'saveDirectory') => string,
): LocalGameSettingsPatch {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).length) {
    throw new Error('Choose at least one game setting to change.');
  }
  const patch: LocalGameSettingsPatch = {};
  for (const [key, input] of Object.entries(value)) {
    switch (key) {
      case 'installSource':
        patch.installSource = input === null ? null : parseInstallSource(input);
        break;
      case 'subjectId':
        if (input !== null && (typeof input !== 'string' || input.length > 36)) throw new Error('Invalid Subject ID.');
        patch.subjectId = input;
        break;
      case 'name':
        if (typeof input !== 'string' || !input.trim() || input.trim().length > 120 || /[\x00-\x1f\x7f]/u.test(input)) {
          throw new Error('Enter a game name between 1 and 120 characters.');
        }
        patch.name = input.trim();
        break;
      case 'executable':
        patch.executable = path(input, key);
        break;
      case 'workingDirectory':
      case 'saveDirectory':
        patch[key] = input === null ? null : path(input, key);
        break;
      case 'launchArguments':
        patch.launchArguments = localGameArguments(input);
        break;
      default:
        throw new Error('Unknown local game setting.');
    }
  }
  return patch;
}
