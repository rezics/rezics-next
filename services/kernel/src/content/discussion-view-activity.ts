import { jsonParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { allowsAnswer } from './answer-policy.ts';
import { withBoardReadSnapshot } from './board-read-connection.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { discussionActivity, replySource, type ReplyEvidence, type ReplyResume } from './discussion-activity.ts';
import type { DiscussionActivity } from './discussion-activity-schema.ts';
import window from './discussion-reply-window.sql';
import { readContentAnchors } from './partition-anchors.ts';
import { postReadableByAccount } from './reads.ts';

const replyBudget = 8;
type Input = {
  question: boolean;
  answerMode: string;
  answerPostId: string | null;
  answerRevisionId: string | null;
  needReplies: boolean;
  reply?: { postId: string; revisionId: string };
};
type Result = Pick<DiscussionActivity, 'replyStatus'> & {
  accepted: boolean;
  /** For a reply publication, only that exact reply can supply the witness. */
  hasReply: boolean;
  resume?: ReplyResume;
  source: string;
};

/** Release each Thread snapshot before checking the recipient’s account standing. */
export async function readViewActivity(
  deps: ContentCommandDependencies,
  accountId: string,
  threadId: string,
  input: Input,
  deadline: number,
  resume?: ReplyResume,
): Promise<Result> {
  const route = routeOf(threadId);
  if (route === null) throw new TypeError('Invalid discussion view thread');
  const home = partitionOf(route);
  const { reply, answerPostId, answerRevisionId } = input;
  const select = () =>
    withBoardReadSnapshot(deps.pool, deadline, async (client) => {
      const anchors = await readContentAnchors(client, [home]);
      const source = replySource(anchors.get(home)!);
      if (reply || !input.needReplies) return { source, rows: [] };
      // Discard a denied prefix if the Thread home advanced while work was paused.
      const after = resume?.threadId === threadId && resume.source === source ? resume : undefined;
      const rows = await nativeSourceQuery(client, window, {
        keys: jsonParameter([
          {
            route,
            thread_id: threadId,
            before_at: after?.at ?? 'infinity',
            before_id: after?.postId ?? threadId,
          },
        ]),
        take: replyBudget + 1,
      });
      return { source, rows };
    });

  const { source, rows } = await select();
  const readable = (postId: string, revisionId?: string) =>
    postReadableByAccount(deps, accountId, threadId, postId, { deadline, purpose: 'reply-activity' }, revisionId);
  const exact = async (postId: string, revisionId: string) =>
    (await readable(postId)) && (await readable(postId, revisionId));
  const accepted = !!(
    answerPostId &&
    answerRevisionId &&
    allowsAnswer(input.answerMode, input.question) &&
    (await exact(answerPostId, answerRevisionId))
  );
  let hasReply = accepted;
  let replyStatus: Result['replyStatus'] = accepted ? 'answered' : 'unknown';
  const evidence: ReplyEvidence = {};
  if (reply) {
    // An unrelated readable reply cannot authorize this particular publication.
    hasReply =
      (accepted && reply.postId === answerPostId && reply.revisionId === answerRevisionId) ||
      (await exact(reply.postId, reply.revisionId));
    if (!accepted && hasReply) replyStatus = 'unaccepted';
  } else if (input.needReplies && !accepted) {
    for (const row of rows.slice(0, replyBudget)) {
      if (await readable(row.post_id)) {
        evidence.latestReply = { postId: row.post_id, at: row.at! };
        break;
      }
    }
    const last = rows[replyBudget - 1];
    if (!evidence.latestReply && last && rows.length > replyBudget)
      evidence.resume = { threadId, source, postId: last.post_id, at: last.at! };
    hasReply = !!evidence.latestReply;
    replyStatus = discussionActivity(evidence, accepted).replyStatus;
  }

  const current = await select();
  if (source !== current.source || JSON.stringify(rows) !== JSON.stringify(current.rows))
    throw new ProblemError('dependency_unavailable');
  return { accepted, hasReply, replyStatus, source, ...(evidence.resume ? { resume: evidence.resume } : {}) };
}
