import { isDeepStrictEqual } from 'node:util';
import type { PoolClient } from 'pg';
import { jsonParameter } from '../database/json.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { identityScopeAddress } from '../semantic/identity-scoped-observations.ts';
import { nativeSourceIdentity, observedBasis } from './canonical-source-store.ts';
import type { NativeCollectionMetadata } from './collection-source-native.ts';
import cut from './direct-collection-cut.sql';
import { unavailable } from './direct-collection-proof.ts';
import { nativeSourceFence } from './native-source-fence.ts';

type Head = {
  generation: string;
  basis: unknown;
  captureId: string;
  committedRevision: string;
};
export const cutCost = { nativePoints: 8, nativeRows: 32, emptySeeks: 1, statements: 1, bytes: 12288 };
const lockCut = cut.sql.trimEnd().replace(/;$/, '') + ' FOR SHARE OF c,p,a,h,g,s,i';

/** An exact structural snapshot. No visitor identity, selection, or permission. */
export async function readCuratedHead(
  client: Pick<PoolClient, 'query'>,
  metadata: NativeCollectionMetadata,
  lock: boolean,
) {
  const identity = nativeSourceIdentity(metadata);
  const key = { source: { kind: 'library', identity }, scopeId: 'collection-source' } as const;
  const address = identityScopeAddress(key);
  const values = nativeQueryValues(cut, {
    route: metadata.route,
    collection_id: metadata.collectionId,
    owner_id: metadata.curatorAccountId ?? unavailable(),
    visibility: metadata.visibility,
    source_generation: metadata.sourceGeneration,
    revision: metadata.revision,
    incarnation: metadata.incarnation,
    epoch: metadata.stamp.epoch,
    source_fence: nativeSourceFence(metadata),
    source_key: address.source,
    scope_id: address.scope,
    identity: jsonParameter(identity),
  });
  const row = (await client.query<Head>(lock ? lockCut : cut.sql, values)).rows[0];
  if (!row) return null;
  if (!row.captureId || !row.committedRevision || !row.generation) unavailable();
  const basis = observedBasis(metadata, {
    key,
    captureId: row.captureId,
    committedRevision: BigInt(row.committedRevision),
  });
  if (!isDeepStrictEqual(row.basis, basis)) return null;
  return {
    values,
    basis,
    captureId: row.captureId,
    committedRevision: row.committedRevision,
    generation: row.generation,
  };
}
