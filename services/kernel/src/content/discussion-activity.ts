import { jsonParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf, partitionOf } from '../route/route.ts';
import { withBoardReadSnapshot } from './board-read-connection.ts';
import { readContentAnchors } from './partition-anchors.ts';
import { readThreadPositionTargets, type ContentReadDependencies } from './reads.ts';
import type { ReadContext } from './model.ts';
import type { DiscussionActivity } from './discussion-activity-schema.ts';
import window from './discussion-reply-window.sql';

export type ReplyKey = { postId: string; at: string };
export type ReplyResume = ReplyKey & { threadId: string; source: string };

export function replySource(home: { epoch: number; position: bigint }) {
  return `${home.epoch}.${home.position}`;
}
export type ReplyEvidence = { latestReply?: ReplyKey; resume?: ReplyResume };

export function discussionActivity(replies: ReplyEvidence, accepted: boolean): DiscussionActivity {
  const { latestReply, resume } = replies;
  return {
    replyStatus: accepted ? 'answered' : latestReply ? 'unaccepted' : resume ? 'unknown' : 'no-replies',
    ...(latestReply ? { latestReply } : {}),
  };
}

// A position batch admits up to 100 post identities. On continuation spend most
// of the budget on the outstanding thread instead of replaying its denied prefix.
export async function visibleReplies(
  deps: ContentReadDependencies,
  context: ReadContext,
  ids: readonly string[],
  resume?: ReplyResume,
  openings?: ReadonlyMap<string, { source: string }>,
  maxPerThread = 64,
) {
  const result = new Map<string, ReplyEvidence>();
  for (let offset = 0; offset < ids.length; offset += 12) {
    const batch = ids.slice(offset, offset + 12);
    const size = Math.min(maxPerThread, 64, Math.floor(96 / batch.length));
    const keys = batch.map((thread_id) => ({
      route: routeOf(thread_id)!,
      thread_id,
      before_at: resume?.threadId === thread_id ? resume.at : 'infinity',
      before_id: resume?.threadId === thread_id ? resume.postId : thread_id,
    }));
    const select = () =>
      withBoardReadSnapshot(deps.pool, context.deadline, async (client) => {
        const homes = await readContentAnchors(client, [...new Set(keys.map((key) => partitionOf(key.route)))]);
        const rows = await nativeSourceQuery(client, window, { keys: jsonParameter(keys), take: size + 1 });
        return { homes, rows };
      });
    const { rows, homes } = await select();
    const source = (id: string) => replySource(homes.get(partitionOf(routeOf(id)!))!);
    // A skipped prefix proves absence only at the Thread home that admitted it.
    if (resume && (!batch.includes(resume.threadId) || source(resume.threadId) !== resume.source))
      throw new ProblemError('invalid_cursor');
    if (openings && batch.some((id) => openings.has(id) && openings.get(id)!.source !== source(id)))
      throw new ProblemError('dependency_unavailable');
    const groups = Map.groupBy(rows, (row) => row.thread_id);
    const targets = batch.flatMap((threadId) =>
      (groups.get(threadId) ?? []).slice(0, size).map(({ post_id: postId }) => ({ threadId, postId })),
    );
    const disclosed = targets.length ? await readThreadPositionTargets(deps, targets, context) : [];
    const visible = new Set<string>();
    for (const { item, anchor } of disclosed) {
      if (anchor.epoch !== homes.get(anchor.partition.partitionNo)?.epoch)
        throw new ProblemError('partition_unavailable');
      if (item.position.state === 'saved') visible.add(item.position.postId);
    }
    const current = await select();
    if (
      JSON.stringify(rows) !== JSON.stringify(current.rows) ||
      [...homes].some(
        ([key, home]) =>
          current.homes.get(key)?.epoch !== home.epoch || current.homes.get(key)?.position !== home.position,
      )
    )
      throw new ProblemError('dependency_unavailable');
    for (const threadId of batch) {
      const replies = groups.get(threadId) ?? [];
      const latest = replies.slice(0, size).find((row) => visible.has(row.post_id));
      const last = replies[size - 1];
      result.set(
        threadId,
        latest
          ? { latestReply: { postId: latest.post_id, at: latest.at! } }
          : last && replies.length > size
            ? { resume: { threadId, postId: last.post_id, at: last.at!, source: source(threadId) } }
            : {},
      );
    }
  }
  return result;
}
