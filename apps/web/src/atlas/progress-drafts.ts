import type { ExplorationRun } from '@rezics/document/atlas';
import { useLayoutEffect, useState } from 'react';
import { emptyRun, runKey } from './progress-model';
import type { ProgressSession } from './progress-session';

export type NoteDraft = { before: string; value: string };
export type NoteEdit = {
  draft: NoteDraft | null;
  full: boolean;
  change: (next: NoteDraft | null) => void;
};

const limit = 8;
type Pending = { run: string; place: string; draft: NoteDraft };

// The mounted reader owns the visit, including the exact revision and viewer. A saved
// objective can have several entrances. Only the originating marker may resume an edit.
export function useMapDrafts(session: ProgressSession | null, run: ExplorationRun | null) {
  const store = session?.store;
  const [owner, setOwner] = useState(store);
  const [pending, setPending] = useState<Pending[]>([]);
  if (store !== owner) {
    setOwner(store);
    setPending([]);
  }
  useLayoutEffect(
    () => store?.onDiscardNotes((id) => setPending((items) => (id ? items.filter((item) => item.run !== id) : []))),
    [store],
  );
  // A named trip can disappear during sync or a change in another tab.
  // The default trip exists even when its last check has been removed.
  const runs = session?.book.local.runs;
  const scope = run?.atlasId;
  useLayoutEffect(() => {
    if (!runs || !scope) return;
    const available = new Set(runs.map(runKey));
    available.add(runKey(emptyRun(scope)));
    setPending((items) => {
      const kept = items.filter((item) => available.has(item.run));
      return kept.length === items.length ? items : kept;
    });
  }, [runs, scope]);
  const id = run && runKey(run);
  const current = pending.filter((item) => item.run === id);
  function find(place: string) {
    return current.find((item) => item.place === place);
  }
  function edit(place: string): NoteEdit {
    const item = find(place);
    return {
      draft: item?.draft ?? null,
      full: !item && pending.length >= limit,
      change(draft) {
        if (!id) return;
        setPending((items) => {
          const rest = items.filter((row) => row.run !== id || row.place !== place);
          if (!draft) return rest;
          return rest.length < limit ? [...rest, { run: id, place, draft }] : items;
        });
      },
    };
  }
  return { edit, has: (place: string) => !!find(place) };
}
