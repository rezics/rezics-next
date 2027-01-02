import { useState } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { membershipDelays } from './membership-progress';

/** The accepted address or receipt keeps one finite budget across readback states. */
export function usePublicationChecks(receipt: object | undefined, enabled: boolean, read: () => void) {
  const [turn, setTurn] = useState<{ receipt: object; count: number }>();
  const count = turn && turn.receipt === receipt ? turn.count : 0;
  const delay = receipt && enabled ? (membershipDelays[count + 1] ?? null) : null;
  useVisibleRead(receipt, delay, () => {
    if (!receipt) return;
    setTurn({ receipt, count: count + 1 });
    read();
  });
  return delay !== null;
}
