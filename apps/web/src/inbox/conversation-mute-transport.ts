import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';

type MuteRequest = { viewerId: string; threadId: string; muted?: boolean };
type MuteResult = { kind: 'current'; muted: boolean } | { kind: 'unavailable' };
type NativeOptions = { fetch: { cache: 'no-store' }; headers: { authorization: string } };
type NativeResult = Promise<{ status: number; data?: unknown; error?: unknown }>;
type ConversationMuteClient = (params: { threadId: string }) => {
  get(options: NativeOptions): NativeResult;
  put(body: { muted: boolean }, options: NativeOptions): NativeResult;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isId(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value);
}

function validate(input: unknown): MuteRequest {
  if (
    !input ||
    typeof input !== 'object' ||
    !('viewerId' in input) ||
    !isId(input.viewerId) ||
    !('threadId' in input) ||
    !isId(input.threadId)
  )
    throw new Error('Invalid conversation mute target');
  if (!('muted' in input)) return { viewerId: input.viewerId, threadId: input.threadId };
  if (typeof input.muted !== 'boolean') throw new Error('Invalid conversation mute choice');
  return { viewerId: input.viewerId, threadId: input.threadId, muted: input.muted };
}

export const requestConversationMute = createServerFn({ method: 'POST' })
  .validator(validate)
  .handler(async ({ data }): Promise<MuteResult> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.viewerId) return { kind: 'unavailable' };

    const account = kernelClient().accounts({ accountId: data.viewerId });
    const mute = (account as typeof account & { 'notification-mutes': ConversationMuteClient })['notification-mutes']({
      threadId: data.threadId,
    });
    const options: NativeOptions = { fetch: { cache: 'no-store' }, headers: { authorization } };
    const result = data.muted === undefined ? await mute.get(options) : await mute.put({ muted: data.muted }, options);
    const value = result.data;
    if (
      result.status === 200 &&
      !result.error &&
      value &&
      typeof value === 'object' &&
      'muted' in value &&
      typeof value.muted === 'boolean' &&
      (data.muted === undefined || data.muted === value.muted)
    )
      return { kind: 'current', muted: value.muted };
    return { kind: 'unavailable' };
  });
