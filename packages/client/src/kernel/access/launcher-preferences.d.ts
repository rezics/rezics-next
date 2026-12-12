/** The portable subset of Launcher settings shared by Access and the installed client. */
export declare const launcherShortcuts: readonly ['ctrl-shift-space', 'ctrl-shift-f9', 'ctrl-shift-f10'];
export declare const favoriteExtensionPattern = "^[a-z][a-z0-9-]{0,47}\\.[a-z][a-z0-9-]{0,47}$";
export declare const maxFavoriteExtensions = 100;
export type LauncherPreferences = {
    overlay?: {
        enabled: boolean;
        shortcut: (typeof launcherShortcuts)[number];
    };
    favoriteExtensions?: string[];
};
export declare function isLauncherPreferences(value: unknown): value is LauncherPreferences;
