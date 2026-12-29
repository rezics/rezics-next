import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { preparedPrivateReaderOrigin } from '../moderation/private-reader-origin';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { ClaimFailure, claimPageSize, createPenName, listAgentClaims, type PublicClaimPage } from './claims';
import {
  readIdentities,
  readAccount,
  readOperations,
  readPending,
  readReviewer,
  performOperation,
  validOperation,
} from './transport';
import { withVerificationDeadline } from './deadline';

async function viewer() {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  // Unsafe calls pass the same Origin/session/CSRF boundary as the existing BFF.
  await withVerificationDeadline(() => prepareSession(request, env as Partial<SessionEnv>), request.signal);
  const authorization = viewerCredential(request);
  const viewerId = sessionSubject(request);
  if (!authorization || !viewerId) return null;
  return { authorization, viewerId, request };
}

export const readReviewPage = createServerFn({ method: 'GET' })
  .validator((value: unknown): { cursor?: string } => {
    if (!value || typeof value !== 'object' || Object.keys(value).some((key) => key !== 'cursor'))
      throw new Error('Invalid page');
    const { cursor } = value as { cursor?: unknown };
    if (cursor !== undefined && (typeof cursor !== 'string' || cursor.length > 4096)) throw new Error('Invalid cursor');
    return cursor === undefined ? {} : { cursor };
  })
  .handler(async ({ data }) => {
    const identity = await viewer();
    if (!identity) return { viewerId: null, page: { state: 'denied' as const }, operations: [] as string[] };
    const client = kernelClient();
    const caller = getRequest().signal;
    const [operations, page] = await Promise.all([
      readOperations(client, identity.authorization, caller),
      readPending(client, identity.authorization, data.cursor, caller),
    ]);
    return { viewerId: identity.viewerId, page, operations: operations.state === 'ready' ? operations.value : [] };
  });

const accountId = (value: unknown): string => {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  )
    throw new Error('Invalid account');
  return value;
};
export const readAccountVerificationPage = createServerFn({ method: 'GET' })
  .validator((value: unknown) => accountId(value))
  .handler(async ({ data }) => {
    const identity = await viewer();
    if (!identity) return { viewerId: null, page: { state: 'denied' as const } };
    return {
      viewerId: identity.viewerId,
      page: {
        state: 'ready' as const,
        value: await readAccount(kernelClient(), identity.authorization, data, getRequest().signal),
      },
    };
  });

export const readDirectoryReviewer = createServerFn({ method: 'GET' }).handler(async () => {
  const identity = await viewer();
  if (!identity) return null;
  const { request } = identity;
  const origin = await preparedPrivateReaderOrigin(request, identity.authorization);
  if (!origin) return null;
  const client = kernelClient();
  const discovery = await readOperations(client, identity.authorization, request.signal);
  const validUntil = Date.now() + 30_000;
  return (await readReviewer(client, identity.authorization, discovery, request.signal))
    ? { origin, validUntil }
    : null;
});

export const decideVerification = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!validOperation(value)) throw new Error('Invalid verification operation');
    return value;
  })
  .handler(async ({ data }) => {
    const identity = await viewer();
    if (!identity) return { state: 'denied' as const };
    return performOperation(kernelClient(), identity.authorization, data, getRequest().signal);
  });

function expectedViewer(value: unknown) {
  if (typeof value !== 'string' || !value || value.length > 128) throw new Error('Invalid viewer');
  return value;
}
function windowCursor(value: unknown) {
  if (value === undefined) return;
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,4096}$/.test(value)) throw new Error('Invalid cursor');
  return value;
}
export const readClaimInventory = createServerFn({ method: 'GET' })
  .validator((input: { accountId: string; viewerId: string; review: boolean; cursor?: string }) => ({
    accountId: accountId(input.accountId),
    viewerId: expectedViewer(input.viewerId),
    review: input.review === true,
    cursor: windowCursor(input.cursor),
  }))
  .handler(async ({ data }) => {
    const identity = await viewer();
    if (!identity || identity.viewerId !== data.viewerId) return null;
    try {
      return await listAgentClaims(
        kernelClient(),
        identity.authorization,
        data.accountId,
        data.review ? 'review' : 'management',
        data.cursor,
        getRequest().signal,
      );
    } catch (error) {
      if (error instanceof ClaimFailure && [403, 404].includes(error.status)) return null;
      throw error;
    }
  });

export type ClaimChange =
  | { action: 'create'; name: string }
  | { action: 'visibility'; claimId: string; expectedRevision: string; visibility: 'private' | 'public' }
  | { action: 'release'; claimId: string }
  | { action: 'revoke'; claimId: string; reason: string };
