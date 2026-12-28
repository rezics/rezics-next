import { useEffect, useState } from 'react';

/** Enable a manual action after the native delay, without fetching or polling. */
export function useRetryWait(retryAt?: number, readClock: () => number = Date.now): boolean {
  // Server rendering and the first hydration render must agree even if the delay expires in transit.
  // Keep a supplied deadline waiting until the mounted effect samples the current clock.
  const [now, setNow] = useState<number>();
  useEffect(() => {
    if (retryAt === undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const current = readClock();
      setNow(current);
      if (retryAt > current) timer = setTimeout(update, Math.min(retryAt - current, 2_147_483_647));
    };
    update();
    return () => clearTimeout(timer);
  }, [retryAt, readClock]);
  return retryAt !== undefined && (now === undefined || retryAt > now);
}
