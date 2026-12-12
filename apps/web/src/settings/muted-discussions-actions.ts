import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader } from '../session/expected-reader';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { settingsMediaFailure } from './adapters/content';
import {
  clearNativeMutedDiscussion,
  mutedDiscussionCursor,
  mutedDiscussionId,
  readNativeMutedDiscussions,
  type ClearMutedDiscussion,
  type MutedDiscussionsRead,
} from './muted-discussions-native';

const readInput = v.strictObject({ accountId: mutedDiscussionId, cursor: mutedDiscussionCursor });
const clearInput = v.strictObject({
  accountId: mutedDiscussionId,
  muteId: mutedDiscussionId,
  csrfToken: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
});

export const readMutedDiscussions = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(readInput, input))
  .handler(async ({ data }): Promise<MutedDiscussionsRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (await prepareSession(request, env as Partial<SessionEnv>)) return { kind: 'denied' };
    const authorization = viewerCredential(request);
    const accountId = sessionSubject(request);
    if (!authorization || accountId !== data.accountId) return { kind: 'denied' };
    return readNativeMutedDiscussions(kernelClient(undefined, authorization), accountId, data.cursor, request.signal);
  });

export const clearMutedDiscussion = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(clearInput, input))
  .handler(async ({ data }): Promise<ClearMutedDiscussion> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    let authorization: string | null;
    try {
      authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, {
        expectedReader: data.accountId,
        expectedCredential: data.csrfToken,
      });
    } catch (error) {
      const failure = settingsMediaFailure(error);
      if (failure?.status === 401 || failure?.status === 403) return 'denied';
      throw error;
    }
    if (!authorization) return 'denied';
    return clearNativeMutedDiscussion(
      kernelClient(undefined, authorization),
      data.accountId,
      data.muteId,
      request.signal,
    );
  });
