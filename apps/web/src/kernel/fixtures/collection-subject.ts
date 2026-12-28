import { COLLECTION_TYPE } from '@rezics/definitions/contract';
import type { CuratedCollectionRead } from '../../library/collections/reader/dynamic-collection';

type CuratedFields = Pick<CuratedCollectionRead, 'type' | 'subjectOwner' | 'membershipKind' | 'capabilities'>;

export function curatedCollectionFields(capabilities: CuratedFields['capabilities'] = []): CuratedFields {
  return { type: COLLECTION_TYPE, subjectOwner: 'library', membershipKind: 'curated', capabilities };
}

/** A saved query has no curated Subject identity or stored member order. */
export function savedCollectionFrom<
  T extends {
    type: string;
    subjectOwner: string;
    capabilities: unknown;
    membershipKind: string;
    memberCount: number;
    orderEpoch?: number;
    createdAt: string;
    updatedAt: string;
  },
>(source: T) {
  const {
    type: _type,
    subjectOwner: _owner,
    capabilities: _capabilities,
    membershipKind: _kind,
    memberCount: _count,
    orderEpoch: _order,
    createdAt: _created,
    updatedAt: _updated,
    ...metadata
  } = source;
  return { ...metadata, membershipKind: 'dynamic' as const };
}
