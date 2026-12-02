import type { Pool } from 'pg';
import type { CommandOutcome } from '../command/command.ts';
import type { Access, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import {
  erasePostLogical,
  mutateContentPoint,
  mutateContentPostRevisionRestriction,
  type ErasePostInput,
  type PostRevisionRestrictionInput,
} from './erase-post.ts';
import type { MediaId, PostId, RequestContext, ThreadId } from './model.ts';

export type ModerationDependencies = Readonly<{ pool: Pool; access: Access; routeKey: Uint8Array; clock: () => Date }>;
export type TakedownTarget =
  | Readonly<{ kind: 'board'; id: string }>
  | Readonly<{ kind: 'thread'; id: ThreadId }>
  | Readonly<{ kind: 'post'; id: PostId }>;
export type TakedownInput = Readonly<{ target: TakedownTarget; reason: string; expectedRevisionId?: string }>;
export type EraseStandaloneMediaInput = Readonly<{ mediaId: MediaId; reason: string }>;
export type ModerationValue = Readonly<{ targetId: string; securityRevision: string }>;

export function takedown(
  dependencies: ModerationDependencies,
  actor: Actor,
  input: TakedownInput,
  context: RequestContext,
): Promise<CommandOutcome<ModerationValue>> {
  const { kind, id } = input.target;
  const expectedRevisionId = input.expectedRevisionId;
  if (!['board', 'thread', 'post'].includes(kind)) throw new RangeError('Invalid takedown target');
  if (expectedRevisionId !== undefined && (kind === 'board' || routeOf(expectedRevisionId) === null))
    throw new RangeError('Invalid takedown revision');
  const point = { action: 'moderation:takedown' as const, id, reason: input.reason };
  return mutateContentPoint(
    dependencies,
    actor,
    kind === 'board'
      ? { ...point, kind }
      : { ...point, kind, ...(expectedRevisionId === undefined ? {} : { expectedRevisionId }) },
    context,
  );
}

export function restrictPostRevision(
  dependencies: ModerationDependencies,
  actor: Actor,
  input: PostRevisionRestrictionInput,
  context: RequestContext,
): Promise<CommandOutcome<ModerationValue>> {
  return mutateContentPostRevisionRestriction(dependencies, actor, input, context);
}

export function erasePost(
  dependencies: ModerationDependencies,
  actor: Actor,
  input: ErasePostInput,
  context: RequestContext,
): Promise<CommandOutcome<{ postId: string; securityRevision: string }>> {
  return erasePostLogical(dependencies, actor, input, context);
}

export function eraseStandaloneMedia(
  dependencies: ModerationDependencies,
  actor: Actor,
  input: EraseStandaloneMediaInput,
  context: RequestContext,
): Promise<CommandOutcome<ModerationValue>> {
  return mutateContentPoint(
    dependencies,
    actor,
    {
      action: 'media:erase',
      kind: 'media',
      id: input.mediaId,
      reason: input.reason,
    },
    context,
  );
}
