import type { Pool } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { SubjectListingSource } from '../search/index.ts';
import readCounts from './listing-counts.sql';

const nativeReaders = new WeakMap<SubjectListingSource, { pool: Pool; read: SubjectListingSource['read'] }>();

export function ownsBookListingReader(pool: Pool, listing: SubjectListingSource) {
  const owner = nativeReaders.get(listing);
  return owner?.pool === pool && owner.read === listing.read;
}

/** Return one answer per exact routed Book. A missing output cannot
 * substitute for the explicit zero produced by an absent listing. */
export async function readBookListingCohort(pool: Pool, listing: SubjectListingSource, ids: readonly string[]) {
  if (!ownsBookListingReader(pool, listing) || !ids.length || ids.length > 4) return;
  const routes = ids.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Subject id must be a routable UUID');
    return route;
  });
  if (new Set(routes.map(partitionOf)).size !== ids.length) return;
  const { rows } = await pool.query<{ id: string; count: number }>({
    name: 'library_book_index_listings_v1',
    text: `SELECT q.id::text,coalesce(p.public_collection_count,0) AS count
      FROM unnest($1::integer[],$2::uuid[]) AS q(route,id)
      LEFT JOIN LATERAL (
        SELECT l.public_collection_count FROM library.subject_listing l
        WHERE (l.route,l.subject_id)=(q.route,q.id) LIMIT 1
      ) p ON true`,
    values: [routes, ids],
  });
  const result = new Map<string, number>();
  for (const { id, count } of rows) {
    if (!ids.includes(id) || result.has(id) || !Number.isSafeInteger(count) || count < 0) return;
    result.set(id, count);
  }
  return result.size === ids.length ? result : undefined;
}

/** Read public Collection counts from `library.subject_listing` for one subject partition. */
export function subjectListingSource(pool: Pool): SubjectListingSource {
  const listing: SubjectListingSource = {
    async read(partition, ids) {
      for (const id of ids) {
        const route = routeOf(id);
        if (route === null) throw new TypeError('Subject id must be a routable UUID');
        if (partitionOf(route) !== partition) throw new RangeError('Subject id routes to a different partition');
      }
      const rows = await readCounts.run(pool, { partition_no: partition, subject_ids: [...ids] });
      const counts = new Map<string, number>();
      for (const row of rows) counts.set(row.subjectId, row.publicCollectionCount);
      return counts;
    },
  };
  nativeReaders.set(listing, { pool, read: listing.read });
  return listing;
}

type ListingCount = { subjectId: string; publicCollectionCount: number };

/** Price the source SQL dispatched by readNativeSearchCollectionCount for one subject. */
export function nativeSearchCollectionCountCost() {
  return [readCounts.sql, [1, 1, 1, 1024, 1]] as const;
}

/** Read one public count in the caller's existing identity preparation or dispatch transaction. */
export async function readNativeSearchCollectionCount(tx: CommandTransaction, partition: number, id: string) {
  const [listing] = (await nativeSourceQuery(tx, readCounts, {
    partition_no: partition,
    subject_ids: [id],
  })) as ListingCount[];
  return listing?.publicCollectionCount ?? 0;
}
