import type { Instance } from '@rezics/launcher-contract';
import type { SourceResults } from '../../../shared/library-cloud';
import { matchesInstallation, type InstallationFilter } from '../../installation-filter';
import { gameTerms } from '../model/library-model';

export type GameMatch = SourceResults['entries'][number] & {
  occurrences: number;
  copies: Instance[];
};

const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase();

/** The online page determines order. An installation can only appear under its linked Subject. */
export function matchGames(
  entries: SourceResults['entries'],
  instances: readonly Instance[],
  filter: InstallationFilter,
  query: string,
) {
  if (!entries.length) return [];
  const subjects = new Map<string, GameMatch>();
  for (const { subjectId, title, ...choice } of entries) {
    const id = subjectId.toLowerCase();
    const existing = subjects.get(id);
    if (existing) {
      existing.occurrences++;
      existing.title ??= title;
    } else subjects.set(id, { subjectId: id, title, ...choice, occurrences: 1, copies: [] });
  }

  const needle = normalize(query);
  const included = new Set(
    [...subjects.values()]
      .filter((row) => !needle || normalize(row.title ?? '').includes(needle) || row.subjectId.includes(needle))
      .map((row) => row.subjectId),
  );
  for (const game of instances) {
    const linked = game.subjectId && subjects.get(game.subjectId.toLowerCase());
    if (!linked || (filter !== 'all' && !matchesInstallation(game, filter))) continue;
    if (included.has(linked.subjectId) || gameTerms(game).includes(needle)) linked.copies.push(game);
  }
  return [...subjects.values()].filter(
    (row) => row.copies.length > 0 || (filter === 'all' && included.has(row.subjectId)),
  );
}
