import { transferPage, vaultTabTitles } from '@rezics/browser-contract/workspace';

// Only the browser's built-in client owns the account route. The standalone
// extension keeps its own server selection and device identity.
export const browserClient = import.meta.env.MODE === 'extension' && import.meta.env.VITE_REZICS_BROWSER === 'true';
export const hostedSync =
  typeof document === 'undefined'
    ? undefined
    : document.querySelector<HTMLMetaElement>('meta[name=vault-sync]')?.content;

export async function readHostedAccount(signal?: AbortSignal): Promise<string | null> {
  const timeout = AbortSignal.timeout(6500);
  const response = await fetch('/auth/session', {
    cache: 'no-store',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if ([400, 401, 403].includes(response.status)) return null;
  if (!response.ok) throw Error('Could not check REZICS Account.');
  const { account } = await response.json();
  if (typeof account !== 'string' || !account) throw Error('Invalid account response.');
  return account;
}

export const browserSync = 'https://vault-api.rezics.com';
export const syncEntry = browserClient && location.hash === '#sync';

export const accountIssuer = 'https://auth.rezics.com';

export async function browserVerifier() {
  if (!browserClient) return;
  const proxy = chrome.webAuthenticationProxy as typeof chrome.webAuthenticationProxy & {
    verifyDevice?: () => Promise<boolean>;
  };
  if (!proxy?.verifyDevice) return;
  const { os } = await chrome.runtime.getPlatformInfo();
  if (os === 'mac' || os === 'win') return () => proxy.verifyDevice!();
}

// The issuer retains the account cookie. No account session is copied to the
// workspace or used as a substitute for a device grant.
export async function readBrowserAccount(signal?: AbortSignal): Promise<string | null> {
  if (!browserClient) throw Error('Browser account unavailable.');
  const response = await fetch(accountIssuer + '/session', {
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw Error('Could not check REZICS Account.');
  const { account_id: account } = await response.json();
  if (typeof account !== 'string' || !account || account.length > 256) throw Error('Invalid account response.');
  return account;
}

// Titles are visible in tab lists and history, even while the vault is locked.
const destinations = new Map([
  ['#sync', 'Sync'],
  [new URL(transferPage('save')).hash, 'Save workspace'],
  [new URL(transferPage('update')).hash, 'Update workspace'],
  [new URL(transferPage('import')).hash, 'Import workspace'],
  [new URL(transferPage('follow')).hash, 'Follow workspace'],
]);

export function updateVaultTitle() {
  const name = destinations.get(location.hash);
  document.title =
    location.hash === '#authenticator'
      ? vaultTabTitles.authenticator
      : name
        ? name + ' · REZICS Vault'
        : vaultTabTitles.passwords;
}
