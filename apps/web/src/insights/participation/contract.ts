import type { PublicationThreadsResponse } from '@rezics/client';
import * as v from 'valibot';
import { discussionCursor, realmPlace } from '../../community/realm-community/discussion-address';
import type { PrivateReaderOrigin } from '../../moderation/private-reader-origin';
import { locales } from '../../paraglide/runtime.js';
import type { BoardQuestion } from '../../threads/board-question-status';
import { inPeriod, periods, type Days, type Period } from '../activity';

export const participationInput = v.strictObject({
  realmId: v.custom<string>(realmPlace),
  cursor: v.nullable(v.custom<string>(discussionCursor)),
  locale: v.picklist(locales),
});

export type Selection = v.InferOutput<typeof participationInput>;
export type Discussion = { id: string; title: string | null; publishedAt: string; pinned: boolean };
export type PublicReply = NonNullable<PublicationThreadsResponse['publicReplies']>[number];
export type Observation = {
  kind: 'ready';
  selection: Selection;
  title: string;
  address: string | null;
  observedAt: string;
  discussions: Discussion[];
  questions?: BoardQuestion[];
  publicReplies?: PublicReply[];
  missingDates: boolean;
  next: string | null;
};
export type Failure = { kind: 'denied' | 'closed' | 'unavailable' | 'expired' };
export type Result = Observation | Failure;
export type ParticipationRead = { readerOrigin: PrivateReaderOrigin | null; result: Result };
export type Window = 'current' | 'previous';

export function compareDiscussions(page: Observation, days: Days) {
  const { current, previous } = periods(page.observedAt, days);
  const partial = page.selection.cursor !== null || page.next !== null || page.missingDates;
  function summarize(period: Period) {
    const rows = page.discussions.filter((row) => inPeriod(row.publishedAt, period));
    return { period, rows, count: { value: rows.length, partial } };
  }
  return { current: summarize(current), previous: summarize(previous) };
}
