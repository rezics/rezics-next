import { constants } from 'node:fs';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { app, dialog, shell, type BrowserWindow } from 'electron';
import { desktopAppId } from './identity';
import { workspaceName, type Destination } from './workspace-menu';

export const developmentAppPath = process.defaultApp ? app.getAppPath() : undefined;

export async function createWorkspaceShortcut(window: BrowserWindow, workspace: Destination, locale?: string) {
  const name = workspaceName(workspace);
  const filename = `REZICS ${name}${locale ? ` (${locale})` : ''}.lnk`;
  let message: string;
  let detail: string;
  try {
    const choice = await dialog.showOpenDialog(window, {
      title: `Choose a folder for ${filename}`,
      defaultPath: app.getPath('desktop'),
      buttonLabel: 'Create Shortcut',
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
        description: `Open ${name} in REZICS Desktop`,
        appUserModelId: desktopAppId,
      });
      if (!saved) throw new Error('Shortcut creation failed.');
      await copyFile(link, join(folder, filename), constants.COPYFILE_EXCL);
    } finally {
      await rm(staging, { recursive: true, force: true }).catch(() => {});
    }
    message = `${name} shortcut created`;
    detail = 'This shortcut leaves your other windows and startup choice unchanged.';
  } catch (error) {
    message = `Couldn’t create the ${name} shortcut`;
    detail =
      (error as NodeJS.ErrnoException).code === 'EEXIST'
        ? `${filename} already exists. Choose another folder or rename the existing file.`
        : 'Choose a folder you can write to and try again.';
  }
  if (!window.isDestroyed()) await dialog.showMessageBox(window, { message, detail, buttons: ['OK'] }).catch(() => {});
}
