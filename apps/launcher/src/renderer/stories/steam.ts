import type { Instance } from '@rezics/launcher-contract';
import type { SteamAccount, SteamReview, SteamShortcutDesktopApi } from '../../shared/steam-shortcuts';

export function steamShortcuts(instance: (id: string) => Instance, changeFile: boolean): SteamShortcutDesktopApi {
  const local = [
    {
      id: '13407829',
      name: 'North Pier',
      configDirectory: 'C:\\Program Files (x86)\\Steam\\userdata\\13407829\\config',
    },
    { id: '92401753', name: 'Mira', configDirectory: 'C:\\Program Files (x86)\\Steam\\userdata\\92401753\\config' },
  ];
  const other = [{ id: '38152940', configDirectory: 'D:\\Games\\Steam\\userdata\\38152940\\config' }];
  const saved = new Map<string, Map<string, string>>();
  saved.set(local[1]!.id, new Map([['game-harbor', 'Harbor Pilot']]));
  const workingDirectory = 'C:\\Program Files\\REZICS Launcher';
  let accounts: (SteamAccount & { configDirectory: string })[];
  let review: (SteamReview & { request: string; account: string }) | undefined;

  return {
    async readSteamAccounts(_, browse) {
      review = undefined;
      accounts = browse ? other : local;
      return accounts.map(({ id, name }) => ({ id, ...(name && { name }) }));
    },
    async previewSteamShortcut(request, id, accountId, title) {
      const account = accounts.find((entry) => entry.id === accountId)!;
      const previous = saved.get(accountId);
      if (previous?.has(id))
        throw new Error(
          'Steam already has a shortcut for this installation. Use it in your Steam Library or choose another account.',
        );
      if (previous && [...previous.values()].includes(title))
        throw new Error('Another Steam shortcut has this app ID. Choose another shortcut title.');
      const destination = account.configDirectory + '\\shortcuts.vdf';
      const preview = {
        ticket: crypto.randomUUID(),
        instanceId: id,
        instanceName: instance(id).name,
        title,
        workingDirectory,
        executable: workingDirectory + '\\rezics-launcher-host.exe',
        launchOptions: '--data-dir "C:\\Users\\Mira\\AppData\\Roaming\\REZICS Launcher" steam-play ' + id,
        destination,
        backup: previous ? destination + '.rezics-backup-' + '583ed3a4'.repeat(8) : null,
      };
      review = { ...preview, request, account: accountId };
      return preview;
    },
    async applySteamShortcut(request, ticket, stopped, confirmWrite) {
      if (!review || request !== review.request || ticket !== review.ticket || !stopped || !confirmWrite)
        throw new Error('Review the shortcut again.');
      const items = saved.get(review.account) ?? new Map<string, string>();
      saved.set(review.account, items);
      if (changeFile) {
        changeFile = false;
        review = undefined;
        items.set('other-game', 'Coastline');
        throw new Error('The installation or Steam shortcuts changed. Review the shortcut again.');
      }
      items.set(review.instanceId, review.title);
      review = undefined;
    },
    async discardSteamShortcut(request, ticket) {
      if (review && request === review.request && (!ticket || review.ticket === ticket)) review = undefined;
    },
  };
}
