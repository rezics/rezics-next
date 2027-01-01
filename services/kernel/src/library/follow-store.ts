import { isFollowTargetType } from './contract/index.ts';
import type { PoolClient } from 'pg';
import { followMutationPlan, followPagePlan, followPointPlan } from './follow-operation-bounds.ts';
import {
  MAX_FOLLOW_PAGE_SIZE,
  type ApplyFollowInput,
  type Follow,
  type FollowPage,
  type FollowPoint,
  type FollowRow,
  type FollowReason,
  type FollowState,
  type FollowTargetType,
} from './follow-model.ts';

type Client = Pick<PoolClient, 'query'>;

function iso(value: string): string {
  return new Date(value).toISOString();
}

function asTargetType(value: string): FollowTargetType {
  if (isFollowTargetType(value)) return value;
  throw new Error(`Unknown follow target type: ${value}`);
}

function asState(value: string): FollowState {
  if (value === 'following' || value === 'unfollowed') return value;
  throw new Error(`Unknown follow state: ${value}`);
}

function asReason(value: string): FollowReason {
  if (value === 'explicit' || value === 'library' || value === 'membership') return value;
  throw new Error(`Unknown follow reason: ${value}`);
}

function asFollow(row: FollowRow): Follow {
  const { route: _route, ...follow } = row;
  return {
    ...follow,
    targetType: asTargetType(follow.targetType),
    state: asState(follow.state),
    reason: asReason(follow.reason),
    createdAt: iso(follow.createdAt),
    updatedAt: iso(follow.updatedAt),
  };
}

function assertReason(input: ApplyFollowInput): void {
  if (input.intent === 'implied' && input.reason === 'explicit')
    throw new TypeError('An implied follow must use the library or membership reason');
  if (input.intent !== 'implied' && input.reason !== 'explicit')
    throw new TypeError('An explicit follow intent must use the explicit reason');
}

export async function applyFollow(tx: Client, route: number, input: ApplyFollowInput): Promise<boolean> {
  assertReason(input);
  const result = await followMutationPlan({
    route,
    account_id: input.accountId,
    target_id: input.targetId,
    target_type: input.targetType,
    audience: input.audience ?? 'private',
    page_subscribed: input.intent === 'unfollow' ? false : (input.pageSubscription ?? null),
    account_kind: input.accountKind ?? '',
    state: input.intent === 'unfollow' ? 'unfollowed' : 'following',
    reason: input.reason,
    time: input.time,
    transaction_id: input.transactionId,
    intent: input.intent,
  }).run(tx);
  return result?.changed === true;
}

export async function readOwnerFollow(
  tx: Client,
  route: number,
  accountId: string,
  targetId: string,
): Promise<FollowPoint | null> {
  const row = await followPointPlan({
    route,
    account_id: accountId,
    target_id: targetId,
  }).run(tx);
  if (!row) return null;
  const { audience, ...edge } = row;
  if (audience !== 'private' && audience !== 'public') throw new Error('Invalid stored follow audience');
  return { ...asFollow(edge), audience };
}

// Activity and command receipts use the ordinary edge projection.
export async function readFollow(
  tx: Client,
  route: number,
  accountId: string,
  targetId: string,
): Promise<Follow | null> {
  const point = await readOwnerFollow(tx, route, accountId, targetId);
  if (!point) return null;
  const { audience: _audience, ...edge } = point;
  return edge;
}

export async function pageFollows(tx: Client, route: number, accountId: string, page: FollowPage) {
  if (!Number.isInteger(page.limit) || page.limit < 1) throw new RangeError('Page limit must be a positive integer');
  const rows = await followPagePlan({
    route,
    account_id: accountId,
    target_type: page.targetType ?? '',
    account_kind: page.accountKind ?? '',
    has_target_type: page.targetType !== undefined,
    after_updated_at: page.after?.updatedAt ?? '2026-01-01T00:00:00.000Z',
    after_target_id: page.after?.targetId ?? '00000000-0000-0000-0000-000000000000',
    has_cursor: page.after !== null,
    limit: Math.min(MAX_FOLLOW_PAGE_SIZE, page.limit),
  }).run(tx);
  return rows.map(({ accountKind, ...row }) => ({ ...asFollow(row), accountKind }));
}
