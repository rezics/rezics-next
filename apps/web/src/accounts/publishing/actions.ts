import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { routedId } from '../identity-lookup';
import { readWithin } from '../management/read-deadline';
import type { Request, Response } from './contract';
import { publishingRequest } from './native';

const id = v.custom<string>(routedId);
const key = v.pipe(v.string(), v.uuid());
const grantInput = v.strictObject({
  recipient: v.variant('kind', [
    v.strictObject({ kind: v.literal('account'), id }),
    v.strictObject({ kind: v.literal('organization'), id, role: v.picklist(['owner', 'member']) }),
  ]),
  placeId: id,
  threadId: v.exactOptional(id),
  actions: v.pipe(v.array(v.picklist(['thread:create', 'post:create'])), v.minLength(1), v.maxLength(2)),
  expiresAt: v.pipe(v.string(), v.isoTimestamp()),
  expectedOperatorId: v.exactOptional(id),
  pairing: v.exactOptional(v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{43}$/))),
});
const requestSchema = v.strictObject({
  viewer: id,
  request: v.variant('op', [
    v.strictObject({ op: v.literal('list'), after: v.exactOptional(id) }),
    v.strictObject({
      op: v.literal('review'),
      target: v.pipe(v.string(), v.maxLength(65)),
      destination: v.union([
        v.strictObject({ kind: v.literal('global') }),
        v.strictObject({ kind: v.picklist(['realm', 'thread']), id }),
      ]),
    }),
    v.strictObject({ op: v.literal('open'), reference: v.strictObject({ accountId: id, grantId: id }) }),
    v.strictObject({ op: v.literal('grant'), input: grantInput, key }),
    v.strictObject({ op: v.literal('revoke'), grantId: id, key }),
  ]),
});

export const publishingAccess = createServerFn({ method: 'POST' })
  .validator((input: { viewer: string; request: Request }) => v.parse(requestSchema, input))
  .handler(async ({ data }): Promise<Response> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const viewer = sessionSubject(request);
    const authorization = viewerCredential(request);
    if (!viewer || viewer !== data.viewer || !authorization) return { state: 'refused' };
    return readWithin(
      (signal) => publishingRequest(kernelClient(), authorization, viewer, data.request, signal),
      request.signal,
      15_000,
    );
  });
