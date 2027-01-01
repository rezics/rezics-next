import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useCallback, useState } from 'react';

type Retry = { delay: number; run(): void };

/** A pending Collection may keep its page ticket. A stale ticket can only restart at page one. */
export function useSourceRetry(busy: boolean) {
  const [retry, setRetry] = useState<Retry>();
  const clear = useCallback(() => setRetry(undefined), []);
  useVisibleRead(retry, !busy && retry ? retry.delay : null, () => {
    clear();
    retry?.run();
  });
  function schedule(
    status: string | undefined,
    next: string | undefined,
    attempt: number,
    resume: (next: string | undefined, attempt: number) => void,
  ) {
    if (status === 'preparing' && attempt < 3) {
      setRetry({ delay: 1000 * 2 ** attempt, run: () => resume(next, attempt + 1) });
    } else if (status === 'stale' && next) {
      setRetry({ delay: 0, run: () => resume(undefined, 0) });
    } else return false;
    return true;
  }
  return { waiting: !!retry, schedule, clear };
}
