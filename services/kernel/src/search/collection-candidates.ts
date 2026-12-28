import { isDeepStrictEqual } from 'node:util';
import type { CurrentRelationRelease, FactClause } from './current-filter-plan.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import type { CollectionCandidateProjection, SubjectSource } from './source.ts';
import { COLLECTION_CANDIDATE_BATCH } from './subject-candidates.ts';

function incomplete(): never {
  throw new SearchOperationError('index_not_ready');
}

type Predicate = { clauses: ReadonlyMap<string, FactClause>; relationProperties: readonly string[] };

/** Admission and both reads must agree on the exact fields and relation proof.
 * Inverse, qualified and compound relation plans still need ordinary Source. */
export function collectionProjection(
  source: SubjectSource,
  release: CurrentRelationRelease,
  predicate: Predicate,
  global: boolean,
  spoilerThreshold?: number,
  displayProperties?: readonly string[],
): CollectionCandidateProjection | undefined {
  if (!source.readCollectionCandidates) return;
  const properties = new Set(['schema:name', 'schema:alternateName', 'schema:inLanguage']);
  let keyword: string | undefined;
  for (const leaf of predicate.clauses.values()) {
    if (leaf.facet === 'type') continue;
    if ('values' in leaf && (leaf.inverse || leaf.concept)) return;
    if (!predicate.relationProperties.includes(leaf.property)) {
      properties.add(leaf.property);
      continue;
    }
    if (
      keyword !== undefined ||
      leaf.property !== 'schema:keywords' ||
      !('values' in leaf) ||
      leaf.values.length !== 1 ||
      leaf.qualifiers ||
      spoilerThreshold !== undefined ||
      !source.readAnchors
    )
      return;
    keyword = leaf.values[0]!;
  }
  // The ready page can request scalar card facts on the same current packet.
  // An item or relation still needs full Source and separate target disclosure.
  for (const property of displayProperties ?? []) {
    const definition = release.release.properties[property];
    if (!definition || definition.relation || definition.datatype === 'wikibase-item') return;
    properties.add(property);
  }
  return {
    activation: { digest: release.digest, head: release.head },
    properties: [...properties],
    global,
    ...(keyword !== undefined && { keyword }),
  };
}

export async function collectionOpening(
  source: SubjectSource,
  ids: readonly string[],
  deadline: number | undefined,
  release: CurrentRelationRelease,
  predicate: Predicate,
  global: boolean,
  spoilerThreshold?: number,
  displayProperties?: readonly string[],
) {
  if (
    !source.readCollectionCandidates ||
    deadline === undefined ||
    !ids.length ||
    ids.length > COLLECTION_CANDIDATE_BATCH
  )
    return;
  const projection = collectionProjection(source, release, predicate, global, spoilerThreshold, displayProperties);
  if (!projection) return;
  const { keyword } = projection;
  const page = await source.readCollectionCandidates(ids, projection, deadline);
  if (!page) return;
  const evidence = page.keyword;
  if (
    !isDeepStrictEqual(page.coverage, projection) ||
    page.revisions.size !== ids.length ||
    ids.some((id) => !Number.isSafeInteger(page.revisions.get(id)) || page.revisions.get(id)! < 1) ||
    [...page.snapshots.values()].some(({ epoch }) => !Number.isSafeInteger(epoch) || epoch! < 1) ||
    (keyword !== undefined) !== (evidence !== undefined) ||
    (evidence &&
      (evidence.matches.length !== ids.length ||
        [...page.snapshots.values()].some(({ subjects }) => subjects.some(({ type }) => type !== 'schema:Book'))))
  )
    incomplete();

  if (!evidence) return { page };
  const offsets = new Map(ids.map((id, index) => [id, index]));
  // checkHits groups by home, so positional results must first be keyed by the original terminal.
  const prepareRelationFacets: NonNullable<SubjectSource['prepareRelationFacets']> = async (probes) => {
    const matches = probes.map((probe) => {
      const index = offsets.get(probe.subject);
      if (
        index === undefined ||
        probe.property !== 'schema:keywords' ||
        probe.value !== keyword ||
        probe.proveAbsence !== true ||
        probe.qualifiers ||
        probe.spoilerThreshold !== undefined
      )
        incomplete();
      return evidence.matches[index]!;
    });
    // The exact Book cut has no Character/Person witness pools. Disclosure still closes it live.
    return {
      bounds: [],
      match: async () => matches,
      revalidate: () => evidence.revalidate(),
    };
  };
  return { page, prepareRelationFacets };
}
