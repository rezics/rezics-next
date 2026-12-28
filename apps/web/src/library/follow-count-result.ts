import { isPlatformClosedError } from '../session/reading-policy';
import type { FollowCountTarget } from './follow-count-address';
import { record } from './follow-count-shape';

export type FollowCountState =
  | { state: 'ready'; count: number }
  | { state: 'loading' }
  | { state: 'denied' | 'closed' | 'signed-out' | 'unavailable'; status?: number; code?: string; retryAfter?: string };

export function failure(status?: number, body?: unknown, retryAfter?: string | null): FollowCountState {
  const code = record(body) && typeof body.code === 'string' ? body.code : undefined;
  const state =
    status === 401
      ? 'signed-out'
      : status === 403 && code === 'platform_closed'
        ? 'closed'
        : status === 403 || status === 404
          ? 'denied'
          : 'unavailable';
  return {
    state,
    ...(status === undefined ? {} : { status }),
    ...(code ? { code } : {}),
    ...(retryAfter ? { retryAfter } : {}),
  };
}

type NativeResult = { status: number; data: unknown; error: unknown; response: Response };
export async function readCount(read: () => Promise<NativeResult>, target?: FollowCountTarget): Promise<FollowCountState> {
  try {
    const result = await read();
    if (result.status !== 200 || result.error) {
      const failed = failure(
        result.status,
        record(result.error) ? result.error.value : undefined,
        result.response.headers.get('retry-after'),
      );
      // Outgoing has no resource to conceal: 404 means this runtime cannot serve the delivered route.
      return result.status === 404 && !target ? { ...failed, state: 'unavailable' } : failed;
    }
    const body = result.data;
    const field = target ? 'followerCount' : 'followingCount';
    if (
      !record(body) ||
      Object.keys(body).length !== (target ? 3 : 1) ||
      (target && (body.targetType !== target.targetType || body.targetId !== target.targetId)) ||
      typeof body[field] !== 'number' ||
      !Number.isSafeInteger(body[field]) ||
      body[field] < 0
    )
      return { state: 'unavailable' };
    return { state: 'ready', count: body[field] };
  } catch (error) {
    if (isPlatformClosedError(error)) return failure(error.status, error.problem);
    return { state: 'unavailable' };
  }
}
