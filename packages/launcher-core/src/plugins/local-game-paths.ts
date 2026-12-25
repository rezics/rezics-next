import { constants } from 'node:fs';
import { access, realpath } from 'node:fs/promises';
import { extname, isAbsolute, relative, sep } from 'node:path';
import { fileInfo } from '../storage.ts';

export function contains(directory: string, path: string) {
  const offset = relative(directory, path);
  return !isAbsolute(offset) && offset !== '..' && !offset.startsWith('..' + sep);
}

export function absolutePath(value: unknown) {
  if (typeof value !== 'string' || !isAbsolute(value) || value.includes('\0')) {
    throw new Error('Choose an absolute file or folder path.');
  }
  return value;
}

export type Location = 'executable' | 'workingDirectory' | 'saveDirectory';
export const unavailable = {
  executable: 'Choose an existing game executable with permission to run.',
  workingDirectory: 'Choose an existing, accessible working folder.',
  saveDirectory: 'Choose an existing, accessible save folder.',
};

export async function checkedPath(path: string, field: Location, profile: string | undefined, selected = false) {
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
