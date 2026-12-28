import { useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { readResourceAccess, findAccessIdentity, saveResourceAccess, transferResourceOwner } from './actions';
import { ResourceAccessPage, type StaffGrantOptions } from './page';
import type { AccessIO } from './data';
import type { AccessState } from './model';
import { accessRecoveryVisits } from './visits';
import { readCollectionChoice } from '../../library/collections/collection-choice';
import { getLocale } from '../../paraglide/runtime.js';
import { postCommandSessionSource } from '../../threads/post-command-lifetime';

export function SessionAccessPage({
  resourceId,
  loaded,
  from,
  staff,
}: {
  resourceId: string;
  loaded?: { revision: number; initial: AccessState };
  from?: string | undefined;
  staff?: StaffGrantOptions;
}) {
  const client = useQueryClient();
  const source = postCommandSessionSource(client);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const initial: AccessState = loaded?.revision === revision ? loaded.initial : { status: 'loading' };
  const visits = accessRecoveryVisits(client);
  const binding = JSON.stringify([resourceId, revision]);
  const io = useMemo<AccessIO>(() => {
    const session = source.read();
    const headers = { 'X-CSRF-Token': session?.csrfToken ?? '' };
    const current = () => source.snapshot() === revision && source.read()?.state === 'signed-in';
    const admit = (result: AccessState): AccessState =>
      current() && (result.status !== 'ready' || result.page.authority.accountId === session?.subject)
        ? result
        : { status: 'denied' };
    return {
      isCurrent: current,
      collection: async (viewer, id, signal) => {
        if (!current() || viewer !== session?.subject || id !== resourceId) return null;
        return readCollectionChoice({ data: { viewer, id, locale: getLocale() }, signal });
      },
      read: async (cursor, signal): Promise<AccessState> => {
        if (!current()) return { status: 'denied' };
        const result = await readResourceAccess({
          data: { resourceId, ...(cursor ? { cursor } : {}) },
          ...(signal ? { signal } : {}),
        });
        return admit(result);
      },
      transfer: async (data, signal) => {
        if (!current()) return { status: 'denied', current: { status: 'denied' } };
        const result = await transferResourceOwner({ data, headers, ...(signal ? { signal } : {}) });
        return { ...result, current: admit(result.current) };
      },
      save: (data, signal) =>
        current()
          ? saveResourceAccess({ data, headers, ...(signal ? { signal } : {}) })
          : Promise.resolve({ status: 'denied' }),
      lookup: (handle, signal) => {
        if (!current()) throw new Error('Resource access caller retired');
        return findAccessIdentity({ data: { resourceId, handle }, ...(signal ? { signal } : {}) });
      },
    };
  }, [resourceId, revision, source]);
  const recovery = useMemo(() => visits.resume(binding, initial, io), [visits, binding, io, loaded]);
  useLayoutEffect(() => () => visits.release(binding, recovery), [visits, binding, recovery]);
  useLayoutEffect(() => {
    if (loaded?.revision !== revision || recovery.snapshot().pending) void recovery.reload();
  }, [loaded, revision, recovery]);
  return <ResourceAccessPage key={binding} initial={initial} io={io} recovery={recovery} from={from} staff={staff} />;
}
