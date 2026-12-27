import type { PublicSearchReadContext } from './service-contract.ts';
import type { RealmRatingQuery, RealmRatingSource } from './realm-rating-order.ts';

type PageWork<T> = (source: RealmRatingSource | undefined) => Promise<T>;
type Reader = <T>(context: PublicSearchReadContext, query: RealmRatingQuery, work: PageWork<T>) => Promise<T>;
const installed = new WeakMap<object, Reader>();

/** The host installs this on its own service only. Public Search options and
 * extension providers never receive the private reader. */
export function installRealmPages(service: object, read: Reader) {
  installed.set(service, read);
}

export function readRealmPage<T>(
  service: object,
  context: PublicSearchReadContext | undefined,
  query: RealmRatingQuery,
  generic: RealmRatingSource | undefined,
  work: PageWork<T>,
): Promise<T> {
  const read = installed.get(service);
  return read && context ? read(context, query, work) : work(generic);
}
