import { expect, spyOn, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { readAttempt, saveAttempt } from '../src/account-verification/attempt';
import {
  performOperation,
  readAccount,
  readPending,
  readReviewer,
  validOperation,
  type AgentVerificationRequest,
  type Operation,
} from '../src/account-verification/transport';
import {
  readVerification,
  readVerificationTitle,
  requestVerification,
  withdrawVerification,
} from '../src/settings/adapters/verification';
import {
  canRequestVerification,
  canRetryVerification,
  canWithdrawVerification,
  VerificationRecovery,
  verificationWithdrawalObservation,
} from '../src/settings/application/verification';
import { readAccountRenameContext } from '../src/settings/adapters/accounts';
import { accountRenameHref, accountSafetyLinks, securityHrefFromIssuer } from '../src/settings/account-safety-links';
import { officialProfileRead } from '../src/settings/editable-profile-source';
import { createBrowserSettingsAmbient } from '../src/settings/adapters/ambient';

const settingsAmbient = createBrowserSettingsAmbient();

const accountId = '0192f3a0-6c1e-7b2a-9d4e-000100000001';
const requestId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000200000001';
const request: AgentVerificationRequest = {
  id: requestId,
  accountId,
  accountKind: 'actor',
  requestedBy: accountId,
  relationship: 'self' as const,
  visibility: 'public' as const,
  catalogueSubjectId: subjectId,
  statement: 'Official domain challenge supplied for independent review.',
  links: [{ label: 'Official site', url: 'https://example.org' }],
  state: 'pending',
  reason: null,
  problem: null,
  decisionReceiptId: null,
  decidedBy: null,
  createdAt: '2026-10-30T08:00:00.000Z',
  updatedAt: '2026-10-30T08:00:00.000Z',
};

function clientFor(reply: (request: Request) => Promise<Response> | Response) {
  return createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => reply(new Request(input, init))) as typeof fetch,
  });
}

test('review entry requires the current native decision, even with an empty queue, and never resolves evidence', async () => {
  const calls: Request[] = [];
  let status = 200;
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      calls.push(new Request(input, init));
      return Response.json(status === 200 ? { verificationRequests: [], next: null } : { code: 'forbidden' }, {
        status,
      });
    }) as typeof fetch,
  });
  const discovery = { state: 'ready' as const, value: ['account.revoke_verification'] };
  const credential = 'Bearer current-reader';
  expect(await readReviewer(client, credential, { state: 'unavailable' })).toBe(false);
  expect(await readReviewer(client, credential, { state: 'ready', value: [] })).toBe(false);
  expect(calls).toHaveLength(0);
  for (status of [200, 403, 503]) {
    expect(await readReviewer(client, credential, discovery)).toBe(status === 200);
  }
  expect(calls).toHaveLength(3);
  for (const call of calls) {
    const url = new URL(call.url);
    expect(url.pathname).toBe('/v1/verification-requests');
    expect(Object.fromEntries(url.searchParams)).toEqual({ state: 'pending', limit: '1' });
    expect(call.headers.get('authorization')).toBe(credential);
  }
  expect(await readReviewer(client, credential, discovery, AbortSignal.abort())).toBe(false);
  expect(calls).toHaveLength(3);
});

test('the bounded reviewer transport preserves the signed continuation and current bearer; a refusal reads no evidence summaries', async () => {
  const calls: Request[] = [];
  let denied = false;
  const client = clientFor((incoming) => {
    calls.push(incoming);
    const url = new URL(incoming.url);
    if (url.pathname === '/v1/verification-requests') {
      expect(url.searchParams.get('limit')).toBe('20');
      expect(url.searchParams.get('state')).toBe('pending');
      expect(url.searchParams.get('cursor')).toBe('signed/+cursor==');
      return denied
        ? Response.json({ code: 'forbidden' }, { status: 403 })
        : Response.json({ verificationRequests: [request], next: 'next/+signed==' });
    }
    if (url.pathname === '/v1/accounts')
      return Response.json({
        accounts: [{ id: accountId, displayName: 'Mira', handle: 'mira', state: 'active' }],
        next: null,
      });
    if (url.pathname === `/v1/subjects/${subjectId}`)
      return Response.json({ subject: { id: subjectId, labels: { en: 'Mira' } } });
    throw new Error(`Unexpected read: ${url.pathname}`);
  });
  const page = await readPending(client, 'Bearer current-reviewer', 'signed/+cursor==');
  expect(page).toMatchObject({
    state: 'ready',
    value: { next: 'next/+signed==', requests: [{ request, account: { name: 'Mira' }, subject: { name: 'Mira' } }] },
  });
  expect(calls.every((call) => call.headers.get('authorization') === 'Bearer current-reviewer')).toBe(true);
  calls.length = 0;
  denied = true;
  expect(await readPending(client, 'Bearer revoked-reviewer', 'signed/+cursor==')).toEqual({ state: 'denied' });
  expect(calls.map((call) => new URL(call.url).pathname)).toEqual(['/v1/verification-requests']);
});

