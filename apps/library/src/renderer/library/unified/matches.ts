import type { Instance } from '@rezics/launcher-contract';
import type { SourceResults } from '../../../shared/library-cloud';
import { matchesInstallation, type InstallationFilter } from '../../installation-filter';
import { gameTerms } from '../model/library-model';

export type GameMatch = SourceResults['entries'][number] & {
  position: number;
  repeated: boolean;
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
  const needle = normalize(query);
  const copies = new Map<string, Instance[]>();
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { subjectId } of entries) {
    const id = subjectId.toLowerCase();
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  for (const game of instances) {
    const id = game.subjectId?.toLowerCase();
    if (!id || !seen.has(id) || (filter !== 'all' && !matchesInstallation(game, filter))) continue;
    const list = copies.get(id);
    if (list) list.push(game);
    else copies.set(id, [game]);
  }
  return entries.flatMap(({ subjectId, title, ...choice }, index): GameMatch[] => {
    const id = subjectId.toLowerCase();
    const included = !needle || normalize(title ?? '').includes(needle) || id.includes(needle);
    const linked = copies.get(id) ?? [];
    const matches = included ? linked : linked.filter((game) => gameTerms(game).includes(needle));
    if (!matches.length && (filter !== 'all' || !included)) return [];
    return [{ subjectId: id, title, ...choice, position: index + 1, repeated: repeated.has(id), copies: matches }];
  });
}
