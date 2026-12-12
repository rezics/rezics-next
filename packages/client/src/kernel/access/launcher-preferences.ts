/** The portable subset of Launcher settings shared by Access and the installed client. */
export const launcherShortcuts = ['ctrl-shift-space', 'ctrl-shift-f9', 'ctrl-shift-f10'] as const;
export const favoriteExtensionPattern = '^[a-z][a-z0-9-]{0,47}\\.[a-z][a-z0-9-]{0,47}$';
export const maxFavoriteExtensions = 100;

export type LauncherPreferences = {
  overlay?: { enabled: boolean; shortcut: (typeof launcherShortcuts)[number] };
  favoriteExtensions?: string[];
};

const extensionId = new RegExp(favoriteExtensionPattern, 'u');

function record(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
    Object.keys(value).every((key) => keys.includes(key))
  );
}

export function isLauncherPreferences(value: unknown): value is LauncherPreferences {
  if (!record(value, ['overlay', 'favoriteExtensions'])) return false;
  const { overlay, favoriteExtensions } = value;
  if (
    overlay !== undefined &&
    (!record(overlay, ['enabled', 'shortcut']) ||
      typeof overlay.enabled !== 'boolean' ||
      !launcherShortcuts.some((shortcut) => shortcut === overlay.shortcut))
  )
    return false;
  return (
    favoriteExtensions === undefined ||
    (Array.isArray(favoriteExtensions) &&
      favoriteExtensions.length <= maxFavoriteExtensions &&
      new Set(favoriteExtensions).size === favoriteExtensions.length &&
      Array.from(favoriteExtensions).every((id) => typeof id === 'string' && extensionId.test(id)))
  );
}
