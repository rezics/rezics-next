import { isDeepStrictEqual } from 'node:util';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { admitFilter, FilterError, parseFilter, walkFilter, type FilterDocument } from '@rezics/filter';
import { verifiedBaseReleaseBody } from '../semantic/definition-release-read.ts';
import { readCompleteBookWindow } from '../search/service-scope.ts';
import { evaluateZoneCatalogue } from '../search/zone-catalogue-membership.ts';
import { gameScopeKind, gameScopeKinds, openGameScope } from './game-scope.ts';
import type { ZoneReplayPosition } from './union.ts';
import {
  bookListScopeFilter,
  compareZoneKeys,
  type createZoneMembership,
  type ZoneCandidate,
  type ZoneMembership,
  type ZoneSourceDependencies,
  type ZoneStream,
  type ZoneVerdict,
  zoneCursorFailure,
  zoneDigest,
  zoneUnavailable,
} from './membership.ts';

type Base = Pick<Parameters<typeof createZoneMembership>[1], 'actor' | 'at' | 'deadline' | 'sources' | 'work'>;

function match(
  dependencies: ZoneSourceDependencies,
  input: Base,
  filter: FilterDocument,
  ids: readonly string[],
  selection?: FilterDocument,
) {
  const { actor, at, deadline, work, sources } = input;
  return work.run((allowance) =>
    evaluateZoneCatalogue(dependencies, {
      actor,
      at,
      deadline,
      releaseDigest: sources.releaseDigest,
      filter,
      ...(selection ? { selection } : {}),
      ids,
      allowance,
    }),
  );
}

/** An exact destination has no ordering or population to prepare. Resolve the entire OR once
 * under the saved release, independently of the viewer-visible Subject fetched by the caller. */
export function cataloguePoint(
  dependencies: ZoneSourceDependencies,
  input: Base,
): Pick<ZoneMembership, 'basis' | 'contains'> | undefined {
  const { sources } = input;
  if (sources.mounts.length || !sources.scopes.length || sources.scopes.length > 16) return;
  const scopes = sources.scopes.filter((saved) => !gameScopeKind(saved)).map((saved) => ({ saved }));
  if (scopes.length && !dependencies.search) return;
  const kinds = gameScopeKinds(sources.scopes);
  let binding: Awaited<ReturnType<typeof openGameScope>> | undefined;
  const filter: FilterDocument | null = scopes.length > 1 ? { or: scopes } : (scopes[0] ?? null);
  return {
    basis: zoneDigest({ sources, filter, kinds }),
    async contains(id): Promise<ZoneVerdict> {
      if (kinds.length) {
        const closing = binding !== undefined;
        binding ??= await openGameScope(dependencies, input);
        const admitted = (await binding.matches([id], kinds, closing)).has(id);
        if (admitted) return { value: true };
      }
      if (!filter) return { value: false };
      const result = await match(dependencies, input, filter, [id]);
      if (result.values.length !== 1) return zoneUnavailable();
      return { value: result.values[0]! };
    },
  };
}

// These locators live for this request only. A retained page still needs the same
// published set or range, the predicate proof and fresh authority on final use.
function windowMembership(
  input: Base,
  basis: string,
  order: 'name' | 'id',
  rows: ZoneCandidate[],
  exhausted = true,
): ZoneMembership {
  const admitted = new Set(rows.map(({ id }) => id));
  const member = async (id: string): Promise<ZoneVerdict> =>
    admitted.has(id) ? { value: true, source: 0 } : { value: false };
  const stream: ZoneStream = {
    basis: { release: input.sources.releaseDigest, basis },
    member,
    async prefix(after, quota) {
      const remaining = after ? rows.filter(({ key }) => compareZoneKeys(order, key, after) > 0) : rows;
      const page = remaining.slice(0, quota);
      return {
        rows: page,
        covered: page.at(-1)?.key ?? after,
        exhausted: exhausted && page.length === remaining.length,
      };
    },
  };
  return { streams: [stream], basis, order, prefixAvailable: () => true, contains: member };
}

