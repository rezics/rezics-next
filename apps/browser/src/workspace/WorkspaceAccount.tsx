import { AccountButton, useCompanion, type Companion } from '@rezics/account-sync/companion';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { describeRecord, readAccount, validRecord, type AccountLibrary } from './account-library';

type Shelf = {
  account?: Companion;
  personal?: AccountLibrary;
  active?: AccountLibrary;
  key: string;
  choose: (personal: boolean) => void;
};

const ShelfContext = createContext<Shelf>({ key: 'local', choose: () => {} });
export const useShelf = () => useContext(ShelfContext);

export function AccountEntry({ compact = false }: { compact?: boolean }) {
  const { account } = useShelf();
  return account && <AccountButton account={account} compact={compact} />;
}

const settings = {
  area: 'workspace-library',
  origin: 'https://rezics.com',
  valid: validRecord,
  describe: describeRecord,
} as const;

function Connected({ children }: { children: ReactNode }) {
  const account = useCompanion(settings);
  const owner = account.ready ? account.owner : null;
  const [choice, pick] = useState<{ owner: string; personal: boolean }>();
  const records = useMemo(() => (owner ? readAccount(account.items) : undefined), [owner, account.items]);
  const personal = owner && records ? { owner, account, ...records } : undefined;
  const target = new URLSearchParams(location.search).get('library');
  const accountDefault = target === 'account' || (target !== 'workspace' && account.enabled);
  const active = (choice && choice.owner === owner ? choice.personal : accountDefault) ? personal : undefined;
  // Local reviews also belong to the reader who opened them. Invalidate them on relink.
  const key = (owner ?? 'guest') + (active ? '-account' : '-workspace');
  function choose(personal: boolean) {
    if (owner) pick({ owner, personal });
  }
  return <ShelfContext.Provider value={{ account, personal, active, key, choose }}>{children}</ShelfContext.Provider>;
}

export function WorkspaceAccount({ children }: { children: ReactNode }) {
  if (globalThis.chrome?.extension?.inIncognitoContext) return children;
  return <Connected>{children}</Connected>;
}
