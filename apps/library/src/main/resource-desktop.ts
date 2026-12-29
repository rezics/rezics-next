import { dialog, shell, type BrowserWindow } from 'electron';
import { lstatSync } from 'node:fs';
import type { DeviceOptions, createRezicsDevice } from './rezics-device';
import { createResourceCloud } from './resource-cloud';
import type { OpenDestination, ResourcePorts } from './resource-library';

function reveal(target: OpenDestination) {
  // Finder can treat a directory bundle as an application.
  return target.kind === 'file' || (target.kind === 'folder' && process.platform === 'darwin');
}

function visibleText(text: string) {
  return text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (c) => '\\u{' + c.codePointAt(0)!.toString(16) + '}');
}

export function resourceDesktop(
  device: ReturnType<typeof createRezicsDevice>,
  { catalogUrl, openExternal, fetcher }: DeviceOptions,
  getWindow: () => BrowserWindow | null,
): ResourcePorts {
  const currentAccount = () => device.currentAccount(true);
  const connection = { catalogUrl, currentAccount, authorize: device.authorize, ...(fetcher && { fetcher }) };
  function active() {
    const owner = getWindow();
    return owner && !owner.isDestroyed() && owner.isVisible() ? owner : null;
  }

  return {
    currentAccount,
    cloud: (id, signal) => createResourceCloud(connection, id, signal),
    async review({ destination, ref, name, target }) {
      const owner = active();
      if (!owner) return false;
      const action =
        destination.kind === 'url' ? 'Open in browser' : reveal(destination) ? 'Show in folder' : 'Open folder';
      const address = destination.kind === 'url' ? new URL(destination.url).href : destination.path;
      const detail =
        visibleText(name) +
        '\n' +
        visibleText(target) +
        '\n' +
        ref.scope +
        ' · v' +
        ref.revision +
        '\n\n' +
        visibleText(address);
      const pages = detail.match(/[\s\S]{1,600}/gu)!;
      for (const [index, page] of pages.entries()) {
        if (active() !== owner) return false;
        const result = await dialog.showMessageBox(owner, {
          type: 'question',
          title: 'REZICS Library',
          message: action + '?',
          detail: pages.length === 1 ? page : 'Part ' + (index + 1) + ' of ' + pages.length + '\n\n' + page,
          buttons: ['Cancel', index === pages.length - 1 ? action : 'Next'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });
        if (result.response !== 1) return false;
      }
      return active() === owner;
    },
    async dispatch(destination) {
      if (!active()) throw new Error('Reopen Library first.');
      if (destination.kind === 'url') return openExternal(new URL(destination.url).href);
      const entry = lstatSync(destination.path);
      if (!(destination.kind === 'folder' ? entry.isDirectory() : entry.isFile()))
        throw new Error('Check the selected item again.');
      if (reveal(destination)) return shell.showItemInFolder(destination.path);
      if (await shell.openPath(destination.path)) throw new Error('The folder could not be opened.');
    },
  };
}
