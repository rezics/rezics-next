// Only the browser's built-in client owns the account route. The standalone
// extension keeps its own server selection and device identity.
export const browserClient = import.meta.env.MODE === 'extension' && import.meta.env.VITE_REZICS_BROWSER === 'true';
export const browserSync = 'https://vault-api.rezics.com';
export const accountEntry = browserClient && location.hash === '#account';

export const accountIssuer = 'https://auth.rezics.com';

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
