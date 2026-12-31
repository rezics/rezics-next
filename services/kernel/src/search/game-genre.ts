import { gameGenreFilter, type FilterDocument, type FilterRelease, type GameGenreFilter } from '@rezics/filter';
import { isDeepStrictEqual } from 'node:util';
import { ProblemError } from '../http/problem-error.ts';
import type { Pool } from 'pg';
import type { Access, Actor } from '../request/access.ts';
import {
  gameGenreMembershipBounds,
  readCurrentGameGenreMembership,
  type GameGenreMembershipKind,
  type GameGenreWork,
} from '../semantic/game-genre-membership.ts';
import { readGameGenres } from '../semantic/game-genres.ts';
import type { WorkDimensions } from './scope-execution.ts';
import type { PublicSearchReadContext, SearchPrincipal } from './service-contract.ts';

type Dependencies = { pool: Pool; access: Access; routeKey: Uint8Array };

export async function readVisualNovelGenre(deps: Dependencies, deadline: number) {
  const { items } = await readGameGenres(deps, deadline);
  return items.find(({ member }) => member === 'visual-novel')?.id;
}

/** An indexed candidate restriction only. Release links target Games, never the genre itself. */
export function resolvedGameGenreFilter(kind: GameGenreFilter, genreId: string): FilterDocument {
  const template = gameGenreFilter(kind);
  if (!('and' in template)) throw new TypeError('Invalid Game genre template');
  const [type, , date] = template.and;
  if (!type) throw new TypeError('Missing Game genre subject type');
  if (kind === 'all') return { and: [type, { statement: { property: 'schema:genre', in: [genreId] } }] };
  return date ? { and: [type, date] } : type;
}

/** One snapshot for Zone point reads or an entire Search candidate page. The caller
 * observes the reviewed concept before and after its complete read. */
export async function readGameGenreMembership(
  deps: Dependencies,
  input: { actor: Actor; deadline: number; genreId: string; ids: readonly string[]; kind: GameGenreMembershipKind },
) {
  const { matches, work } = await readCurrentGameGenreMembership(deps, input);
  return { matches, usage: dimensions(work) };
}

/** Charge even a rejected witness, including the sentinel. Access, identity and
 * provenance points share the caller's allowance across opening and closing reads. */
export function readGameGenreMembershipCost(kind: GameGenreMembershipKind, count: number): Partial<WorkDimensions> {
  return count ? dimensions(gameGenreMembershipBounds(kind, count)) : {};
}

function dimensions({ identities, witnesses, seeks, emptySeeks, bytes }: GameGenreWork): Partial<WorkDimensions> {
  if (!identities) return {};
  return {
    // A routed identity covers one header, active owner, terminal mapping and
    // the viewer and public decisions. Each witness covers selection and fence lookups.
    nativePoints: 16 + 8 * identities + 4 * witnesses + seeks,
    nativeRows: 64 + 16 * identities + 8 * witnesses + seeks,
    identityMetadataRows: 8 * identities,
    emptySeeks,
    witnessKeys: witnesses,
    statements: 48 + 16 * identities + 4 * witnesses,
    bytes: 16384 + 4096 * identities + bytes,
  };
}

/** A selector is tied to its released definition, reviewed public identity and actual
 * caller. Only the concrete candidate restriction is handed to the ordinary planner. */
export async function prepareGameGenreSearch(
  pool: Pool,
  principal: SearchPrincipal,
  release: FilterRelease | null | undefined,
  reader: PublicSearchReadContext | undefined,
  kind: GameGenreFilter,
  deadline: number,
) {
  const scope = reader?.scope;
  if (!release || !scope?.actor) throw new ProblemError('semantic_not_ready', { headers: { 'retry-after': '1' } });
  const actor = scope.actor;
  if (principal !== (actor.kind === 'anonymous' ? 'anonymous' : `account:${actor.accountId}`))
    throw new ProblemError('forbidden');
  const authored = release.filters?.['visual-novel/' + kind]?.filter;
  if (reader?.savedCollection || !isDeepStrictEqual(authored, gameGenreFilter(kind)))
    throw new ProblemError('unsupported_query', { errors: [{ pointer: '/filter', code: 'unsupported' }] });
  const deps = { pool, access: scope.access, routeKey: scope.routeKey };
  const id = await readVisualNovelGenre(deps, deadline);
  const confirm = async () => {
    if ((await readVisualNovelGenre(deps, deadline)) !== id) throw new ProblemError('search_restart_required');
  };
  const filter = id ? resolvedGameGenreFilter(kind, id) : undefined;
  return {
    id,
    filter,
    candidateType: filter && 'and' in filter ? filter.and[0] : filter,
    confirm,
    async membership(ids: readonly string[]) {
      if (!id) throw new ProblemError('search_restart_required');
      const read = () => readGameGenreMembership(deps, { actor, deadline, genreId: id, ids, kind });
      const { matches } = await read();
      return {
        matches,
        async confirm() {
          if (!isDeepStrictEqual(matches, (await read()).matches)) throw new ProblemError('search_restart_required');
          await confirm();
        },
      };
    },
  };
}
