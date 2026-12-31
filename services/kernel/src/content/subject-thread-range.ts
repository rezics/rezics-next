import type { SubjectThreadSort } from '@rezics/composition';
import { limit as pageLimit, orderBy, sql, where } from 'reylo';
import publications from './page-subject-publications.sql';
import type { AccessClient } from '../request/access.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import page from './page-subject-threads.sql';
import type { AnchoredPosition } from './model.ts';

export const PAGE_LIMIT = 20;
export const SCAN_FACTOR = 4;
export type EmptyDiscussionRange = Readonly<{ subjectId: string; anchor: AnchoredPosition; rawLimit: number }>;

export type SubjectThreadKey = { sortAt: string; threadId: string };

/** Share the native keyset reader. Empty confirmation uses exactly the original first range and limit. */
export async function readCandidateRange(
  client: AccessClient,
  route: number,
  subjectId: string,
  input: Readonly<{ place: string; kind: 'discussion' | 'review'; sort?: SubjectThreadSort; comments?: true }>,
  after: SubjectThreadKey | null,
  limit: number,
): Promise<SubjectThreadKey[]> {
  if (input.sort) {
    const direction = input.sort === 'oldest' ? sql`ASC` : sql`DESC`;
    const operator = input.sort === 'oldest' ? sql`>` : sql`<`;
    const order = orderBy`${publications.$sortAt} ${direction}, ${publications.$threadId} ${direction}`;
    const take = pageLimit(limit);
    const query = after
      ? publications.extend(
          where`(${publications.$sortAt}, ${publications.$threadId}) ${operator} (${after.sortAt}::timestamptz, ${after.threadId}::uuid)`,
          order,
          take,
        )
      : publications.extend(order, take);
    const rows = await nativeSourceQuery(client, query, {
      route,
      subject_id: subjectId,
      place_id: input.place,
      kind: input.comments ? 'comment' : input.kind,
    });
    return rows.map(({ threadId, sortAt }) => ({ threadId, sortAt: sortAt! }));
  }
  const parameters = {
    route,
    subject_id: subjectId,
    place_id: input.place,
    kind: input.kind,
    has_after: after !== null,
    after_at: after?.sortAt ?? '-infinity',
    after_thread_id: after?.threadId ?? '00000000-0000-0000-0000-000000000000',
    limit,
  };
  const rows = await nativeSourceQuery(client, page, parameters);
  return rows.map((row) => ({ threadId: row.thread_id, sortAt: row.last_activity_at! }));
}
