import { useSyncExternalStore } from 'react';
import { browserSessionOwner } from '../reader/lifetime/index';
import { atlasSession } from './session-snapshot';

const mounted = () => true;
const hydrating = () => false;
export function useAtlasSession() {
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const active = useSyncExternalStore(browserSessionOwner.subscribe, mounted, hydrating);
  const { reader, identity, csrf, ready } = atlasSession(owner, active);
  return { reader, identity, writable: !!reader && !!csrf, ready };
}
