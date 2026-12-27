import { browserSync, readBrowserAccount } from './browser';
import type { Client } from '@rezics/vault';
import { text } from './messages';

export type Viewer = { account: string; csrf: string };

export const vaultWebsite = 'https://vault.rezics.com';
export async function connectBrowser(viewer: Viewer, code: string, bundled: boolean) {
  const response = await fetch((bundled ? vaultWebsite : '') + '/auth/vault', {
    credentials: 'include',
    method: 'POST',
    headers: { accept: 'application/json' },
    body: new URLSearchParams({ csrf_token: viewer.csrf, code, account: viewer.account }),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 400 || response.status === 403) throw Error(text.sessionChanged);
  if (response.status === 202) {
    const url = trustedUrl((await response.json()).confirmation);
    if (new URL(url).pathname !== '/vault-pair') throw Error(text.connectFailed);
    return url;
  }
  if (!response.ok || (await response.json()).approved !== true) throw Error(text.connectFailed);
}

export function trustedUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw Error(text.invalidUrl);
  }
  const development = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !development) || url.username || url.password) throw Error(text.invalidUrl);
  return url.href;
}

export async function fetchViewer(bundled: boolean, signal = AbortSignal.timeout(15000)) {
  const endpoint = (bundled ? vaultWebsite : '') + '/auth/session';
  const account = bundled ? await readBrowserAccount(signal) : undefined;
  if (bundled && !account) throw Error(text.sessionChanged);
  const response = await fetch(endpoint, {
    ...(account && { method: 'POST', body: new URLSearchParams({ account }) }),
    credentials: 'include',
    cache: 'no-store',
    ...(bundled && { headers: { accept: 'text/html' } }),
    redirect: bundled ? 'follow' : 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(bundled ? 15000 : 6500)]),
  });
  if (!response.ok || (bundled && response.url !== endpoint)) throw Error(text.sessionChanged);
  const info = (await response.json()) as Viewer;
  if (!info.account || !info.csrf) throw Error(text.sessionChanged);
  if (bundled && (account !== info.account || (await readBrowserAccount(signal)) !== info.account))
    throw Error(text.sessionChanged);
  return info;
}

// This entry point is exposed to the bundled picker only after an OS check.
// Approve exactly the challenge from the selected installation, never a code
// sent by a site. Account reviews requiring interaction stay in the manager.
export async function unlockProvider(client: Client, active: () => boolean) {
  const state = client.snapshot();
  if (!active() || !state.locked || !state.managed || state.deviceLock || state.delegation)
    throw Error(text.sessionChanged);
  const viewer = await fetchViewer(true);
  const requireActive = () => {
    const now = client.snapshot();
    if (!active() || state.profileId !== now.profileId || state.device !== now.device || !now.locked || now.deviceLock)
      throw Error(text.sessionChanged);
  };
  requireActive();
  try {
    const challenge = await client.startLogin(browserSync, undefined, undefined, {
      current: readBrowserAccount,
      subject: viewer.account,
    });
    requireActive();
    if (challenge.url !== vaultWebsite + '/auth/vault' || !/^[A-F0-9]{12}$/i.test(challenge.code))
      throw Error(text.invalidUrl);
    const next = await connectBrowser(viewer, challenge.code, true);
    requireActive();
    if (next || (await client.finishLogin()) !== 'connected')
      throw Error('Finish verifying your account in Vault, then try again.');
    if (!active() || client.snapshot().pairedAccount !== viewer.account) {
      await client.lock('page');
      throw Error(text.sessionChanged);
    }
  } catch (error) {
    client.cancelLogin();
    throw error;
  }
}
