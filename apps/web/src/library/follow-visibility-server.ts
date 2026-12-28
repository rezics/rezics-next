import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { getFollowPoint } from './follow-transport';

const uuid = v.pipe(v.string(), v.uuid());
const input = v.strictObject({ targetId: uuid, subject: v.pipe(v.string(), v.minLength(1), v.maxLength(128)) });

/** A fresh owner point read. An absent edge or a tombstone supplies no editable audience. */
export const readFollowVisibility = createServerFn({ method: 'GET' })
  .validator((data: v.InferInput<typeof input>) => v.parse(input, data))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = new Request(getRequest());
    if (await prepareSession(request, env, { refresh: false })) return null;
    const authorization = viewerCredential(request);
    if (!authorization || sessionSubject(request) !== data.subject) return null;
    const result = await getFollowPoint(kernelClient(), data.targetId, authorization);
    const absent = { transactionId: null, audience: null, directory: null };
    if (result.status === 404) return absent;
    if (result.error || result.status !== 200) return null;
    const follow = result.data?.follow;
    if (!follow || follow.ownerId !== data.subject || follow.targetId !== data.targetId) return null;
    if (follow.state === 'unfollowed') return absent;
    if (
      follow.state !== 'following' ||
      !v.is(uuid, follow.transactionId) ||
      (follow.audience !== 'private' && follow.audience !== 'public')
    )
      return null;
    const target = follow.target;
    const directory =
      follow.targetType === 'subject' &&
      target &&
      'kind' in target &&
      (target.kind === 'actor' || target.kind === 'organization')
        ? target.kind
        : follow.targetType;
    return { transactionId: follow.transactionId, audience: follow.audience, directory };
  });
