import { m } from '../../paraglide/messages.js';
import { createContext, useContext, useLayoutEffect, type Dispatch, type SetStateAction } from 'react';

// A selected read unmounts the controls. Each owner independently protects its local work.
export const MemberRefreshBlocks = createContext<Dispatch<SetStateAction<number>> | null>(null);

export function useMemberRefreshBlock(active: boolean) {
  const setBlocks = useContext(MemberRefreshBlocks);
  useLayoutEffect(() => {
    if (!active || !setBlocks) return;
    setBlocks((count) => count + 1);
    return () => setBlocks((count) => count - 1);
  }, [active, setBlocks]);
}

/** Narrow bridge for the existing Realm ban Panel; it carries one current selected identity only. */
export type SelectedRealmMember = Readonly<{
  realmId: string;
  realmLabel: string;
  accountId: string;
  accountKind?: 'actor' | 'organization';
  reference: string;
  label: string;
  membershipInterval: string | null;
  authority: string;
  advice: { ban: 'available' | 'unavailable' | 'unknown'; unban: 'available' | 'unavailable' | 'unknown' };
  current: () => boolean;
  subscribe: (listener: () => void) => () => void;
}>;

export const SelectedRealmMemberContext = createContext<SelectedRealmMember | null>(null);

export function memberDepartureMessages() {
  return { title: m.access_leave_title(), unsaved: m.access_leave_unsaved(), pending: m.access_leave_pending() };
}
