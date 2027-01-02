import {
  homeRealmAddress,
  type HomeRealm,
  type HomeRealmReader,
  type HomeRealmRequest,
  type HomeRealmResult,
} from '../pages/realm-lookup';

/** Accept a changed address or Realm head as a different selection observation. */
export function homeRealmGeneration(realm: HomeRealm): string {
  return JSON.stringify([realm.realmId, realm.headRevisionId, realm.address]);
}

type Snapshot = {
  status: HomeRealmResult['status'] | 'idle' | 'loading';
  selected?: HomeRealm | undefined;
  candidate?: HomeRealm | undefined;
  available: boolean;
  changed: boolean;
};
/** One reviewed result and one selection. All lookup/point work belongs to a cancellable local generation. */
export function createHomeRealmSelection(
  read: HomeRealmReader,
  onSelection: (realm: HomeRealm | undefined, available: boolean) => void,
) {
  let snapshot: Snapshot = { status: 'idle', available: true, changed: false };
  let generation = 0;
  let pending: AbortController | undefined;
  let attempted: HomeRealmRequest | undefined;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  const retire = () => {
    generation++;
    pending?.abort();
    pending = undefined;
  };
  const load = async (input: HomeRealmRequest) => {
    retire();
    attempted = input;
    const current = generation;
    const controller = new AbortController();
    pending = controller;
    const refreshing = input.realmId !== undefined && snapshot.selected?.realmId === input.realmId;
    snapshot = { ...snapshot, candidate: undefined, status: 'loading', ...(refreshing ? { available: false } : {}) };
    if (refreshing) onSelection(snapshot.selected, false);
    emit();
    let result: HomeRealmResult;
    try {
      result = await read(input, controller.signal);
    } catch {
      result = { status: 'unavailable' };
    }
    if (generation !== current) return;
    pending = undefined;
    const observedSelected =
      snapshot.selected &&
      (result.status === 'ready'
        ? result.realm.realmId === snapshot.selected.realmId
        : result.realmId === snapshot.selected.realmId);
    if (refreshing || observedSelected) {
      if (result.status === 'ready') {
        const changed = homeRealmGeneration(snapshot.selected!) !== homeRealmGeneration(result.realm);
        snapshot = { status: 'ready', selected: result.realm, available: true, changed };
      } else snapshot = { ...snapshot, status: result.status, available: false };
      onSelection(snapshot.selected, snapshot.available);
    } else
      snapshot = {
        ...snapshot,
        status: result.status,
        candidate: result.status === 'ready' ? result.realm : undefined,
      };
    emit();
  };
  return {
    snapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async restore(realmId?: string): Promise<HomeRealmResult | undefined> {
      retire();
      attempted = realmId ? { realmId } : undefined;
      if (!realmId) {
        snapshot = { status: 'idle', available: true, changed: false };
        emit();
        return;
      }
      const current = generation;
      const controller = new AbortController();
      pending = controller;
      snapshot = { status: 'loading', available: false, changed: false };
      emit();
      let result: HomeRealmResult;
      try {
        result = await read({ realmId }, controller.signal);
      } catch {
        result = { status: 'unavailable', realmId };
      }
      if (generation !== current || controller.signal.aborted) return;
      if (result.status === 'ready' && result.realm.realmId !== realmId) result = { status: 'unavailable', realmId };
      pending = undefined;
      snapshot =
        result.status === 'ready'
          ? { status: 'ready', selected: result.realm, available: true, changed: false }
          : { status: result.status, available: false, changed: false };
      emit();
      return result;
    },
    retire: () => {
      retire();
      snapshot = {
        ...snapshot,
        candidate: undefined,
        status: snapshot.selected && !snapshot.available ? 'unavailable' : 'idle',
      };
      emit();
    },
    editAddress: () => {
      if (!attempted?.address && snapshot.status !== 'invalid') return;
      retire();
      attempted = snapshot.selected ? { realmId: snapshot.selected.realmId } : undefined;
      snapshot = {
        ...snapshot,
        candidate: undefined,
        status: snapshot.selected && !snapshot.available ? 'unavailable' : 'idle',
      };
      emit();
    },
    lookup: (value: string, origin: string) => {
      let address: string;
      try {
        address = homeRealmAddress(value, origin);
      } catch {
        retire();
        attempted = undefined;
        snapshot = { ...snapshot, candidate: undefined, status: 'invalid' };
        emit();
        return;
      }
      return load({ address });
    },
    select: () => {
      if (!snapshot.candidate || snapshot.status !== 'ready') return;
      retire();
      snapshot = { status: 'ready', selected: snapshot.candidate, available: true, changed: false };
      onSelection(snapshot.selected, true);
      emit();
    },
    refresh: () => (snapshot.selected ? load({ realmId: snapshot.selected.realmId }) : undefined),
    retry: () => (attempted ? load(attempted) : undefined),
    clear: () => {
      retire();
      attempted = undefined;
      snapshot = { status: 'idle', available: true, changed: false };
      onSelection(undefined, true);
      emit();
    },
  };
}