type Command = { viewerId: string; accountId: string; key: string; change: ClaimChange };
function validChange(input: Command): Command {
  const { change } = input;
  const base = {
    key: accountId(input.key),
    viewerId: expectedViewer(input.viewerId),
    accountId: accountId(input.accountId),
  };
  if (
    change.action === 'create' &&
    typeof change.name === 'string' &&
    change.name.trim() &&
    Array.from(change.name.trim()).length <= 80
  )
    return { ...base, change: { action: 'create', name: change.name.trim() } };
  if (change.action !== 'create') {
    const claimId = accountId(change.claimId);
    if (
      change.action === 'visibility' &&
      ['public', 'private'].includes(change.visibility) &&
      typeof change.expectedRevision === 'string' &&
      /^[1-9][0-9]{0,18}$/.test(change.expectedRevision)
    )
      return {
        ...base,
        change: {
          action: 'visibility',
          claimId,
          expectedRevision: change.expectedRevision,
          visibility: change.visibility,
        },
      };
    if (change.action === 'release') return { ...base, change: { action: 'release', claimId } };
    if (
      change.action === 'revoke' &&
      typeof change.reason === 'string' &&
      change.reason.trim() &&
      Array.from(change.reason).length <= 500
    )
      return { ...base, change: { action: 'revoke', claimId, reason: change.reason.trim() } };
  }
  throw new Error('Invalid identity change');
}
export const changeClaim = createServerFn({ method: 'POST' })
  .validator(validChange)
  .handler(async ({ data }) => {
    const identity = await viewer();
    if (!identity || identity.viewerId !== data.viewerId) return 'denied' as const;
    const { accountId, key, change } = data;
    const client = kernelClient();
    const { authorization, request } = identity;
    try {
      if (change.action === 'create') {
        await createPenName(client, authorization, accountId, change.name, key, request.signal);
      } else {
        const { claimId } = change;
        const target = client.accounts({ accountId })['agent-claims']({ claimId });
        const response = await withVerificationDeadline(async (signal) => {
          const options = { headers: { authorization, 'idempotency-key': JSON.stringify(key) }, fetch: { signal } };
          return change.action === 'release'
            ? target.$release.post({}, options)
            : change.action === 'revoke'
              ? target.$revoke.post({ reason: change.reason }, options)
              : target.$setVisibility.post(
                  { expectedRevision: change.expectedRevision, visibility: change.visibility },
                  options,
                );
        }, request.signal);
        if (response.error || !response.data || response.data.claimId !== claimId)
          throw new ClaimFailure(response.status);
      }
      return 'accepted' as const;
    } catch (error) {
      if (error instanceof ClaimFailure && error.status >= 400 && error.status < 500)
        return error.status === 409 ? ('conflict' as const) : ('denied' as const);
      return 'uncertain' as const;
    }
  });

type PublicQuery = ({ subjectId: string } | { accountId: string }) & { cursor?: string };
export const readPublicClaims = createServerFn({ method: 'GET' })
  .validator((input: PublicQuery) => {
    return {
      ...('accountId' in input ? { accountId: accountId(input.accountId) } : { subjectId: accountId(input.subjectId) }),
      ...(input.cursor ? { cursor: windowCursor(input.cursor)! } : {}),
    };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const client = kernelClient();
    const caller = getRequest().signal;
    const result = await withVerificationDeadline(
      (signal) =>
        client['public-agent-claims'].get({
          query: { ...data, limit: claimPageSize },
          fetch: { signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' },
        }),
      caller,
    );
    if (result.error || !result.data) throw new ClaimFailure(result.status);
    const { claims, next }: PublicClaimPage = result.data;
    if (claims.length > claimPageSize || next === data.cursor || (next !== null && !windowCursor(next)))
      throw new ClaimFailure(0);
    const reverse = 'subjectId' in data;
    const accounts =
      reverse && claims.length
        ? await readIdentities(client, undefined, [...new Set(claims.map((row) => row.accountId))], caller)
        : [];
    return {
      claims: claims.flatMap((row) => {
        if (reverse ? row.subjectId !== data.subjectId : row.accountId !== data.accountId) throw new ClaimFailure(0);
        const account = accounts.find((item) => item.id === row.accountId);
        if (reverse && !account?.handle) return [];
        return [
          {
            subjectId: row.subjectId,
            label: row.label,
            relationship: row.relationship,
            origin: row.origin,
            handle: account?.handle ?? null,
          },
        ];
      }),
      next,
    };
  });
