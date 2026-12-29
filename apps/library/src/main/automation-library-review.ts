import { dialog, type BrowserWindow } from 'electron';
import type { LibraryReview } from './automation-library';

// Keep Electron out of the installed command and its stdio server.
export function desktopLibraryReview(window: () => BrowserWindow | null): LibraryReview {
  function current() {
    const owner = window();
    return owner && !owner.isDestroyed() && owner.isVisible() ? owner : null;
  }

  return {
    active: () => current() !== null,
    onHide(withdraw) {
      const owner = current();
      if (!owner) throw new Error('Open Library to offer access.');
      owner.on('hide', withdraw);
      owner.on('closed', withdraw);
      return () => {
        owner.off('hide', withdraw);
        owner.off('closed', withdraw);
      };
    },
    async pick(kind) {
      const owner = current();
      if (!owner) return null;
      const result = await dialog.showOpenDialog(owner, {
        title: kind === 'folder' ? 'Choose a folder for the assistant' : 'Choose a file for the assistant',
        properties: [kind === 'folder' ? 'openDirectory' : 'openFile', 'noResolveAliases'],
        buttonLabel: 'Choose',
      });
      return result.canceled || current() !== owner ? null : (result.filePaths[0] ?? null);
    },
    async approve(message, details, action) {
      const owner = current();
      if (!owner) return false;
      // Native dialogs have limited height. Show the entire proposal in order before the final decision.
      const pages = details.match(/[\s\S]{1,700}/gu) ?? [''];
      for (const [index, page] of pages.entries()) {
        if (current() !== owner) return false;
        const last = index + 1 === pages.length;
        const result = await dialog.showMessageBox(owner, {
          type: 'question',
          title: 'REZICS Library · Assistant request',
          message,
          detail: pages.length === 1 ? page : `Part ${index + 1} of ${pages.length}\n\n${page}`,
          buttons: ['Cancel', last ? action : 'Next'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });
        if (result.response !== 1) return false;
      }
      return current() === owner;
    },
  };
}
