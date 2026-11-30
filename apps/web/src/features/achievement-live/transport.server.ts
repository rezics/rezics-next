import type { KernelClient } from '@rezics/client';
import { env } from 'cloudflare:workers';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from '../../moderation/private-reader-origin';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';

type FailureStage = 'session' | 'reader-origin' | 'kernel-origin' | 'kernel-request' | 'member-page';

export type AchievementReadResult<T> =
  | { state: 'ready'; origin: PrivateReaderOrigin; value: T }
  | { state: 'denied' | 'unavailable'; stage: FailureStage };

type NativeAchievementOptions = {
  headers: { authorization: string };
  fetch: { signal: AbortSignal; redirect: 'manual' };
};

export type NativeAchievementCall<T> = (
  client: KernelClient,
  options: NativeAchievementOptions,
) => Promise<{ status: number; data: T | null; error?: unknown }>;

export async function nativeAchievement<T>(
  request: Request,
  call: NativeAchievementCall<T>,
): Promise<AchievementReadResult<T>> {
  let stage: FailureStage = 'session';
  try {
    if (await prepareSession(request, env as Partial<SessionEnv>)) return { state: 'denied', stage };
    const authorization = viewerCredential(request);
    stage = 'reader-origin';
    const origin = await preparedPrivateReaderOrigin(request, authorization);
    if (!authorization || !origin) return { state: 'denied', stage };
    stage = 'kernel-origin';
    if (!hasKernelOrigin()) return { state: 'unavailable', stage };
    stage = 'kernel-request';
    const result = await call(kernelClient(), {
      headers: { authorization },
      // The installed Worker compatibility date supports manual redirects. Only HTTP 200 is accepted below.
      fetch: { signal: request.signal, redirect: 'manual' },
    });
    if (result.status === 401 || result.status === 403 || result.status === 404) return { state: 'denied', stage };
    if (result.error || result.status !== 200 || result.data === null) return { state: 'unavailable', stage };
    return { state: 'ready', origin, value: result.data };
  } catch (error) {
    return { state: isPlatformClosedError(error) ? 'denied' : 'unavailable', stage };
  }
}
