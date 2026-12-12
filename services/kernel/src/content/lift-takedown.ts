import { assertDiscoveryMutationLocked } from './discovery-mutation.ts';
import type { CommandEvent, CommandTransaction } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import type { ModerationEventData } from './moderation-events.ts';
import type { ModerationValue } from './moderation.ts';
import lift from './lift-takedown.sql';
import restoreReview from './restore-review.sql';

export type LiftTakedownInput = Readonly<{
  target: Readonly<{ kind: 'thread' | 'post'; id: string }>;
  decisionId: string;
  revisionId?: string;
}>;
export type LiftTakedownContext = Readonly<{ events: CommandEvent[] }>;

/** Trusted composition inside the caller's authorized target-partition transaction.
 * The caller commits these events with its own command result; this port neither
 * opens a transaction nor supplies appeal authority. Retained index candidates
 * reappear through their existing current-visibility disclosure checks.
 */
export async function liftTakedown(
  client: CommandTransaction,
  input: LiftTakedownInput,
  context: LiftTakedownContext,
): Promise<ModerationValue | null> {
  const { kind, id } = input.target;
  const route = routeOf(id);
  if (
    route === null ||
    (kind !== 'thread' && kind !== 'post') ||
    routeOf(input.decisionId) !== route ||
    (input.revisionId !== undefined && (kind !== 'post' || routeOf(input.revisionId) !== route))
  )
    throw new RangeError('Invalid lift takedown target');
  if (input.revisionId === undefined) await assertDiscoveryMutationLocked(client, input.target);
  const parameters = { kind, route, id, decision_id: input.decisionId, revision_id: input.revisionId ?? null };
  const result = await client.query<(typeof lift)['~reylo']['element']>(
    lift.sql,
    lift.params.map((name) => parameters[name as keyof typeof parameters]),
  );
  const row = result.rows[0];
  if (!row) return null;
  const securityRevision = row.security_revision;
  if (securityRevision === null) throw new Error('Restored target is missing its security revision');
  if (row.revision_id !== null) {
    const data: ModerationEventData<'com.rezics.content.moderation.revision-restored.v1'> = {
      targetKind: 'post',
      targetId: id,
      revisionId: row.revision_id,
      securityRevision,
    };
    context.events.push({
      type: 'com.rezics.content.moderation.revision-restored.v1',
      subject: id,
      data,
    });
    return { targetId: id, securityRevision };
  }
  // Reclaim a review slot only after both halves of the opening are available.
  // The owner checks first_post_id even for a top-level reply without a parent.
  if (row.thread_id && row.opening_id) {
    try {
      await restoreReview.run(client, { route, thread_id: row.thread_id, post_id: row.opening_id });
    } catch (error) {
      const failure = error as { code?: string; constraint?: string };
      if (failure.code === '23505' && failure.constraint === 'thread_one_live_review_idx')
        throw new ProblemError('conflict');
      throw error;
    }
  }
  const data: ModerationEventData<'com.rezics.content.moderation.restored.v1'> = {
    targetKind: kind,
    targetId: id,
    securityRevision,
  };
  context.events.push({ type: 'com.rezics.content.moderation.restored.v1', subject: id, data });
  return { targetId: id, securityRevision };
}