/** The indexed Book type is an upper bound, never a Zone membership proof. Use a direct
 * plan only when Search has exhausted that type in native name order. The structural
 * classification read applies the original saved union and the selected conditions to
 * this same population. A partial ordered list must never become the source of its menu. */
export async function prepareCompleteBookWindow(
  dependencies: ZoneSourceDependencies,
  input: Base & {
    key: string;
    pageSize: number;
    selectionCount: number;
    source: FilterDocument;
    selected: FilterDocument;
  },
) {
  const { work, sources, key, pageSize, actor, at, deadline } = input;
  const { search, access, routeKey } = dependencies;
  if (!search || sources.mounts.length || !sources.scopes.length || sources.scopes.length > 16) return;
  // Catalogue points can prove type and exact classifications only. Let the ordered
  // Scope reader handle ranges and direct literary forms across the entire source.
  for (const clause of walkFilter(input.selected))
    if ('statement' in clause && (!('in' in clause.statement) || !clause.statement.concept)) return;
  // Game works and releases are disjoint from an explicit Book population.
  const ordinary = sources.scopes.filter((saved) => !gameScopeKind(saved));
  const source = bookListScopeFilter(ordinary, input.source);
  const selected = bookListScopeFilter(ordinary, input.selected);
  if (!source || !selected || pageSize < 1 || pageSize > 99) return;
  const window = await work.run((allowance) =>
    readCompleteBookWindow(
      search,
      { actor, nativeT: at, deadline, access, routeKey },
      sources.releaseDigest,
      pageSize,
      allowance,
    ),
  );
  if (!('rows' in window)) return;
  work.orderedCost(1);
  const ids = window.rows.map(({ id }) => id);
  if (new Set(ids).size !== ids.length) return zoneUnavailable();
  // Each selected value adds at most two term identities and one scheme lookup
  // plus one association per work. Larger cohorts belong to the streaming path.
  if (ids.length + 2 * input.selectionCount > 32 || (ids.length + 1) * input.selectionCount > 32) return;
  const candidates: ZoneCandidate[] = window.rows.map(({ id, key }) => ({ id, key, source: 0 }));
  for (const [index, row] of candidates.entries()) {
    if (row.key.at(-1) !== row.id || (index && compareZoneKeys('name', candidates[index - 1]!.key, row.key) >= 0))
      return zoneUnavailable();
  }

  const same = isDeepStrictEqual(source, selected);
  async function observe() {
    // The catalogue menu owns the structural read. Resolve both predicates
    // in one snapshot and charge their shared native observations once.
    work.select('book-classification', 'id', 16);
    try {
      if (!ids.length) return { included: [], visible: [] };
      const { values: included, selected: visible } = await match(
        dependencies,
        input,
        source!,
        ids,
        same ? undefined : selected!,
      );
      if (
        included.length !== ids.length ||
        visible.length !== ids.length ||
        included.includes('not_proven') ||
        visible.includes('not_proven') ||
        visible.some((value, index) => value === true && included[index] !== true)
      )
        return zoneUnavailable();
      return { included, visible };
    } finally {
      work.select(key, 'name', pageSize);
    }
  }
  const current = await observe();
  const listRows = candidates.filter((_, index) => current.visible[index] === true);
  const menuRows = candidates.flatMap<ZoneCandidate>(({ id }, index) =>
    current.included[index] === true ? [{ id, key: [id], source: 0 }] : [],
  );
  // This is the entire proven source, before the selected tags. Only ID traversal
  // uses this order. The list always uses the native names and ties, unchanged.
  menuRows.sort((a, b) => compareZoneKeys('id', a.key, b.key));
  const basis = { sources, window: window.basis };
  return {
    key,
    list: windowMembership(
      input,
      zoneDigest({ ...basis, selected, order: 'name', keys: listRows.map(({ id }) => id) }),
      'name',
      listRows,
    ),
    menu: windowMembership(
      input,
      zoneDigest({ ...basis, source, order: 'id', keys: menuRows.map(({ id }) => id) }),
      'id',
      menuRows,
    ),
    async confirm(replayRows?: readonly { id: string }[]) {
      const final = await observe();
      if (!isDeepStrictEqual(current, final)) {
        // The in-memory stream cannot observe a withdrawal during hydration.
        // Only a definite loss in the retained list invalidates that replay.
        if (
          replayRows?.some(({ id }) => {
            const index = ids.indexOf(id);
            return current.visible[index] === true && final.visible[index] === false;
          })
        )
          return zoneCursorFailure('stale');
        return zoneUnavailable();
      }
      await work.run(async (allowance) => ({ work: await window.confirm(allowance) }));
      // The selected, authorized set covers the complete canonical population, including later pages.
      return listRows.length;
    },
  };
}

