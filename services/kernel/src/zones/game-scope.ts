import { isDeepStrictEqual } from 'node:util';
import {
  admitFilter,
  FilterError,
  gameGenreFilter,
  parseFilter,
  readGameGenreFilter,
  type FilterDocument,
  type FilterRelease,
  type GameGenreFilter,
} from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { readGameGenreMembership, readGameGenreMembershipCost, readVisualNovelGenre } from '../search/game-genre.ts';
import { readRelease, verifiedBaseReleaseBody } from '../semantic/definition-release-read.ts';
import type { ZoneSourceDependencies, ZoneSources, ZoneWork } from './membership.ts';

export const gameScopeKind = (saved: string) => readGameGenreFilter({ saved });
export const gameScopeBatch = 8;
export const gameScopeType = (kind: GameGenreFilter) => (kind === 'all' ? 'schema:VideoGame' : 'wd:Q20631656');

/** A saved name is a locator. Only an exact, admitted template in the pinned release supplies its meaning. */
export function admitsGameScopes(release: FilterRelease, scopes: readonly string[], filter?: FilterDocument) {
  const admitted = (kind: GameGenreFilter | undefined) =>
    !kind || isDeepStrictEqual(release.filters?.['visual-novel/' + kind]?.filter, gameGenreFilter(kind));
  return scopes.every((saved) => admitted(gameScopeKind(saved))) && admitted(filter && readGameGenreFilter(filter));
}

/** Preserve the release year restriction when intersecting a list with the Zone source.
 * A full release source subsumes the before-2000 source in the outer union only. */
export function gameScopeKinds(scopes: readonly string[], selected?: GameGenreFilter): GameGenreFilter[] {
  const kinds = new Set<GameGenreFilter>();
  for (const saved of scopes) {
    const kind = gameScopeKind(saved);
    if (!kind || (selected && (kind === 'all') !== (selected === 'all'))) continue;
    kinds.add(selected === 'before-2000' ? selected : kind);
  }
  if (kinds.has('releases')) kinds.delete('before-2000');
  return [...kinds];
}

export function gameListType(filter: FilterDocument) {
  const kind = readGameGenreFilter(filter);
  if (kind) return gameScopeType(kind);
  if (!('type' in filter) || filter.type.in.length !== 1) return;
  const type = filter.type.in[0];
  if (type === 'schema:VideoGame' || type === 'wd:Q20631656' || type === 'schema:SoftwareApplication') return type;
}

/** Delegate only an exact intersection. An ordinary type source covers that type's narrower
 * lists. An all-genre Zone can narrow a plain list, including an older release year cut. */
export function coveredGameList(
  sources: ZoneSources,
  input: FilterDocument,
  release: FilterRelease,
): FilterDocument | undefined {
  if (sources.mounts.length || !sources.scopes.length || sources.scopes.length > 16) return;
  const filter = parseFilter(input);
  const type = gameListType(filter);
  if (!type || !admitsGameScopes(release, sources.scopes, filter)) return;
  const ordinary = sources.scopes.filter((saved) => !gameScopeKind(saved));
  try {
    const admitted = ordinary.map((saved) => admitFilter({ saved }, release));
    if (admitted.some((term) => 'type' in term && term.type.in.includes(type))) return filter;
  } catch (error) {
    if (error instanceof FilterError) return;
    throw error;
  }
  const selected = readGameGenreFilter(filter);
  const kinds = gameScopeKinds(sources.scopes, selected).filter((kind) => gameScopeType(kind) === type);
  if (selected && kinds.includes(selected)) return filter;
  if (!ordinary.length && kinds.length === 1) return { saved: 'visual-novel/' + kinds[0] };
}

function unavailable(): never {
  throw new ProblemError('semantic_not_ready', { headers: { 'retry-after': '1' } });
}

/** Resolve the reviewed member in the current public selection. Keep only its identity
 * between batches and repeat both the native proof and the binding at disclosure. */
export async function openGameScope(
  deps: ZoneSourceDependencies,
  input: { actor: Actor; deadline: number; sources: ZoneSources; work: ZoneWork; filter?: FilterDocument },
) {
  const { actor, deadline, sources, work, filter } = input;
  const cold = !verifiedBaseReleaseBody(sources.releaseDigest);
  const release = await work.structural(() =>
    work.bounded(
      {
        statements: 1,
        nativePoints: 1,
        nativeRows: 1,
        bytes: cold ? 1049600 : 1024,
      },
      () => readRelease(deps.pool, sources.releaseDigest, { composed: false }),
      (body) => ({ bytes: 1024 + (cold ? Buffer.byteLength(JSON.stringify(body)) : 0) }),
    ),
  );
  if (!release || !admitsGameScopes(release, sources.scopes, filter)) return unavailable();
  const binding = () =>
    work.structural(() =>
      work.bounded(
        {
          statements: 128,
          nativePoints: 128,
          nativeRows: 1024,
          identityMetadataRows: 64,
          witnessKeys: 16,
          bytes: 65536,
        },
        () => readVisualNovelGenre(deps, deadline),
      ),
    );
  const genreId = await binding();
  return {
    genreId,
    async matches(ids: readonly string[], kinds: readonly GameGenreFilter[], closing: boolean) {
      if (ids.length > 100) return unavailable();
      const selected = new Set<string>();
      const probes = kinds.includes('all') && kinds.includes('releases') ? (['all+releases'] as const) : kinds;
      if (genreId)
        await work.structural(async () => {
          // A single snapshot resolves both works and their releases in the ordinary Zone union.
          // Reserve a bounded fan-out before every call and settle its actual native witnesses.
          for (const kind of probes)
            for (let offset = 0; offset < ids.length; offset += gameScopeBatch) {
              const batch = ids.slice(offset, offset + gameScopeBatch);
              const { matches: values } = await work.bounded(
                { ...readGameGenreMembershipCost(kind, batch.length), candidateKeys: batch.length },
                () => readGameGenreMembership(deps, { actor, deadline, genreId, ids: batch, kind }),
                ({ usage }) => {
                  // Dispatched row bounds cannot be refunded through the Collection work host.
                  const { nativeRows: _rows, ...actual } = usage;
                  return actual;
                },
              );
              if (values.length !== batch.length) return unavailable();
              for (const [index, id] of batch.entries()) if (values[index]) selected.add(id);
            }
        });
      if (closing && (await binding()) !== genreId) return unavailable();
      return selected;
    },
  };
}
