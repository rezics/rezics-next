import type { AccessClient } from '../request/access.ts';
import page from './page-subject-threads.sql';
import type { AnchoredPosition } from './model.ts';

export const PAGE_LIMIT = 20;
export const SCAN_FACTOR = 4;
export type EmptyDiscussionRange = Readonly<{ subjectId: string; anchor: AnchoredPosition; rawLimit: number }>;

export type SubjectThreadKey = { lastActivityAt: string; threadId: string };

/** Share the native keyset reader. Empty confirmation uses exactly the original first range and limit. */
export async function readCandidateRange(
  client: AccessClient,
  route: number,
  subjectId: string,
  input: Readonly<{ place: string; kind: 'discussion' | 'review' }>,
  after: SubjectThreadKey | null,
  limit: number,
): Promise<SubjectThreadKey[]> {
  const parameters = {
    route,
    subject_id: subjectId,
    place_id: input.place,
    kind: input.kind,
    has_after: after !== null,
    after_at: after?.lastActivityAt ?? '-infinity',
    after_thread_id: after?.threadId ?? '00000000-0000-0000-0000-000000000000',
    limit,
  };
  const result = await client.query<(typeof page)['~reylo']['element']>(
    page.sql,
    page.params.map((name) => parameters[name as keyof typeof parameters]),
  );
  return result.rows.map((row) => ({ threadId: row.thread_id, lastActivityAt: row.last_activity_at! }));
}
