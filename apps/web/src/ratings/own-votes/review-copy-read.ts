import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { checkDocument } from '@rezics/document';
import { env } from 'cloudflare:workers';
import { savedSubjects } from '../../favorites/subject';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { discussionReaderSession } from '../../threads/discussion-reader-session';
import { copyParagraphs } from './review-paragraphs';
import { ownVotesCursor } from './inventory';

export type Opening = {
  id: string;
  revision: string;
  target: string;
  name: string;
  edition: string;
  place: string;
  protected: boolean;
  title: string;
  at: string;
  prose: string;
  citations: { questionId: string; units: number; revision: number }[];
};

export type Openings = { rows: Opening[]; next: string | null; skipped: boolean };
type RequestPage = { reader: string; cursor: string | null; target: string | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// A review is its author's admitted opening. Never pass raw documents, hidden runs or replies to the picker.
export const readCopyOpenings = createServerFn({ method: 'GET' })
  .validator((value: RequestPage) => {
    if (
      !value ||
      typeof value.reader !== 'string' ||
      !uuid.test(value.reader) ||
      (value.target !== null && (typeof value.target !== 'string' || !uuid.test(value.target))) ||
      !ownVotesCursor(value.cursor).valid
    )
      throw new Error('Invalid review page');
    return { reader: value.reader, cursor: value.cursor, target: value.target };
  })
  .handler(async ({ data }): Promise<Openings | 'denied' | 'unavailable'> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const session = await discussionReaderSession(request, env as Partial<SessionEnv>, data.reader);
    if (session.kind !== 'ready') return session.kind;
    const { signal } = request;
    const result = await kernelClient()
      .accounts({ accountId: data.reader })
      .threads.get({
        query: {
          kind: 'review',
          limit: '8',
          ...(data.target && { reviewSubjectId: data.target }),
          ...(data.cursor && { cursor: data.cursor }),
        },
        headers: { authorization: session.authorization },
        fetch: { cache: 'no-store', redirect: 'manual', signal },
      });
    if ([401, 403, 404].includes(result.status)) return 'denied';
    if (result.status !== 200 || result.error || !result.data) return 'unavailable';
    const { threads, next, actionSelection } = result.data;
    if (actionSelection || threads.length > 8 || !ownVotesCursor(next).valid || (next && next === data.cursor))
      return 'unavailable';
    const rows: Opening[] = [];
    let skipped = false;
    for (const row of threads) {
      const post = row.firstPost;
      if (
        row.availability !== 'available' ||
        post.availability !== 'available' ||
        !['published', 'protected'].includes(row.visibility) ||
        !['published', 'protected'].includes(post.visibility)
      )
        continue;
      const target = row.subjectIds[0];
      if (
        row.kind !== 'review' ||
        row.authorId !== data.reader ||
        post.authorId !== data.reader ||
        post.threadId !== row.id ||
        post.parentId !== null ||
        post.boardId !== row.boardId ||
        !target ||
        row.subjectIds.length !== 1 ||
        post.subjectIds.length !== 1 ||
        post.subjectIds[0] !== target ||
        (data.target && data.target !== target) ||
        !uuid.test(target) ||
        !uuid.test(row.id) ||
        !uuid.test(row.placeId) ||
        !uuid.test(post.revisionId) ||
        !checkDocument(post.body)
      )
        return 'unavailable';
      const prose = copyParagraphs(post.body);
      if (prose.length > 65536) {
        skipped = true;
        continue;
      }
      rows.push({
        id: row.id,
        revision: post.revisionId,
        target,
        name: '',
        edition: '',
        place: row.placeId,
        protected: row.visibility === 'protected' || post.visibility === 'protected',
        title: row.title ?? '',
        at: post.revisedAt ?? post.createdAt,
        prose,
        citations: (post.voteCitations ?? (post.voteCitation ? [post.voteCitation] : [])).map(
          ({ questionId, units, revision }) => ({ questionId, units, revision }),
        ),
      });
    }
    const subjects = await savedSubjects(
      rows.map((item) => item.target),
      signal,
      session.authorization,
    );
    signal.throwIfAborted();
    for (const item of rows) {
      const subject = subjects.get(item.target);
      if (!subject) continue;
      item.name = typeof subject.label === 'string' ? subject.label : subject.label.value;
      item.edition = subject.description?.value ?? '';
    }
    return { rows, next, skipped };
  });