test('unavailable and unopened verification are distinct from an actually empty page', async () => {
  for (const [status, code, state] of [
    [503, 'partition_unavailable', 'unavailable'],
    [403, 'platform_closed', 'preparing'],
    [400, 'invalid_cursor', 'invalid'],
  ] as const) {
    const client = clientFor(() => Response.json({ code }, { status }));
    expect(await readPending(client, 'Bearer session')).toEqual({ state });
  }
  const client = clientFor(() => Response.json({ verificationRequests: [], next: null }));
  expect(await readPending(client, 'Bearer session')).toEqual({ state: 'ready', value: { requests: [], next: null } });
});

test('Settings discards a catalogue name returned for a different subject', async () => {
  const client = clientFor(() =>
    Response.json({ subject: { id: '0192f3a0-6c1e-7b2a-9d4e-000200000002', labels: { en: 'Another person' } } }),
  );
  expect(await readVerificationTitle(client, subjectId, 'Bearer applicant', ['en'])).toBeNull();
});

test('approval never proves publication; status uses the current public contract and keeps denied evidence concealed', async () => {
  let publicState: 'unknown' | 'unverified' | 'verified' = 'unknown';
  let privateDenied = false;
  let publicHandle = 'mira';
  const publicCredentials: (string | null)[] = [];
  const subjects: string[] = [];
  const client = clientFor((incoming) => {
    const url = new URL(incoming.url);
    if (url.pathname === `/v1/subjects/${subjectId}`) {
      subjects.push(subjectId);
      return Response.json({ subject: { id: subjectId, labels: { en: 'Mira' } } });
    }
    if (url.pathname.endsWith('/verification'))
      return privateDenied
        ? Response.json({ code: 'forbidden', verificationRequest: request }, { status: 403 })
        : Response.json({ verificationRequest: { ...request, state: 'approved' }, viewerActions: [] });
    if (url.pathname === '/v1/openapi.json') return Response.json({ paths: {} });
    if (url.pathname === '/v1/accounts') {
      const byHandle = url.searchParams.has('handle');
      if (byHandle) publicCredentials.push(incoming.headers.get('authorization'));
      const identity = {
        id: accountId,
        handle: byHandle ? publicHandle : 'mira',
        displayName: 'Mira',
        state: 'active',
      };
      return Response.json({
        accounts: [
          {
            ...identity,
            ...(url.searchParams.has('handle') && publicState !== 'unknown'
              ? {
                  verified: publicState === 'verified',
                  subject: { id: subjectId, label: 'Mira', type: 'schema:Person' },
                }
              : {}),
          },
        ],
        next: null,
      });
    }
    throw new Error(`Unexpected read: ${url.pathname}`);
  });
  expect((await readAccount(client, 'Bearer owner', accountId)).publication).toEqual({ state: 'unavailable' });
  publicState = 'unverified';
  const pending = await readAccount(client, 'Bearer owner', accountId);
  expect(pending.latest).toMatchObject({ state: 'ready', value: { state: 'approved' } });
  expect(pending.publication).toEqual({ state: 'unverified' });
  expect(pending.requestedLabel).toBe('Mira');
  publicState = 'verified';
  publicHandle = 'renamed';
  expect((await readAccount(client, 'Bearer owner', accountId)).publication).toEqual({ state: 'unavailable' });
  publicHandle = 'mira';
  subjects.length = 0;
  privateDenied = true;
  const current = await readAccount(client, 'Bearer other', accountId);
  expect(current.latest).toEqual({ state: 'denied' });
  expect(subjects).toHaveLength(0);
  expect(current.publication).toMatchObject({ state: 'verified', subject: { id: subjectId } });
  expect(current.reviewer).toBe(false);
  expect(publicCredentials).toEqual([null, null, null, null]);
});

