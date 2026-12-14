import type { Pool } from 'pg';
import { settleRelayInputs } from '../events/relay-transport.ts';
import type { BookBirthAnalysis } from './book-birth-analysis.ts';
import { prepareBoundedSortKeys } from './bounded-sort-keys.ts';
import { documentActions, type IndexAction } from './document.ts';
import type { OpenSearch } from './opensearch.ts';
import type { SubjectSnapshot } from './source.ts';

/** Prepare the ordinary relay's independent listing and engine reads after Source validation. */
export async function prepareSubjectRelayActions(
  search: OpenSearch,
  index: string,
  snapshot: SubjectSnapshot,
  ids: readonly string[],
  readCounts: () => Promise<ReadonlyMap<string, number> | undefined>,
  birth?: BookBirthAnalysis,
  pool?: Pool,
): Promise<IndexAction[]> {
  const [listing, prepared] = await settleRelayInputs(pool, Promise.resolve().then(readCounts), [
    Promise.resolve().then(() => prepareBoundedSortKeys(search, index, documentActions(snapshot, ids), birth)),
  ]);
  // Drain both reads before returning and preserve the serial path's listing-first failure.
  if (listing.status === 'rejected') throw listing.reason;
  if (prepared.status === 'rejected') throw prepared.reason;
  const counts = listing.value;
  if (counts === undefined) return prepared.value;
  // The normalizer only reads name keys and match atoms. Counts enter the final body before hashing.
  return prepared.value.map((action) =>
    action.op === 'index'
      ? { ...action, document: { ...action.document, public_collection_count: counts.get(action.id) ?? 0 } }
      : action,
  );
}
