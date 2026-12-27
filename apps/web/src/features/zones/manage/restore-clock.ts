import { useEffect, useState } from 'react';

/** Revisit the first remaining deadline in the displayed owner window, even beyond the timer limit. */
export function useRestoreClock(zones: readonly { restoreUntil: string | null }[]) {
  const [now, setNow] = useState(Date.now);
  const deadlines = zones.map(({ restoreUntil }) => (restoreUntil ? Date.parse(restoreUntil) : NaN));
  const next = Math.min(...deadlines.filter((deadline) => deadline > now));
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(next - Date.now() + 1, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [next, now]);
  return now;
}
