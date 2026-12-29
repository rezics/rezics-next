import { ASSET_LIST_BUCKET_LIMIT, assetResults, type AssetList, type AssetSelection } from '@rezics/composition';
import { readAssetEvidence, type openAssetProjection } from '../search/asset-list-evidence.ts';
import { createZoneMembership, zoneCursorFailure, zoneUnavailable, type ZoneSourceDependencies } from './membership.ts';
import { advanceZoneUnion, initialUnionPosition, revalidateZoneUnion, type ZoneReplayPosition } from './union.ts';
import type { ZonePagePosition } from './page-work.ts';

type Input = Pick<Parameters<typeof createZoneMembership>[1], 'actor' | 'at' | 'deadline' | 'sources' | 'work'> & {
  roots: ZoneReplayPosition;
  position: ZonePagePosition;
  list: AssetList;
  selection?: AssetSelection | undefined;
  languages?: readonly string[] | undefined;
  replay: boolean;
  fresh: boolean;
  opening: Awaited<ReturnType<typeof openAssetProjection>>;
};
const frontier = 'asset-versions';
const witnesses = 'asset-witnesses';
const issued = 'asset-issued';
const size = 12;

/** Resolve version membership once for the whole ordered window. Retain only exact locators
 * for matching versions when a long family needs another turn. A replay reopens those keys.
 */
export async function prepareAssetDiscovery(deps: ZoneSourceDependencies, input: Input) {
  const { actor, at, deadline, sources, work, roots, selection, replay, languages } = input;
  const ids = roots.rows.map(({ id }) => id);
  const { reads } = input.position;
  if (ids.length > size || new Set(ids).size !== ids.length) return zoneUnavailable();
  work.select(frontier, 'id', size);
  const membership = ids.length
    ? await createZoneMembership(deps, {
        actor,
        at,
        deadline,
        sources,
        work,
        filter: {
          and: [
            { type: { in: ['rezics:AssetVersion'] } },
            { statement: { property: 'rezics:versionOfAsset', in: ids } },
          ],
        },
        pageSize: size,
      })
    : undefined;
  const basis = membership?.basis ?? 'empty';
  if (membership) {
    for (const { basis: source } of membership.streams)
      if (!source || typeof source !== 'object' || !('release' in source) || source.release !== sources.releaseDigest)
        return zoneUnavailable();
  }
  const previous = reads[frontier];
  let window = initialUnionPosition(basis);
  if (replay) {
    const saved = reads[issued];
    if (!saved || saved.basis !== basis) return zoneCursorFailure('stale');
    window = saved;
  } else if (membership) {
    if (previous && previous.basis !== basis) return zoneCursorFailure('stale');
    const step = await advanceZoneUnion(
      membership,
      previous ?? window,
      size,
      () => work.allowance().remaining.candidateKeys,
    );
    reads[frontier] = window = step.position;
    if (!step.complete) {
      if (!step.advanced) return zoneUnavailable();
      return { status: 202 as const };
    }
  } else window.exhausted = true;

  const kept = replay ? undefined : reads[witnesses];
  if (kept && (kept.basis !== basis || kept.rows.length > size)) return zoneCursorFailure('stale');
  const locators = [...(kept?.rows ?? []), ...window.rows];
  const versionIds = locators.map(({ id }) => id);
  if (locators.length > size * 2 || new Set(versionIds).size !== locators.length) return zoneUnavailable();
  const current = {
    ...initialUnionPosition(basis),
    rows: locators,
    exhausted: window.exhausted,
    ...(window.pending ? { pending: window.pending } : {}),
  };
  const confirmVersions = async () => {
    work.select(frontier, 'id', size);
    if (membership && !(await revalidateZoneUnion(membership, current))) {
      if (current.rows.length !== versionIds.length) return zoneCursorFailure('stale');
      if (replay || !current.pending) return zoneUnavailable();
      // An exact source can need more work at final use. Resume the native seek before disclosing any row.
      window.pending = current.pending;
      reads[frontier] = window;
      if (kept) reads[witnesses] = kept;
      return false;
    }
    delete window.pending;
    return true;
  };
  if ((replay || kept || previous) && !(await confirmVersions())) return { status: 202 as const };
  const proof = await readAssetEvidence(
    { ...deps, actor, deadline, languages, releaseDigest: sources.releaseDigest },
    ids,
    versionIds,
    input.opening,
  );
  const complete = input.fresh && !sources.mounts.length && roots.exhausted && window.exhausted;
  const { matches, facets, eligible } = assetResults(
    input.list.props.discovery,
    proof.evidence,
    selection,
    languages?.[0] ?? 'en',
    complete,
    ASSET_LIST_BUCKET_LIMIT,
  );

  if (!replay) {
    // A nonmatching version never settles a negative. Continue through the unexamined suffix
    // whenever a version criterion could admit another root.
    const requiresVersion =
      selection?.channel || selection?.compatibleWith || selection?.formats || selection?.licenses;
    if (!window.exhausted && requiresVersion && matches.size < eligible) {
      const selected = new Set([...matches.values()].map((row) => row.version?.id));
      reads[witnesses] = { ...initialUnionPosition(basis), rows: locators.filter((row) => selected.has(row.id)) };
      window.rows = [];
      return { status: 202 as const };
    }
    delete reads[frontier];
    delete reads[witnesses];
    if (!matches.size && !roots.exhausted) {
      roots.rows = [];
      return { status: 202 as const };
    }
  }
  return {
    status: 200 as const,
    matches,
    facets,
    summaries: proof.summaries,
    components: proof.components,
    async confirm() {
      if (!(await confirmVersions())) return false;
      await proof.confirm();
      if (!replay) reads[issued] = current;
      return true;
    },
  };
}