test('a response loss and tab reload resume the exact original decision and key, even after the request leaves the pending page', async () => {
  const operation: Operation = {
    action: 'approve',
    targetId: requestId,
    reason: 'Official challenge independently checked.',
    key: crypto.randomUUID(),
  };
  const calls: { path: string; body: unknown; key: string | null; authorization: string | null }[] = [];
  const client = clientFor(async (incoming) => {
    calls.push({
      path: new URL(incoming.url).pathname,
      body: await incoming.json(),
      key: incoming.headers.get('idempotency-key'),
      authorization: incoming.headers.get('authorization'),
    });
    if (calls.length === 1) throw new TypeError('Response lost after native commit');
    return Response.json({ verificationRequest: { ...request, state: 'approving' } });
  });
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  saveAttempt(storage, 'viewer:review', operation);
  expect(await performOperation(client, 'Bearer current', operation)).toEqual({ state: 'uncertain' });
  const resumed = readAttempt(storage, 'viewer:review')!;
  expect(resumed).toEqual(operation);
  expect(await performOperation(client, 'Bearer refreshed-session', resumed)).toMatchObject({
    state: 'accepted',
    request: { state: 'approving' },
  });
  expect(calls[1]).toEqual({ ...calls[0], authorization: 'Bearer refreshed-session' });
  expect(calls[0]).toMatchObject({
    path: `/v1/verification-requests/${requestId}:approve`,
    body: { reason: operation.reason },
    key: JSON.stringify(operation.key),
    authorization: 'Bearer current',
  });
});

test('all remaining operations use the declared account/request methods with no replacement publication callback', async () => {
  const paths: string[] = [];
  const client = clientFor(async (incoming) => {
    const path = new URL(incoming.url).pathname;
    paths.push(path);
    const input = await incoming.json();
    if (path.endsWith(':reject')) return Response.json({ verificationRequest: { ...request, state: 'rejected' } });
    if (path.endsWith(':withdrawVerification')) {
      expect(input).toEqual({ requestId });
      return Response.json({ verificationRequest: { ...request, state: 'withdrawn' } });
    }
    return Response.json({ reversal: { kind: path.endsWith(':revokeVerification') ? 'revoked' : 'released' } });
  });
  for (const action of ['reject', 'withdraw', 'release', 'revoke'] as const) {
    const result = await performOperation(client, 'Bearer current', {
      action,
      targetId: action === 'reject' ? requestId : accountId,
      ...(action === 'withdraw' ? { requestId } : {}),
      reason: action === 'reject' || action === 'revoke' ? 'Confirmed loss of representation.' : '',
      key: crypto.randomUUID(),
    });
    expect(result.state).toBe('accepted');
  }
  expect(paths).toEqual([
    `/v1/verification-requests/${requestId}:reject`,
    `/v1/accounts/${accountId}:withdrawVerification`,
    `/v1/accounts/${accountId}:releaseVerification`,
    `/v1/accounts/${accountId}:revokeVerification`,
  ]);
  const operation = { action: 'release', targetId: accountId, reason: '', key: crypto.randomUUID() };
  expect(validOperation({ ...operation, approved: true })).toBe(false);
  expect(validOperation({ ...operation, reason: 'unexpected' })).toBe(false);
  expect(validOperation({ ...operation, key: 'not-a-key' })).toBe(false);
});

