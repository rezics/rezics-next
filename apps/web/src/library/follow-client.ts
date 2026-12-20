import { isPlatformClosedError, isPlatformClosedProblem, type KernelClient } from '@rezics/client';
import { MediaProblem } from '../media/kernel';
import { deleteFollow, followStateOf, followWriteHeaders, getFollowPoint, putFollow } from './follow-transport';

export type { FollowTargetType } from './follow-transport';

export type FollowState =
  | { state: 'ready'; following: boolean }
  | { state: 'pending' | 'unavailable' | 'forbidden' | 'signed-out' | 'closed' };
export type FollowWriteInput = {
  targetId: string;
  following: boolean;
  audience?: 'public' | 'private';
  idempotencyKey: string;
};
export type FollowWriteResult =
  | { ok: true; following: boolean }
  | { ok: false; reason: 'unauthorized' | 'forbidden' | 'closed' | 'conflict' | 'invalid' | 'unavailable' };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validFollowInput(input: FollowWriteInput): boolean {
  return (
    (input.audience === undefined || input.audience === 'public' || input.audience === 'private') &&
    input.targetId.length > 0 &&
    input.targetId.length <= 128 &&
    uuid.test(input.idempotencyKey)
  );
}

/** BASIC reads only the caller's edge, without hydrating a potentially hidden target. */
export async function readFollowRecord(
  client: KernelClient,
  targetId: string,
  authorization: string,
): Promise<FollowState> {
  try {
    const result = await getFollowPoint(client, targetId, authorization);
    if (isPlatformClosedProblem(result.status, result.error?.value)) return { state: 'closed' };
    if (result.status === 404) return { state: 'ready', following: false };
    if (result.status === 401 || result.status === 403) return { state: 'forbidden' };
    const state = followStateOf(result.data, targetId);
    if (result.error || !state) return { state: 'unavailable' };
    return { state: 'ready', following: state === 'following' };
  } catch (error) {
    return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}

export async function writeAuthorizedFollow(
  client: KernelClient,
  authorization: string,
  input: FollowWriteInput,
): Promise<FollowWriteResult> {
  if (!validFollowInput(input)) return { ok: false, reason: 'invalid' };
  try {
    const headers = followWriteHeaders(authorization, input.idempotencyKey);
    const result = input.following
      ? await putFollow(client, input.targetId, headers, input.audience)
      : await deleteFollow(client, input.targetId, headers);
    const body = result.error?.value;
    if (isPlatformClosedProblem(result.status, body)) return { ok: false, reason: 'closed' };
    if (result.status === 409 || (body && 'code' in body && body.code === 'idempotency_conflict'))
      return { ok: false, reason: 'conflict' };
    if (result.status === 401) return { ok: false, reason: 'unauthorized' };
    if (result.status === 403) return { ok: false, reason: 'forbidden' };
    if (result.status === 400 || result.status === 404 || result.status === 422)
      return { ok: false, reason: 'invalid' };
    const state = followStateOf(result.data, input.targetId);
    if (result.error || result.status !== 200 || !state) return { ok: false, reason: 'unavailable' };
    return { ok: true, following: state === 'following' };
  } catch (error) {
    if (isPlatformClosedError(error)) return { ok: false, reason: 'closed' };
    if (error instanceof MediaProblem && error.problem.status === 403) return { ok: false, reason: 'forbidden' };
    return { ok: false, reason: 'unavailable' };
  }
}
