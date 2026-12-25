import { localGameArguments } from './local-game.ts';

export const visualNovelPresetLimit = 12;
export type VisualNovelPreset = {
  id: string;
  label: string;
  language?: string;
  patch?: string;
  executable?: string;
  workingDirectory?: string;
  argumentCount: number;
  issue?: string;
};

export type VisualNovelPresets = {
  revision: string;
  saveDirectory?: string;
  directIssue?: string;
  saveIssue?: string;
  direct: { executable: string; workingDirectory: string };
  active: string | null;
  presets: VisualNovelPreset[];
  damaged: boolean;
};

export type VisualNovelPresetChange =
  | {
      action: 'save';
      id?: string;
      label: string;
      language?: string | null;
      patch?: string | null;
      executable?: string | null;
      workingDirectory?: string | null;
      args?: string[];
    }
  | { action: 'select'; id: string | null }
  | { action: 'remove'; id: string }
  | { action: 'reset' };

export interface VisualNovelPresetsApi {
  readVisualNovelPresets(id: string): Promise<VisualNovelPresets>;
  editVisualNovelPresets(id: string, change: VisualNovelPresetChange, revision: string): Promise<VisualNovelPresets>;
}

export function isPresetText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim().length <= 60 &&
    !/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value)
  );
}

export function presetText(value: unknown, field: string) {
  if (!isPresetText(value)) {
    throw new Error('Enter a ' + field + ' of 1 to 60 characters.');
  }
  return value.trim();
}

export function presetLabel(input: unknown) {
  const value = presetText(input, 'preset name');
  if (value.toLowerCase() === 'direct launch') throw new Error('Direct launch is reserved for the original game.');
  return value;
}

export function visualNovelPresetChange(
  input: unknown,
  picked: (value: unknown, field: 'executable' | 'workingDirectory') => string,
): VisualNovelPresetChange {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid launch preset.');
  const fields = input as Record<string, unknown>;
  function keys(...allowed: string[]) {
    if (Object.keys(fields).some((key) => !allowed.includes(key) && key !== 'action'))
      throw new Error('Unknown preset option.');
  }
  function id() {
    if (typeof fields.id !== 'string' || !/^[a-f0-9-]{36}$/.test(fields.id)) throw new Error('Select a saved preset.');
    return fields.id;
  }
  switch (fields.action) {
    case 'reset':
      keys();
      return { action: 'reset' };
    case 'remove':
      keys('id');
      return { action: 'remove', id: id() };
    case 'select':
      keys('id');
      return { action: 'select', id: fields.id === null ? null : id() };
    case 'save': {
      keys('id', 'label', 'language', 'patch', 'executable', 'workingDirectory', 'args');
      const result: VisualNovelPresetChange = { action: 'save', label: presetLabel(fields.label) };
      if (fields.id !== undefined) result.id = id();
      for (const key of ['language', 'patch'] as const) {
        if (fields[key] !== undefined)
          result[key] = fields[key] === null ? null : presetText(fields[key], key + ' label');
      }
      for (const key of ['executable', 'workingDirectory'] as const) {
        if (fields[key] !== undefined) result[key] = fields[key] === null ? null : picked(fields[key], key);
      }
      if (fields.args !== undefined) result.args = localGameArguments(fields.args);
      return result;
    }
    default:
      throw new Error('Choose a preset action.');
  }
}
