import { createContext, useContext, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { CheckIcon, PlusIcon } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import type { ShelfSearch } from '../shelf/shelf-params';
import { gameRelease } from '../playlog';
import { progressAddressId } from '../activity/progress/progress-address';
import type { PersonalLibraryEntry } from '../shelf/entries-read';
import { recordEdition } from '../shelf/received-entry-reading/edition';

export type PickedRelease = {
  search: ShelfSearch;
  id: string;
  title: string;
  description: string | undefined;
  state: string;
  incarnation: string;
  revision: number;
};

type Selection = {
  search: ShelfSearch;
  picks: PickedRelease[];
  toggle: (item: PickedRelease) => void;
  clear: () => void;
};
export const GameSelection = createContext<Selection | null>(null);

// Keep only display clues from the two selections, never Entry command keys or session data.
export function useGameSelection(search: ShelfSearch, scope: number, entries: number, sessions: number) {
  const active = search.type === gameRelease;
  const key = active ? JSON.stringify([scope, entries, sessions]) : '';
  const [selection, set] = useState<{ key: string; picks: PickedRelease[] }>({ key, picks: [] });
  if (selection.key !== key) set({ key, picks: [] });
  if (!active || selection.key !== key) return null;
  return {
    search,
    picks: selection.picks,
    toggle(item: PickedRelease) {
      set((current) => {
        if (current.key !== key) return current;
        const rest = current.picks.filter((pick) => pick.id !== item.id);
        if (rest.length !== current.picks.length) return { key, picks: rest };
        return rest.length < 2 ? { key, picks: [...rest, item] } : current;
      });
    },
    clear: () => set({ key, picks: [] }),
  };
}

export function PickGame({
  entry,
  locale,
  name,
  current,
}: {
  entry: PersonalLibraryEntry;
  locale: string;
  name: string;
  current: () => boolean;
}) {
  const selection = useContext(GameSelection);
  const edition = recordEdition(entry, locale);
  const incarnation = entry.incarnationId;
  if (!selection || !edition || !incarnation || !progressAddressId.test(edition.id)) return null;
  const selected = selection.picks.some((pick) => pick.id === edition.id);
  const full = !selected && selection.picks.length === 2;
  return (
    <Button
      type="button"
      size="sm"
      variant={selected ? 'secondary' : 'ghost'}
      className="ui-control-sm relative z-20 max-w-full whitespace-normal"
      aria-label={m.library_backlog_pick() + ' · ' + name}
      aria-pressed={selected}
      disabled={full}
      onClick={(event) => {
        event.stopPropagation();
        if (!current()) return;
        selection.toggle({
          search: selection.search,
          id: edition.id,
          title: edition.title,
          description: edition.description?.value,
          state: entry.stateLabel ?? m.library_other(),
          revision: entry.revision,
          incarnation,
        });
      }}
    >
      {selected ? <CheckIcon aria-hidden /> : <PlusIcon aria-hidden />}
      {m.library_backlog_pick()}
    </Button>
  );
}
