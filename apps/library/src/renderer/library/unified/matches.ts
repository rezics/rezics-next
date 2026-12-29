import type { Instance } from '@rezics/launcher-contract';
import type { SourceResults } from '../../../shared/library-cloud';
import { matchesInstallation, type InstallationFilter } from '../../installation-filter';
import { gameTerms } from '../model/library-model';

export type ShelfGame = {
  subjectId: string;
  title: string | null;
  occurrences: number;
  copies: Instance[];
};

const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase();

/** The online page determines order. A local copy can appear under exactly one Subject or on its own. */
export function matchGames(
  entries: SourceResults['entries'],
  instances: readonly Instance[],
  filter: InstallationFilter,
  query: string,
) {
  const subjects = new Map<string, ShelfGame>();
  for (const { subjectId, title } of entries) {
    const id = subjectId.toLowerCase();
    const existing = subjects.get(id);
    if (existing) {
      existing.occurrences++;
      existing.title ??= title;
    } else subjects.set(id, { subjectId: id, title, occurrences: 1, copies: [] });
  }

  const needle = normalize(query);
  const included = new Set(
    [...subjects.values()]
      .filter((row) => !needle || normalize(row.title ?? '').includes(needle) || row.subjectId.includes(needle))
      .map((row) => row.subjectId),
  );
  const local: Instance[] = [];
  for (const game of instances) {
    if (filter !== 'all' && !matchesInstallation(game, filter)) continue;
    const id = game.subjectId?.toLowerCase();
    const linked = id && subjects.get(id);
    if (linked) {
      if (included.has(linked.subjectId) || gameTerms(game).includes(needle)) linked.copies.push(game);
    } else if (!needle || id?.includes(needle) || gameTerms(game).includes(needle)) local.push(game);
  }
  const online = [...subjects.values()].filter(
    (row) => row.copies.length > 0 || (filter === 'all' && included.has(row.subjectId)),
  );
  return { online, local };
}
