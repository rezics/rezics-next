import type { CollectionCapability } from '@rezics/definitions/contract';
import type { CollectionTarget, ReadingDestination } from '@rezics/operations/resource';

export type CollectionVisibility = 'private' | 'unlisted' | 'public';
export type CollectionState = 'active' | 'deleted';

/** Database projection for a Collection, including its partition and transaction identity. */
export type CollectionRow = {
  route: number;
  collectionId: string;
  curatorAccountId: string | null;
  title: string;
  description: string | null;
  visibility: CollectionVisibility;
  capabilities?: readonly CollectionCapability[];
  presentationKind: string | null;
  coverMediaId: string | null;
  state: CollectionState;
  revision: number;
  memberCount: number;
  orderEpoch: number;
  createdAt: string;
  updatedAt: string;
  transactionId: string;
  membershipKind?: 'curated' | 'dynamic';
  builtinKind?: string | null;
  hasSavedRule?: boolean;
};

/** Collection view exposed to module callers. */
export type Collection = Omit<CollectionRow, 'route' | 'collectionId' | 'transactionId'> & { id: string };

export type CollectionDraft = {
  id: string;
  curatorAccountId: string;
  title: string;
  description: string | null;
  visibility: CollectionVisibility;
  capabilities?: readonly CollectionCapability[];
  presentationKind?: string | null;
  coverMediaId?: string | null;
};

export type CollectionChanges = Pick<
  CollectionDraft,
  'title' | 'description' | 'visibility' | 'presentationKind' | 'capabilities' | 'coverMediaId'
>;

/** Database projection for one ordered member. */
export type CollectionMemberRow = {
  route: number;
  collectionId: string;
  memberId: string;
  target: CollectionTarget;
  subjectId: string | null;
  note: string | null;
  ordinalKey: string;
  addedAt: string;
  transactionId: string;
  deletionId?: string | null;
  deletionRevision?: number | null;
  deletedAt?: string | null;
  purgeAfter?: string | null;
  deletedOrdinalKey?: string | null;
  memberRevision?: number;
};

/** Member view; a target may appear more than once. */
export type CollectionMember = Omit<CollectionMemberRow, 'route' | 'memberId' | 'transactionId'> & { id: string };

export type CollectionMemberDraft = {
  destination?: ReadingDestination;
  id: string;
  target: CollectionTarget;
  note: string | null;
  ordinalKey: string;
};

export type CollectionMemberEdit =
  | { note: string | null; destination?: never }
  | { destination: ReadingDestination | null; note?: never };

export type MemberPosition = { kind: 'after'; memberId: string } | { kind: 'first' } | { kind: 'last' };

export type MemberNeighbors = { before: string | null; after: string | null };

export type MemberPage = {
  after: { ordinalKey: string; memberId: string } | null;
  limit: number;
};

export type MemberReordering = { memberId: string; ordinalKey: string };
