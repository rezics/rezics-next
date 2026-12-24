import {
  visualNovelJournalLabels,
  visualNovelJournalStatuses,
  type Instance,
  type VisualNovelJournalStatus,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { BookOpen } from 'lucide-react';
import type { LibraryState } from '../../renderer/library-state';

export function VisualNovelCollection({
  games,
  library,
  open,
}: {
  games: Instance[];
  library: LibraryState;
  open: (game: Instance) => void;
}) {
  const { journals, lastPlayed } = library.index;
  if (!journals) return null;
  const counts = new Map<VisualNovelJournalStatus, number>();
  let recent: Instance | undefined;
  let touched = -1;
  for (const game of games) {
    const row = journals.get(game.id);
    const state = row?.status ?? 'plan';
    counts.set(state, (counts.get(state) ?? 0) + 1);
    if (row?.status === 'reading') {
      const time = Math.max(Date.parse(row.updatedAt), lastPlayed[game.id] ?? 0);
      if (time > touched) {
        recent = game;
        touched = time;
      }
    }
  }
  const next = recent;
  const selected = library.filter.reading;
  return (
    <div className="reading-summary" role="group" aria-label="Reading progress">
      {visualNovelJournalStatuses.map((state) => {
        const on = selected?.includes(state) ?? false;
        const count = counts.get(state) ?? 0;
        return (
          <Button
            size="sm"
            variant="ghost"
            key={state}
            aria-pressed={on}
            disabled={!count && !on}
            onClick={() => {
              const reading = on ? selected?.filter((item) => item !== state) : [...(selected ?? []), state];
              library.change({ ...library.filter, reading: reading?.length ? reading : undefined });
            }}
          >
            {visualNovelJournalLabels[state]} <span>{count}</span>
          </Button>
        );
      })}
      {next && (
        <Button
          size="sm"
          className="h-auto"
          data-continue
          variant="outline"
          title={next.name}
          onClick={() => open(next)}
        >
          <BookOpen aria-hidden="true" /> Continue{' '}
          <span className="max-w-40 whitespace-normal wrap-anywhere">
            {next.name}
            {library.index.duplicateNames.has(next.name) && <small className="installation-id">{next.id}</small>}
          </span>
        </Button>
      )}
    </div>
  );
}
