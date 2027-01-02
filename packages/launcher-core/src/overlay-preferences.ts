import {
  defaultOverlayShortcut,
  isControllerPreferences,
  isOverlayShortcut,
  type OverlayPreferences,
} from '@rezics/launcher-contract';
import { join } from 'node:path';
import { fileInfo, readJson, writeJson } from './storage.ts';

export async function openOverlayPreferences(dataDir: string) {
  const path = join(dataDir, 'overlay-preferences.json');
  const file = await fileInfo(path).catch(() => null);
  const stored =
    file?.isFile() && file.size <= 1024
      ? await readJson<Partial<OverlayPreferences>>(path).catch(() => undefined)
      : undefined;
  const value: OverlayPreferences =
    typeof stored?.enabled === 'boolean' && isOverlayShortcut(stored.shortcut)
      ? {
          enabled: stored.enabled,
          shortcut: stored.shortcut,
          ...(isControllerPreferences(stored.controller) && { controller: stored.controller }),
        }
      : { enabled: file === undefined, shortcut: defaultOverlayShortcut };
  return {
    value,
    async save(preferences: OverlayPreferences) {
      try {
        await writeJson(path, preferences);
      } catch {
        throw new Error('Could not save Overlay settings. Try again.');
      }
    },
  };
}
