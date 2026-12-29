import type { Launcher, SteamShortcutRequest } from '@rezics/launcher-core';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { libraryHostExecutable } from '../shared/identity';
import type { SteamShortcutDesktopApi } from '../shared/steam-shortcuts';
import type { DesktopRpcHandlers, PickOpenPath } from './rpc-types';
import { text } from './rpc-values';

type Draft = {
  id: string;
  accounts: Awaited<ReturnType<Launcher['steamShortcuts']['accounts']>>;
  review?: { request: SteamShortcutRequest; ticket: string; revision: string };
};

const stale = 'Review this shortcut again before adding it to Steam.';

export function steamShortcutDesktop(
  shortcuts: Pick<Launcher['steamShortcuts'], 'accounts' | 'preview' | 'apply'>,
  pick: PickOpenPath,
  launcherExecutable: string | undefined,
  defaultFolder = join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Steam', 'userdata'),
) {
  let current: Draft | undefined;
  let writing: Promise<unknown> | undefined;
  const hostExecutable = launcherExecutable && join(dirname(launcherExecutable), libraryHostExecutable);

  const handlers: Pick<DesktopRpcHandlers, keyof SteamShortcutDesktopApi> = {
    async readSteamAccounts(requestId, browse, ...extra) {
      if (writing || extra.length || typeof browse !== 'boolean') throw new Error(stale);
      if (!hostExecutable)
        throw new Error('Use the installed Windows version of REZICS Library to add Steam shortcuts.');
      const id = text(requestId, 64);
      const draft: Draft = { id, accounts: current?.id === id ? current.accounts : [] };
      current = draft;
      const folder = browse
        ? await pick({
            title: 'Choose Steam’s userdata folder or one account’s config folder',
            properties: ['openDirectory', 'noResolveAliases'],
            defaultPath: defaultFolder,
          })
        : defaultFolder;
      if (!folder || current !== draft) return null;
      const accounts = browse ? await shortcuts.accounts(folder) : await shortcuts.accounts(folder).catch(() => []);
      if (current !== draft) return null;
      draft.accounts = accounts;
      return accounts.map(({ id, name }) => ({ id, ...(name && { name }) }));
    },
    async previewSteamShortcut(requestId, instanceId, accountId, title, ...extra) {
      if (!hostExecutable || writing || extra.length || !current || current.id !== requestId) throw new Error(stale);
      const draft: Draft = { id: current.id, accounts: current.accounts };
      current = draft;
      const account = draft.accounts.find((item) => item.id === accountId);
      if (!account) throw new Error('Choose a Steam account from this folder.');
      const request = {
        instanceId: text(instanceId),
        title: text(title, 160),
        configDirectory: account.configDirectory,
        hostExecutable,
      };
      const { revision, appId, gameId, ...preview } = await shortcuts.preview(request);
      if (current !== draft) throw new Error(stale);
      const ticket = randomUUID();
      draft.review = { request, ticket, revision };
      return { ...preview, ticket };
    },
    async applySteamShortcut(requestId, ticket, steamStopped, confirmWrite, ...extra) {
      if (writing || extra.length || !current?.review || current.id !== requestId || current.review.ticket !== ticket)
        throw new Error(stale);
      if (steamStopped !== true || confirmWrite !== true)
        throw new Error('Close Steam and confirm the shortcut write.');
      const { request, revision } = current.review;
      delete current.review;
      try {
        writing = shortcuts.apply(request, { revision, steamStopped, confirmWrite });
        await writing;
      } finally {
        writing = undefined;
      }
    },
    async discardSteamShortcut(requestId, ticket, ...extra) {
      if (extra.length) throw new Error(stale);
      if (!current || current.id !== requestId) return;
      if (ticket === undefined) current = undefined;
      else if (current.review?.ticket === ticket) delete current.review;
    },
  };

  return {
    handlers,
    async abandonRendererRequests() {
      current = undefined;
      // An approved write must finish before the desktop releases its profile on quit.
      await writing?.catch(() => {});
    },
  };
}
