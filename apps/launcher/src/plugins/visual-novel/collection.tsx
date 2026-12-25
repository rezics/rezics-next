import {
  installSourceLabel,
  visualNovelJournalLabels,
  visualNovelJournalStatuses,
  type VisualNovelJournalStatus,
} from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { Button } from '@rezics/ui/shadcn/button';
import { BookOpen } from 'lucide-react';
import type { CollectionSummaryProps } from '../builtin-plugins';

const activityDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function VisualNovelCollection({ games, library, open, openPanel }: CollectionSummaryProps) {
  const { journals, lastPlayed } = library.index;
  if (!journals) return null;
  const counts = new Map<VisualNovelJournalStatus, number>();
  for (const game of games) {
    const row = journals.get(game.id);
    const state = row?.status ?? 'plan';
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }
  const recent =
    library.pending || library.error || library.summaries.pending
      ? []
      : library.visible
          .flatMap((game) => {
            const journal = journals.get(game.id);
            if (journal?.status !== 'reading') return [];
            const played = new Date(lastPlayed[game.id] ?? 0).getTime() || 0;
            const updated = Date.parse(journal.updatedAt);
            return [{ game, journal, at: Math.max(played, updated), played: played >= updated }];
          })
          .sort((a, b) => b.at - a.at)
          .slice(0, 2);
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
      {!!recent.length && (
        <ul className="grid w-full min-w-0 gap-2 lg:grid-cols-2" aria-label="Recent reading">
          {recent.map(({ game, journal, at, played }) => {
            const duplicate = library.index.duplicateNames.has(game.name);
            const source =
              game.installSource && game.installSource.platform !== 'unknown' && installSourceLabel(game.installSource);
            const label = game.name + (duplicate ? ' · ' + [source, game.id].filter(Boolean).join(' · ') : '');
            return (
              <li key={game.id} className="grid min-w-0 content-start gap-1 rounded-lg bg-muted/45 p-3">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <strong className="text-sm wrap-anywhere">
                    <bdi>{game.name}</bdi>
                  </strong>
                  {source && <bdi className="text-sm text-muted-foreground wrap-anywhere">{source}</bdi>}
                </div>
                {duplicate && <small className="installation-id">{game.id}</small>}
                <MetaLine
                  className="text-xs text-muted-foreground"
                  items={[
                    journal.totalRoutes > 0 && journal.completedRoutes + '/' + journal.totalRoutes + ' routes',
                    (played ? 'Last played ' : 'Journal updated ') + activityDate.format(at),
                  ]}
                />
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <Button size="sm" variant="outline" aria-label={'Continue ' + label} onClick={() => open(game)}>
                    <BookOpen aria-hidden="true" /> Continue
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={'Journal for ' + label}
                    onClick={() => openPanel(game, 'journal', 'vn-journal-heading')}
                  >
                    Journal
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={'Saves for ' + label}
                    onClick={() => openPanel(game, 'saves', 'saves-heading')}
                  >
                    Saves
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