/** A fixed Edition type intersected with the saved union is exactly that type
 * when one admitted disjunct proves every Edition. Saved names are not evidence.
 * The actual active digest and head must still agree on both native rank reads. */
export function coversEditionList(sources: Base['sources'], filter: FilterDocument): boolean {
  if (
    sources.mounts.length ||
    !sources.scopes.length ||
    sources.scopes.length > 16 ||
    !isDeepStrictEqual(filter, { type: { in: ['bf:Instance'] } })
  )
    return false;
  const { releaseDigest } = sources;
  const release =
    verifiedBaseReleaseBody(releaseDigest) ?? (releaseDigest === bundledDigest ? bundledRelease : undefined);
  if (!release) return false;
  const scopes = sources.scopes.filter((saved) => !gameScopeKind(saved)).map((saved) => ({ saved }));
  if (!scopes.length) return false;
  try {
    const union = admitFilter(parseFilter(scopes.length === 1 ? scopes[0]! : { or: scopes }), release);
    return ('or' in union ? union.or : [union]).some((term) => isDeepStrictEqual(term, filter));
  } catch (error) {
    if (error instanceof FilterError) return false;
    throw error;
  }
}

/** A NAME range plus one undisclosed successor. The page's summary observation
 * must authorize and revalidate every original, including the positive lookahead. */
export async function prepareCompleteEditionWindow(
  dependencies: ZoneSourceDependencies,
  input: Base & { pageSize: number; filter: FilterDocument; after: ZoneReplayPosition['editionAfter'] },
) {
  const { search, access, routeKey } = dependencies;
  const { sources, work, actor, at, deadline, pageSize, filter } = input;
  if (!search || !coversEditionList(sources, filter)) return;
  const window = await work.run((allowance) =>
    readCompleteBookWindow(
      search,
      { actor, nativeT: at, deadline, access, routeKey },
      sources.releaseDigest,
      pageSize,
      allowance,
      'bf:Instance',
      input.after,
    ),
  );
  if (!('rows' in window)) return;
  work.orderedCost(1);
  const ids = window.rows.map(({ id }) => id);
  const exhausted = window.lookahead === undefined;
  const witnesses = window.lookahead ? [...ids, window.lookahead] : ids;
  if (ids.length > pageSize || (!exhausted && ids.length !== pageSize) || new Set(witnesses).size !== witnesses.length)
    return zoneUnavailable();
  const rows = window.rows.map(({ id, key }) => ({ id, key, source: 0 }));
  return {
    list: windowMembership(input, zoneDigest({ sources, filter, publication: window.basis }), 'name', rows, exhausted),
    ids,
    witnesses,
    exhausted,
    count: !input.after && exhausted ? ids.length : undefined,
    last: window.rows.at(-1)?.key,
    async confirm() {
      await work.run(async (allowance) => ({ work: await window.confirm(allowance) }));
    },
  };
}
