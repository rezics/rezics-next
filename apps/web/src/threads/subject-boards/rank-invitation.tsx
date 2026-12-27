import type { SubjectBoard } from '@rezics/document';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { QueryClientContext } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { browserObservation } from '../../session';
import { postTransfer } from '../post-transfer';

export const rankTransfer = postTransfer<SubjectBoard>();
export const RankInvitation = createContext<{ board?: SubjectBoard | undefined; dismiss: () => void } | null>(null);

/** The generic hash alone can only open the board picker. No local file or saved board is read on arrival. */
export function NewPostRank({ placeId, children }: { placeId: string; children: ReactNode }) {
  const client = useContext(QueryClientContext);
  const hash = useLocation({ select: (location) => location.hash });
  const [invite, set] = useState(() => {
    if (!client || placeId !== PAGE_GLOBAL_CONTEXT || hash !== 'rank' || typeof window === 'undefined') return null;
    return { board: rankTransfer.get(client)?.value };
  });
  useLayoutEffect(() => {
    if (!client) return;
    // Only an incoming private board has an existing reader to retire. Subscribing for an empty
    // picker would treat the first session observation after sign-in as an account change.
    const release = invite?.board ? browserObservation(client).subscribeRetirement(() => set(null)) : undefined;
    rankTransfer.get(client)?.retire();
    return release;
  }, [client, invite]);
  return (
    <RankInvitation.Provider value={invite ? { ...invite, dismiss: () => set(null) } : null}>
      {children}
    </RankInvitation.Provider>
  );
}
