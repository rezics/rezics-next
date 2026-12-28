import { createContext, useCallback, useContext, useEffectEvent, useLayoutEffect, useMemo, useState } from 'react';
import { AccountSync, useSyncEnabled, type SyncAdapter } from '../../account-sync';
import { getLocale } from '../../paraglide/runtime.js';
import { readingSyncCopy } from './reading-sync-copy';

export const StudySyncText = createContext<typeof readingSyncCopy.en | undefined>(undefined);
export const useStudyText = () => useContext(StudySyncText);

export function useSyncText(owner: string | null, area: SyncAdapter['area']) {
  return useSyncEnabled(owner, area) ? readingSyncCopy[getLocale()] : undefined;
}

/** Inbound writes already rotated the local versions. Never swap an editor's baseline under its draft. */
export function useReadingSync(
  owner: string | null,
  adapterFor: (owner: string) => SyncAdapter,
  defer: boolean,
  refresh: () => void,
) {
  const adapter = useMemo(() => (owner ? adapterFor(owner) : null), [owner, adapterFor]);
  const [changed, setChanged] = useState(false);
  const applied = useCallback(() => setChanged(true), []);
  const update = useEffectEvent(refresh);
  useLayoutEffect(() => {
    if (!changed || defer) return;
    setChanged(false);
    update();
  }, [changed, defer]);
  if (!adapter) return null;
  const copy = readingSyncCopy[getLocale()];
  const explain = adapter.area === 'study' ? copy.study : adapter.area === 'passage-notes' ? copy.note : copy.pair;
  return <AccountSync key={adapter.area + adapter.owner} adapter={adapter} explain={explain} onApplied={applied} />;
}
