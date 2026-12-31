import type { CollectionReadMember } from '../collections/reader/collection-member-details';

export type RailSelection = {
  collectionId: string;
  kind: 'curated' | 'dynamic';
  /** Stable within the source. Repeated subjects keep distinct curated occurrence IDs. */
  key: string;
  member: CollectionReadMember;
  cursor?: string;
  /** One-based position in the admitted window, never a guessed global ordinal. */
  position: number;
  title: string;
  href: string;
};

export type RailState =
  | 'idle'
  | 'loading'
  | 'loaded'
  | 'preparing'
  | 'denied'
  | 'closed'
  | 'missing'
  | 'stale'
  | 'unavailable';

export type RailMembersModel = {
  state: RailState;
  selections: readonly RailSelection[];
  /** Withheld occurrences occupy a position but expose no inspectable target. */
  rows: readonly (RailSelection | null)[];
  current: () => boolean;
  pages?: { from: number; page: number; to: number; choose: (target: number) => void };
  first?: () => void;
  retry?: () => void;
};
