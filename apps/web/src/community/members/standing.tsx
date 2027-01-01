import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useEffect, useLayoutEffect, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { MemberSelectionAddress } from './source';
import type { RealmMembersVisit } from './visit';

export type SetUncertain = (address: MemberSelectionAddress | null) => void;

export function useUncertainMembership(address: MemberSelectionAddress | null, setUncertain: SetUncertain) {
  useLayoutEffect(() => {
    if (!address) return;
    setUncertain(address);
    return () => setUncertain(null);
  }, [address, setUncertain]);
}

export function MemberStanding({ accountId, read }: { accountId: string; read: RealmMembersVisit['readMembership'] }) {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof read>>>();
  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    void nextVisibleRead(signal)
      .then(() => read(accountId, signal))
      .then((value) => {
        if (!signal.aborted) setStatus(value);
      })
      .catch(() => {
        if (!signal.aborted) setStatus('unavailable');
      });
    return () => request.abort();
  }, [accountId, read]);
  return (
    <div role="status" className="text-sm leading-5">
      <p>{m.my_realms_standing_label()}</p>
      <p className="font-medium">
        {status === 'current'
          ? m.realm_members_current()
          : status === 'none'
            ? m.realm_members_nonmember()
            : status === 'pending'
              ? m.realm_members_pending()
              : status === 'unavailable'
                ? m.realm_membership_unavailable()
                : m.realm_members_loading()}
      </p>
    </div>
  );
}
