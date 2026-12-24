import { useState } from 'react';

// A receipt proves placement, but cannot establish a new total. Keep only affected
// destinations on this received page, even if the reader chooses another next.
export function useConfirmedPlacements(rows: readonly { id: string }[], addedId: string | null) {
  const [seen, setSeen] = useState({ rows, addedId, ids: new Set<string>() });
  if (seen.rows !== rows || seen.addedId !== addedId) {
    const ids = new Set(seen.rows === rows ? seen.ids : []);
    if (addedId && addedId !== seen.addedId && rows.some((row) => row.id === addedId)) ids.add(addedId);
    setSeen({ rows, addedId, ids });
    return ids;
  }
  return seen.ids;
}
