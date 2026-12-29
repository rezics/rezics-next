import type { Pool } from 'pg';
import { isNativeContentPurchasePair } from '../../commerce/native-content-purchase.ts';
import type { AccessFactory } from '../../request/access.ts';
import { withContentPurchases } from '../content-purchases.ts';

/** Kernel composition selects both native operations. Only Access receives the
 * released observations, including when a deployment wraps its Access factory.
 */
export function contentPurchaseAccess(
  factory: AccessFactory,
  pool: Pool,
  ...[post, edition]: Parameters<typeof isNativeContentPurchasePair>
): AccessFactory {
  if (!isNativeContentPurchasePair(post, edition)) throw new TypeError('Invalid native Content purchase sources');
  const sources = { pool, post: post({ pool }), edition: edition({ pool }) };
  return (config) => withContentPurchases(factory, config, sources);
}
