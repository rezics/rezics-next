import { isDeepStrictEqual } from 'node:util';
import { ORDINARY_COLLECTION_PAGE_LIMIT } from '../library/contract/collection-page-limits.ts';
import type { CurrentRelationRelease } from './current-filter-plan.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import { validateRequestSourceSnapshot } from './request-source-snapshot.ts';
import {
  subjectPartition,
  type IndexedSubject,
  type SubjectSnapshot,
  type SubjectSource,
  type TitleCardRecords,
} from './source.ts';
import { COLLECTION_CANDIDATE_BATCH, titleCardFields } from './subject-candidates.ts';

function incomplete(): never {
  throw new SearchOperationError('index_not_ready');
}

function verified({ snapshots, revisions }: TitleCardRecords, ids: readonly string[]) {
  const homes = Map.groupBy(ids, subjectPartition);
  if (homes.size !== snapshots.size || ids.length !== revisions.size) incomplete();
  const records = new Map<string, IndexedSubject>();
  for (const [home, keys] of homes) {
    const snapshot = snapshots.get(home) ?? incomplete();
    if (!Number.isSafeInteger(snapshot.epoch) || snapshot.epoch! < 1) incomplete();
    const subjects = validateRequestSourceSnapshot(snapshot, home, keys);
    for (const id of keys) {
      const subject = subjects.get(id);
      const revision = revisions.get(id);
      if (
        !subject ||
        subject.visibility !== 'visible' ||
        subject.redirect !== null ||
        !Number.isSafeInteger(revision) ||
        revision! < 1
      )
        incomplete();
      records.set(id, subject);
    }
  }
  return records;
}

/** A phase-local display proof. Null retains full rated disclosure. Undefined leaves other shapes alone. */
export async function openTitleCards(
  source: SubjectSource,
  ids: readonly string[],
  release: CurrentRelationRelease,
  properties: readonly string[],
  deadline: number,
) {
  if (!source.readTitleCards || !ids.length || ids.length > ORDINARY_COLLECTION_PAGE_LIMIT + 1) return;
  const requested = titleCardFields(release.release, properties);
  if (!requested) return;
  const projection = { activation: { digest: release.digest, head: release.head }, properties };
  const page = await source.readTitleCards(ids, projection, deadline);
  if (!page) return null;
  if (
    !isDeepStrictEqual(projection, page.coverage) ||
    typeof page.selection !== 'string' ||
    !/^[0-9a-f]{64}$/.test(page.selection)
  )
    incomplete();

  const holders = verified(page.holders, ids);
  const dependencies = new Set<string>();
  for (const holder of holders.values()) {
    if (holder.type !== 'schema:Book') incomplete();
    for (const { property, facet, value, qualifiers } of holder.statements) {
      if (!requested.items.has(property)) {
        if (facet?.kind === 'item') incomplete();
        continue;
      }
      if (facet?.kind !== 'item') incomplete();
      dependencies.add(value);
      for (const qualifier of qualifiers ?? [])
        if (release.release.properties[qualifier.property]?.datatype === 'wikibase-item')
          dependencies.add(qualifier.value);
    }
  }
  if (dependencies.size > COLLECTION_CANDIDATE_BATCH) incomplete();
  const targets = verified(page.targets, [...dependencies]);
  // Target labels and original language can change independently of the holder's revision.
  const evidence = [...targets].map(([id, subject]) => [
    page.targets.snapshots.get(subjectPartition(id))!.epoch,
    page.targets.revisions.get(id),
    subject,
  ]);
  return {
    targets,
    anchor: ['title-cards', projection, page.selection, evidence],
    revisions: page.holders.revisions,
    // Keep each logical packet's disclosure, order and lookahead proof independent.
    snapshots(homes: ReadonlyMap<number, readonly string[]>) {
      const snapshots = new Map<number, SubjectSnapshot>();
      for (const [home, keys] of homes) {
        const snapshot = page.holders.snapshots.get(home) ?? incomplete();
        snapshots.set(home, { ...snapshot, subjects: keys.map((key) => holders.get(key) ?? incomplete()) });
      }
      return snapshots;
    },
  };
}