test('an applicant reads current status, keeps original operands through uncertainty, and withdraws only the current native request', async () => {
  let now = Date.parse('2026-10-31T00:00:00Z');
  const clock = spyOn(Date, 'now').mockImplementation(() => now);
  const draft = {
    subject: subjectId,
    statement: request.statement,
    links: request.links.map((link) => ({ ...link })),
  };
  const pendingAdvice = [{ action: 'account:update', operations: ['account.withdraw_verification'] }];
  const requestAdvice = [{ action: 'account:update', operations: ['account.request_verification'] }];
  const calls: string[] = [];
  let reads = 0;
  const client = clientFor((incoming) => {
    const url = new URL(incoming.url);
    calls.push(`${incoming.method} ${url.pathname}`);
    if (url.pathname === `/v1/accounts/${accountId}/verification`) {
      reads++;
      if (reads === 1) return Response.json({ verificationRequest: null, viewerActions: requestAdvice });
      if (reads === 2)
        return Response.json(
          { detail: 'Current status unavailable', code: 'overloaded', retryable: true, request_id: 'status-1' },
          { status: 503, headers: { 'Retry-After': '5' } },
        );
      if (reads === 3) return Response.json({ verificationRequest: request, viewerActions: pendingAdvice });
      return Response.json({
        verificationRequest: { ...request, state: 'withdrawn' },
        viewerActions: requestAdvice,
      });
    }
    if (url.pathname === `/v1/accounts/${accountId}:requestVerification`)
      return Response.json({ verificationRequest: request }, { status: 201 });
    if (url.pathname === `/v1/accounts/${accountId}:withdrawVerification`)
      return Response.json({ verificationRequest: { ...request, state: 'withdrawn' } });
    throw new Error(`Unexpected applicant path: ${url.pathname}`);
  });
  const sent: unknown[] = [];
  const controller = new VerificationRecovery(
    accountId,
    {
      read: async (currentAccountId) => ({
        accountId: currentAccountId,
        ...(await readVerification(client, currentAccountId, 'Bearer applicant')),
        subjectTitle: 'Mira',
      }),
      request: async (currentAccountId, input) => {
        sent.push(input);
        return requestVerification(client, currentAccountId, 'Bearer applicant', input);
      },
      withdraw: async (currentAccountId, input) =>
        withdrawVerification(client, currentAccountId, 'Bearer applicant', input.idempotencyKey, input.requestId),
    },
    settingsAmbient,
  );
  try {
    await controller.reload();
    expect(canRequestVerification(controller.snapshot().current)).toBe(true);
    await controller.submit(draft);
    const original = controller.snapshot().attempt;
    expect(controller.snapshot()).toMatchObject({
      phase: 'uncertain',
      readStatus: 'error',
      attempt: { receipt: request, input: original?.input },
      failure: { status: 503, code: 'overloaded', retryable: true, requestId: 'status-1', retryAfter: '5' },
    });
    expect(canRetryVerification(controller.snapshot().attempt, controller.snapshot().current)).toBe(false);
    draft.statement = 'Later draft';
    await controller.retry();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toBe(original?.input);
    expect(JSON.stringify(original?.input)).toContain(request.statement);
    now += 5000;
    await controller.reload();
    expect(controller.snapshot()).toMatchObject({
      phase: 'review',
      attempt: null,
      current: { verificationRequest: request },
    });
    expect(canWithdrawVerification(controller.snapshot().current)).toBe(true);
    const confirmation = verificationWithdrawalObservation(controller.snapshot().current);
    await controller.withdraw(false);
    expect(controller.snapshot().attempt).toBeNull();
    await controller.withdraw(true);
    expect(controller.snapshot().current?.verificationRequest?.state).toBe('withdrawn');
    expect(verificationWithdrawalObservation(controller.snapshot().current)).not.toBe(confirmation);
    expect(calls).toEqual([
      `GET /v1/accounts/${accountId}/verification`,
      `POST /v1/accounts/${accountId}:requestVerification`,
      `GET /v1/accounts/${accountId}/verification`,
      `GET /v1/accounts/${accountId}/verification`,
      `POST /v1/accounts/${accountId}:withdrawVerification`,
      `GET /v1/accounts/${accountId}/verification`,
    ]);
  } finally {
    clock.mockRestore();
    controller.deactivate();
  }
});

