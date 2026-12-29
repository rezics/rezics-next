import type { Pool } from 'pg';
import { contentPurchaseAccess } from '../../src/access/adapters/content-purchases.ts';
import { createContentPostBuyerFactReader } from '../../src/commerce/content-post-buyer-fact.ts';
import { createContentEditionBuyerFactReader } from '../../src/commerce/content-edition-buyer-fact.ts';
import type { AccessFactory } from '../../src/request/access.ts';

/** Standalone compositions use the same two native operations as the kernel. */
export function nativePurchaseAccess(pool: Pool, factory: AccessFactory): AccessFactory {
  return contentPurchaseAccess(factory, pool, createContentPostBuyerFactReader, createContentEditionBuyerFactReader);
}
