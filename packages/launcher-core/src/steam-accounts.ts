import { lstat, opendir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { boundaryFor, readLibraryFile } from './library-import-scan.ts';
import { parseSteamPersona } from './library-import-steam.ts';

const accountNumber = /^[1-9]\d{0,9}$/u;
const chooseFolder = 'Choose Steam’s userdata folder or one account’s userdata/<number>/config folder.';

export async function steamDirectory(path: string, root: string) {
  if (
    typeof path !== 'string' ||
    basename(path).toLowerCase() !== 'config' ||
    !accountNumber.test(basename(dirname(path))) ||
    basename(dirname(dirname(path))).toLowerCase() !== 'userdata'
  )
    throw new Error(chooseFolder);
  const boundary = await boundaryFor(path, root).catch(() => {
    throw new Error('Select an existing local Steam account folder without links, outside Launcher storage.');
  });
  const { dev, ino } = await lstat(boundary.root, { bigint: true });
  return { directory: boundary.root, identity: `${dev}:${ino}`, boundary };
}

export async function listSteamAccounts(folder: string, root: string) {
  const accounts: { id: string; configDirectory: string; name?: string }[] = [];
  let remaining = 16 * 1024 * 1024;
  async function add(path: string) {
    const { directory, boundary } = await steamDirectory(path, root);
    const account = { id: basename(dirname(directory)), configDirectory: directory };
    // Only the local display name is optional. Never guess from a friend's name or login credentials.
    let name: string | undefined;
    try {
      const bytes = await readLibraryFile(boundary, join(directory, 'localconfig.vdf'), 4 * 1024 * 1024, (size) => {
        if (size > remaining) return false;
        remaining -= size;
        return true;
      });
      name = parseSteamPersona(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      // The numeric folder still identifies this account if the optional label is unavailable.
    }
    accounts.push(
      name && name.length <= 120 && !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(name)
        ? { ...account, name }
        : account,
    );
  }
  if (basename(folder).toLowerCase() === 'config') {
    await add(folder);
  } else {
    const path = basename(folder).toLowerCase() === 'userdata' ? folder : join(folder, 'userdata');
    const boundary = await boundaryFor(path, root).catch(() => {
      throw new Error(chooseFolder);
    });
    let count = 0;
    for await (const entry of await opendir(boundary.root)) {
      if (++count > 256 || accounts.length >= 64)
        throw new Error('Too many folders. Choose one Steam account’s config folder.');
      if (entry.isDirectory() && accountNumber.test(entry.name)) {
        // One missing or linked config must not hide the other accounts.
        await add(join(boundary.root, entry.name, 'config')).catch(() => {});
      }
    }
  }
  return accounts.sort((a, b) => Number(a.id) - Number(b.id));
}
