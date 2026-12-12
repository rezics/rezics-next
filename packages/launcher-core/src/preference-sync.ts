import {
  createKernelClient,
  isLauncherPreferences,
  LauncherPreferenceError,
  readLauncherPreferences,
  writeLauncherPreferences,
  type LauncherPreferences,
} from '@rezics/client';
import { revisionOf } from './extensions/registry.ts';

type PreferencePorts = {
  readLocal(): Promise<unknown>;
  applyLocal(patch: LauncherPreferences, expected: LauncherPreferences): Promise<unknown>;
  readCredential(): Promise<string | undefined>;
  fetch?: typeof fetch;
};

export async function syncPreferences(endpoint: string, request: Record<string, unknown>, ports: PreferencePorts) {
  const url = new URL(endpoint);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !['/', '/v1', '/v1/'].includes(url.pathname) ||
    (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:'))
  )
    throw new Error('Choose a trusted REZICS API origin.');
  const { action, accountId, revision, key } = request;
  if (
    typeof accountId !== 'string' ||
    typeof action !== 'string' ||
    !['preview', 'push', 'clear', 'pull-overlay', 'pull-favorites'].includes(action)
  ) {
    throw new Error('Choose an account and a sync action.');
  }
  const credential = await ports.readCredential();
  if (!credential || !/^[A-Za-z0-9._~+/\-]+=*$/u.test(credential))
    throw new Error('Supply a REZICS credential on standard input.');
  const client = createKernelClient(url.origin, {
    headers: { authorization: 'Bearer ' + credential },
    ...(ports.fetch && { fetch: ports.fetch }),
  });
  const local = await ports.readLocal();
  if (!isLauncherPreferences(local) || !local.overlay || !local.favoriteExtensions) {
    throw new Error('This profile could not supply its portable preferences.');
  }
  const remote = await readLauncherPreferences(client, accountId);
  const current = revisionOf(url.origin, accountId, local, remote);
  if (action === 'preview')
    return {
      accountId,
      local,
      cloud: remote.launcher,
      version: remote.version,
      writable: remote.writable,
      revision: current,
    };
  if (revision !== current) throw new Error('Local or REZICS preferences changed. Preview sync again.');
  if (action === 'push' || action === 'clear') {
    if (!remote.writable) throw new Error('This account cannot update its preferences.');
    if (typeof key !== 'string') throw new Error('Supply a unique command UUID for this cloud change.');
    try {
      return await writeLauncherPreferences(client, accountId, {
        expectedVersion: remote.version,
        launcher: action === 'push' ? local : null,
        key,
      });
    } catch (error) {
      if (error instanceof LauncherPreferenceError && error.status === 409)
        throw new Error('REZICS preferences changed. Preview sync again.');
      throw error;
    }
  }
  if (action === 'pull-overlay' && remote.launcher.overlay) {
    return ports.applyLocal({ overlay: remote.launcher.overlay }, { overlay: local.overlay });
  }
  if (action === 'pull-favorites' && remote.launcher.favoriteExtensions) {
    return ports.applyLocal(
      { favoriteExtensions: remote.launcher.favoriteExtensions },
      { favoriteExtensions: local.favoriteExtensions },
    );
  }
  throw new Error('There is no saved value for this preference.');
}
