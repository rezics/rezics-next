import { env } from 'cloudflare:workers';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { configuredKernelOrigin } from '../../kernel/client';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from '../../moderation/private-reader-origin';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';

export type AchievementReadResult<T> =
  | { state: 'ready'; origin: PrivateReaderOrigin; value: T }
  | { state: 'denied' | 'unavailable' };

export async function nativeAchievement<T>(path: string, body?: object): Promise<AchievementReadResult<T>> {
  setResponseHeader('cache-control', 'private, no-store');
  try {
    const request = getRequest();
    if (await prepareSession(request, env as Partial<SessionEnv>)) return { state: 'denied' };
    const authorization = viewerCredential(request);
    const origin = await preparedPrivateReaderOrigin(request, authorization);
    if (!authorization || !origin) return { state: 'denied' };
    const kernel = configuredKernelOrigin();
    if (!kernel) return { state: 'unavailable' };
    const headers = { authorization, ...(body ? { 'content-type': 'application/json' } : {}) };
    const response = await fetch(new URL(path, kernel), {
      headers,
      method: body ? 'POST' : 'GET',
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: 'error',
      signal: request.signal,
    });
    if ([401, 403, 404].includes(response.status)) return { state: 'denied' };
    if (!response.ok) return { state: 'unavailable' };
    return { state: 'ready', origin, value: (await response.json()) as T };
  } catch {
    return { state: 'unavailable' };
  }
}
