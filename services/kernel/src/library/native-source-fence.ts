/** Stable structural fence shared by capture and native metadata. */
import { createHash } from 'node:crypto';
import type { NativeCollectionMetadata } from './collection-source-native.ts';
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
type FenceInput = Pick<
  NativeCollectionMetadata,
  'incarnation' | 'authority' | 'sourceGeneration' | 'factFence' | 'outputGeneration'
> & { stamp: { epoch: number } };
export function nativeSourceFence(metadata: FenceInput): string {
  return hash([
    metadata.incarnation,
    metadata.stamp.epoch,
    metadata.authority,
    metadata.sourceGeneration,
    metadata.factFence,
    metadata.outputGeneration,
  ]);
}

/** Shared by the current producer and the locked predecessor recheck. */
export function accountSourceIdentity(
  metadata: FenceInput & {
    route: number;
    collectionId: string;
    curatorAccountId: string;
    authority: 'curated' | 'private_builtin';
  },
) {
  return {
    route: metadata.route,
    collectionId: metadata.collectionId,
    accountId: metadata.curatorAccountId,
    incarnation: metadata.incarnation,
    generation: metadata.sourceGeneration,
    scope: metadata.authority,
    ownerEpoch: metadata.stamp.epoch,
    receivingEpoch: metadata.stamp.epoch.toString(),
    effectKey: `collection-source:${nativeSourceFence(metadata)}`,
  } as const;
}
