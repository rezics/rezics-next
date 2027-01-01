import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useState } from 'react';

export const preparationDelays = [1_500, 3_000, 6_000] as const;

/** One bound across the mounted address, including consecutive preparation responses. */
export function usePreparationRead(preparing: boolean, busy: boolean, check: () => void) {
  const [attempt, setAttempt] = useState(0);
  const delay = preparationDelays[attempt] ?? null;
  useVisibleRead(attempt, preparing && !busy ? delay : null, () => {
    setAttempt((n) => n + 1);
    check();
  });
  return preparing && (busy || delay !== null);
}
