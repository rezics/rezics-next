import { useState, type ReactNode } from 'react';
import { SavedPagesContext } from '../../favorites/menu';

/** One visit owns all placements, including previews whose slugs have no native resource ID. */
export function StorySavedResources({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const [saved, setSaved] = useState(() => new Set<string>());
  if (!signedIn) return children;
  return (
    <SavedPagesContext.Provider
      value={{
        destinations: [
          { id: 'weekend', title: 'Weekend reading' },
          { id: 'reference', title: 'For reference' },
        ],
        has: (key) => saved.has(key),
        toggle: (key) =>
          setSaved((previous) => {
            const next = new Set(previous);
            if (!next.delete(key)) next.add(key);
            return next;
          }),
      }}
    >
      {children}
    </SavedPagesContext.Provider>
  );
}
