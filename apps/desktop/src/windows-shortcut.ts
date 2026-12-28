import { constants } from 'node:fs';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { app, dialog, shell, type BrowserWindow } from 'electron';
import { desktopAppId } from './identity';
import type { NativeWords } from './native-words';
import type { Destination } from './workspace-menu';

export const developmentAppPath = process.defaultApp ? app.getAppPath() : undefined;

export async function createWorkspaceShortcut(
  window: BrowserWindow,
  workspace: Destination,
  words: NativeWords,
  locale?: string,
) {
  const name = words.products[workspace.key];
  const filename = `REZICS ${workspace.shortcutName}${locale ? ` (${locale})` : ''}.lnk`;
  let message: string;
  let detail: string;
  try {
    const choice = await dialog.showOpenDialog(window, {
      title: words.folder(filename),
      defaultPath: app.getPath('desktop'),
      buttonLabel: words.shortcut,
      properties: ['openDirectory', 'dontAddToRecent'],
    });
    const [folder] = choice.filePaths;
    if (window.isDestroyed() || choice.canceled || !folder) return;

    // Electron's create operation overwrites. Publish only if the chosen name is free.
    const staging = await mkdtemp(join(app.getPath('temp'), 'rezics-shortcut-'));
    try {
      const link = join(staging, filename);
      const prefix = developmentAppPath ? `"${developmentAppPath}" ` : '';
      const saved = shell.writeShortcutLink(link, {
        target: process.execPath,
        args: `${prefix}-- workspace=${workspace.key}${locale ? '.' + locale : ''}`,
        description: `Open ${workspace.shortcutName} in REZICS Desktop`,
        appUserModelId: desktopAppId,
      });
      if (!saved) throw new Error('Shortcut creation failed.');
      await copyFile(link, join(folder, filename), constants.COPYFILE_EXCL);
    } finally {
      await rm(staging, { recursive: true, force: true }).catch(() => {});
    }
    message = words.shortcutCreated(name);
    detail = words.shortcutDetail;
  } catch (error) {
    message = words.shortcutFailed(name);
    detail =
      (error as NodeJS.ErrnoException).code === 'EEXIST' ? words.shortcutExists(filename) : words.shortcutDenied;
  }
  if (!window.isDestroyed())
    await dialog.showMessageBox(window, { message, detail, buttons: [words.ok] }).catch(() => {});
}
