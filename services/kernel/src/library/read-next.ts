import { derivedId, routeOf } from '../route/route.ts';

/** A private curated Collection. Its title and the reader's language can both change. */
export function readNextCollectionId(accountId: string): string {
  const route = routeOf(accountId);
  if (route === null) throw new RangeError('Read next requires a routable owner');
  return derivedId(accountId, 'library.collection.read-next.v1', route);
}

export function isReadNextCollection(id: string, curatorAccountId: string | null): boolean {
  return id[14] === '8' && curatorAccountId !== null && id === readNextCollectionId(curatorAccountId);
}

/** A resource grant alone cannot disclose a queue or admit a bulk change for someone else. */
export function isForeignReadNext(row: { id: string; curatorAccountId: string | null }, accountId: string): boolean {
  return row.curatorAccountId !== accountId && isReadNextCollection(row.id, row.curatorAccountId);
}

/** A queue move can cross a page boundary without respacing any keys. */
export function collectionMemberEpoch(row: {
  id: string;
  curatorAccountId: string | null;
  revision: number;
  orderEpoch: number;
}) {
  return row.orderEpoch + (isReadNextCollection(row.id, row.curatorAccountId) ? row.revision : 0);
}
