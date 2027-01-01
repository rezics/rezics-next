import type { PoolClient } from 'pg';
import { nativeSourceQuery } from '../../database/native-source-query.ts';
import { routeOf } from '../../route/route.ts';
import counts from './page-follow-counts.sql';
import inventory from './followed-pages.sql';
import relationship from './page-relationship.sql';

type Client = Pick<PoolClient, 'query'>;
type PagePosition = Readonly<{ before: string | null; position: string | null; priority: boolean }>;

/** Page reads have already admitted the viewer and all home partitions in this snapshot. */
export function pageRelationship(tx: Client, account: string, page: string) {
  return nativeSourceQuery(tx, relationship, { route: routeOf(account)!, account, page });
}

/** Ten current Page shells and one continuation witness at most. */
export function followedPages(tx: Client, account: string, after: PagePosition, size: number) {
  if (!Number.isSafeInteger(size) || size < 1 || size > 11) throw new RangeError('Invalid Page follow limit');
  return nativeSourceQuery(tx, inventory, { route: routeOf(account)!, account, ...after, size });
}

/** Exact stored choices across at most 4,096 source partitions. Only Page analysts receive this projection. */
export function pageFollowCounts(tx: Client, page: string) {
  return nativeSourceQuery(tx, counts, { page });
}
