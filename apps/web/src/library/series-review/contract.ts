import type { SeriesProposal, SeriesReview } from '@rezics/client/series-review';

export type Destination = { collectionId: string | null; revision: number };
export type Suggestion = SeriesReview['rows'][number] & { proof: string; cursor?: string };
export type Review = Omit<SeriesReview, 'rows'> & { rows: Suggestion[]; queue: Destination | null };
export type Check = Review | { kind: 'changed' | 'unavailable'; wait?: number };
export type Selection = {
  proposal: SeriesProposal;
  proof: string;
  cursor?: string;
  queue: Destination;
  idempotencyKey: string;
};
export type Receipt = { kind: 'saved'; queue: Destination } | { kind: 'changed' | 'unknown' };

export type ReviewPort = {
  current: () => boolean;
  check: (proposal: SeriesProposal, signal: AbortSignal, cursor?: string) => Promise<Check>;
  add: (selection: Selection) => Promise<Receipt>;
};
