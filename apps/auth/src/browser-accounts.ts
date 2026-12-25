import { validConnectProfile, type ConnectProfile } from '@rezics/auth-contract';
import { readJsonBounded } from './private-auth-json';
import { privateAuthRead } from './private-auth-read';

type SavedAccount = { id: string; account_id: string; email: string | null; profile?: ConnectProfile };
type BrowserAccounts = {
  current: string | null;
  account: string | null;
  profile?: ConnectProfile;
  others: SavedAccount[];
};
export type AccountAction = 'add' | 'select' | 'forget';

function accounts(body: object, signal: AbortSignal) {
  return fetch('/signin/accounts', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
}

export function savedAccounts(account: string | null, caller: AbortSignal) {
  return privateAuthRead(async (signal) => {
    const response = await accounts({ action: 'list' }, signal);
    if (response.status !== 200) return null;
    // Original 16 KiB plus up to five escaped 1024-unit names and their handles.
    const result = (await readJsonBounded(response, 48 * 1024, signal)) as BrowserAccounts;
    if (
      result?.account !== account ||
      (account ? typeof result.current !== 'string' || !result.current : result.current !== null) ||
      !Array.isArray(result.others) ||
      result.others.length > 4 ||
      result.others.some(
        (row) =>
          typeof row?.id !== 'string' ||
          typeof row.account_id !== 'string' ||
          (row.email !== null && typeof row.email !== 'string'),
      )
    )
      return null;
    if (!account || !validConnectProfile(result.profile)) delete result.profile;
    for (const row of result.others) if (!validConnectProfile(row.profile)) delete row.profile;
    return result;
  }, caller).catch(() => null);
}

export async function changeAccount(action: AccountAction, current: string | null, target?: string) {
  const response = await accounts({ action, current, target }, AbortSignal.timeout(8000)).catch(() => null);
  return response?.status === 200;
}
