import { useState } from 'react';

/** Opt a bounded set of local tabs into Base UI keepMounted only after their first visit. */
export function useVisitedTabs<T extends string>(active: T) {
  const [visited, setVisited] = useState<readonly T[]>([active]);
  if (!visited.includes(active)) setVisited([...visited, active]);
  return visited;
}