test('signed-in safety destinations, admitted subject request, revisit, withdraw and return stay under one viewer', async () => {
  let now = Date.parse('2026-10-31T00:00:00Z');
  const clock = spyOn(Date, 'now').mockImplementation(() => now);
  const issuer = 'https://auth.example.test';
  const pendingAdvice = [{ action: 'account:update', operations: ['account.withdraw_verification'] }];
  const requestAdvice = [{ action: 'account:update', operations: ['account.request_verification'] }];
  const draft = {
    subject: subjectId,
    statement: request.statement,
    links: request.links.map((link) => ({ ...link })),
  };
  const calls: string[] = [];
  let statusReads = 0;
  let current: AgentVerificationRequest | null = null;
  const client = clientFor(async (incoming) => {
    const url = new URL(incoming.url);
    calls.push(`${incoming.method} ${url.pathname}`);
    if (url.pathname === `/v1/accounts/${accountId}/profile`)
      return Response.json(
        officialProfileRead({
          id: accountId,
          kind: 'actor',
          handle: 'mira',
          displayName: null,
          bio: null,
          links: [],
          avatar: null,
          publicViews: { posts: true, reviews: true, collections: true, realms: true },
        }),
      );
    if (url.pathname === '/v1/viewerActions') {
      expect(await incoming.json()).toEqual({ resources: [{ type: 'access.account', id: accountId }] });
      return Response.json({
        resources: [
          {
            type: 'access.account',
            id: accountId,
            viewerActions: [{ action: 'account:update', operations: ['account.update'] }],
          },
        ],
      });
    }
    if (url.pathname === `/v1/accounts/${accountId}/verification`) {
      statusReads++;
      if (statusReads === 2)
        return Response.json(
          { detail: 'Current status unavailable', code: 'overloaded', retryable: true, request_id: 'status-1' },
          { status: 503, headers: { 'Retry-After': '5' } },
        );
      return Response.json({
        verificationRequest: current,
        viewerActions: current?.state === 'pending' ? pendingAdvice : requestAdvice,
      });
    }
    if (url.pathname === `/v1/accounts/${accountId}:requestVerification`) {
      expect(await incoming.json()).toEqual(draft);
      current = request;
      return Response.json({ verificationRequest: request }, { status: 201 });
    }
    if (url.pathname === `/v1/accounts/${accountId}:withdrawVerification`) {
      expect(await incoming.json()).toEqual({ requestId });
      current = { ...request, state: 'withdrawn' };
      return Response.json({ verificationRequest: current });
    }
    if (url.pathname === `/v1/subjects/${subjectId}`)
      return Response.json({ subject: { id: subjectId, labels: { en: 'Mira', ja: 'ミラ' } } });
    throw new Error(`Unexpected safety path: ${url.pathname}`);
  });
  const destinations = await readAccountRenameContext(client, 'Bearer applicant', accountId);
  const links = accountSafetyLinks(securityHrefFromIssuer(issuer));
  expect(destinations).toEqual({ accountId, handle: 'mira', available: true });
  expect(accountRenameHref(links?.security ?? null)).toBe(`${issuer}/account/rename`);
  expect(links).toEqual({ security: `${issuer}/security`, deletion: `${issuer}/account/delete` });
  const sent: unknown[] = [];
  const controller = new VerificationRecovery(
    accountId,
    {
      read: async (currentAccountId) => {
        const status = await readVerification(client, currentAccountId, 'Bearer applicant');
        return {
          accountId: currentAccountId,
          ...status,
          subjectTitle: status.verificationRequest
            ? await readVerificationTitle(client, status.verificationRequest.catalogueSubjectId, 'Bearer applicant', [
                'en',
              ])
            : null,
        };
      },
      request: async (currentAccountId, input) => {
        sent.push(input);
        return requestVerification(client, currentAccountId, 'Bearer applicant', input);
      },
      withdraw: async (currentAccountId, input) =>
        withdrawVerification(client, currentAccountId, 'Bearer applicant', input.idempotencyKey, input.requestId),
    },
    settingsAmbient,
  );
  try {
    await controller.reload();
    expect(canRequestVerification(controller.snapshot().current)).toBe(true);
    expect(controller.snapshot().current?.verificationRequest).toBeNull();
    await controller.submit(draft);
    expect(controller.snapshot()).toMatchObject({
      phase: 'uncertain',
      readStatus: 'error',
      attempt: { receipt: request, input: sent[0] },
    });
    expect(canRetryVerification(controller.snapshot().attempt, controller.snapshot().current)).toBe(false);
    draft.statement = 'Later draft';
    await controller.retry();
    expect(sent).toHaveLength(1);
    now += 5000;
    await controller.reload();
    expect(controller.snapshot()).toMatchObject({
      phase: 'review',
      attempt: null,
      current: { verificationRequest: request, subjectTitle: 'Mira' },
    });
    expect(canWithdrawVerification(controller.snapshot().current)).toBe(true);
    const confirmation = verificationWithdrawalObservation(controller.snapshot().current);
    await controller.withdraw(true);
    expect(controller.snapshot().current?.verificationRequest?.state).toBe('withdrawn');
    expect(verificationWithdrawalObservation(controller.snapshot().current)).not.toBe(confirmation);
    expect(await readAccountRenameContext(client, 'Bearer applicant', accountId)).toEqual(destinations);
    expect(accountSafetyLinks(securityHrefFromIssuer(issuer))).toEqual(links);
    const retired = controller.snapshot();
    controller.deactivate();
    await controller.reload();
    await controller.withdraw(true);
    expect(controller.snapshot()).toBe(retired);
    expect(calls.filter((call) => call.endsWith('/verification') || call.includes('Verification')).length).toBe(6);
  } finally {
    clock.mockRestore();
    controller.deactivate();
  }
});
