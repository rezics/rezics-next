import { useState, type ReactNode } from 'react';
import { SavedPagesContext } from '../../favorites/save-dialog';

/** One visit owns all placements, including previews whose slugs have no native resource ID. */
export function StorySavedResources({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const [saved, setSaved] = useState(() => new Map<string, 'private' | 'public'>());
  if (!signedIn) return children;
  return (
    <SavedPagesContext.Provider
      value={{
        destinations: [
          { id: 'weekend', visibility: 'private', title: 'Weekend reading' },
          { id: 'reference', visibility: 'public', title: 'For reference' },
        ],
        add: () => {},
        saved,
        change: (key, audience) =>
          setSaved((previous) => {
            const next = new Map(previous);
            if (audience) next.set(key, audience);
            else next.delete(key);
            return next;
          }),
      }}
    >
      {children}
    </SavedPagesContext.Provider>
  );
}
