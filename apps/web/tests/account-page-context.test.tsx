import { expect, test } from 'bun:test';
import { createKernelClient, type KernelClient } from '@rezics/client';
import {
  accountPageContextFromReads,
  accountOperationAllowed,
  loadAccountPageContext,
} from '../src/features/pages/account-read';
import { loadPublicAccountJourney, pageProfile } from '../src/accounts/public-profile/page-read';
import { privateFollowCountsHref } from '../src/library/private-follow-counts-link';
import { profilePage } from '../src/stories/account/profile/fixtures';

const accountId = '0192f3a0-6c1e-7b2a-8000-000000000011';
const operatorId = '0192f3a0-6c1e-7b2a-8000-000000000012';
const subjectId = '0192f3a0-6c1e-7b2a-8000-000000000013';
const publicBody = {
  accounts: [
    {
      id: accountId,
      kind: 'actor',
      state: 'active',
      handle: 'reader',
      operatorId,
      verified: false,
      subject: { id: subjectId, label: 'Native graph link', type: 'schema:Person' },
      privateEmail: 'private@example.test',
    },
  ],
};

test('personal context contains the matching public allowlist and only source-supplied viewer actions', () => {
  const context = accountPageContextFromReads(accountId, publicBody, {
    state: 'ready',
    actions: [{ action: 'account:update', operations: ['account.update'] }],
    securityHref: 'https://auth.test/security',
  });
  expect(context).toMatchObject({
    state: 'ready',
    viewerState: 'signed-in',
    profile: { id: accountId, operated: true, operatorId: null, subject: { id: subjectId }, verified: false },
    actions: [{ action: 'account:update', operations: ['account.update'] }],
  });
  expect(JSON.stringify(context)).not.toContain(operatorId);
  expect(JSON.stringify(context)).not.toContain('private@example.test');
  expect(accountOperationAllowed(context, 'account:update', 'account.update')).toBe(true);
  expect(accountOperationAllowed(context, 'account:update', 'account.set_preferences')).toBe(false);
});

test('anonymous context uses only the public reader; failed or contradictory advice stays unavailable', () => {
  expect(accountPageContextFromReads(accountId, publicBody, undefined)).toMatchObject({
    state: 'ready',
    viewerState: 'signed-out',
    actions: [],
    securityHref: null,
  });
  expect(accountPageContextFromReads(accountId, publicBody, { state: 'unavailable' })).toEqual({
    state: 'unavailable',
  });
  expect(accountPageContextFromReads(operatorId, publicBody, undefined)).toEqual({ state: 'unavailable' });
});

test('incoming Follow count navigation requires the exact current profile and native target admission', async () => {
  const authorization = 'Bearer current-viewer';
  const target = { targetType: 'subject', targetId: subjectId } as const;
  const incoming = `/v1/followCounts/subject/${subjectId}`;
  const nativeAccount = publicBody.accounts[0]!;
  for (const scenario of [
    'admitted',
    'denied',
    'wrong-target',
    'old-handle',
    'wrong-profile',
    'signed-out',
    'unconfigured',
  ] as const) {
    const calls: string[] = [];
    const client = createKernelClient('https://kernel.test', {
      fetch: async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        calls.push(`${url.pathname}${url.search}`);
        expect(init?.cache).toBe('no-store');
        expect(request.redirect).toBe('manual');
        if (url.pathname === '/v1/accounts') {
          expect(request.headers.has('authorization')).toBe(false);
          if (url.searchParams.has('ids')) {
            return Response.json({ accounts: [{ ...nativeAccount, subject: null }] });
          }
          if (scenario === 'old-handle')
            return Response.json({ accounts: [{ ...nativeAccount, handle: 'renamed', movedTo: 'renamed' }] });
          const profile = scenario === 'wrong-profile' ? { ...nativeAccount, id: operatorId } : nativeAccount;
          return Response.json({ accounts: [profile] });
        }
        expect(request.headers.get('authorization')).toBe(authorization);
        if (url.pathname === '/v1/viewerActions') {
          expect(await request.json()).toEqual({ resources: [{ type: 'access.account', id: accountId }] });
          return Response.json({ resources: [{ type: 'access.account', id: accountId, viewerActions: [] }] });
        }
        expect(url.pathname).toBe(incoming);
        if (scenario === 'denied') return Response.json({ code: 'not_found' }, { status: 404 });
        return Response.json({
          ...target,
          targetId: scenario === 'wrong-target' ? operatorId : subjectId,
          followerCount: 0,
        });
      },
    });
    const context = await loadAccountPageContext(
      client,
      accountId,
      scenario === 'signed-out' ? null : authorization,
      null,
      scenario !== 'unconfigured',
    );
    const expected = [`/v1/accounts?ids=${accountId}`];
    if (scenario !== 'signed-out') expected.push('/v1/viewerActions');
    if (scenario !== 'signed-out' && scenario !== 'unconfigured') expected.push('/v1/accounts?handle=reader');
    if (scenario === 'admitted' || scenario === 'denied' || scenario === 'wrong-target') expected.push(incoming);
    expect(calls).toEqual(expected);
    expect(context).toMatchObject({ state: 'ready', followCountsTarget: scenario === 'admitted' ? target : null });
    expect(context).not.toHaveProperty('followerCount');
    if (context.state === 'ready' && context.followCountsTarget)
      expect(privateFollowCountsHref(context.followCountsTarget, 'en')).toBe(
        `/en/library/follow-counts?targetType=subject&targetId=${subjectId}`,
      );
  }
});

test('an unreadable operator keeps the relationship label and omits its raw identifier from public page output', async () => {
  const page = profilePage({ profile: { automated: true, operatorId } });
  const client = {
    pages: { $read: { post: async () => ({ status: 200, data: { ...page, account: page.account!.id } }) } },
    accounts: { get: async () => ({ status: 404, error: { value: { code: 'not_found' } } }) },
  } as unknown as KernelClient;
  const result = await loadPublicAccountJourney(client, { handle: 'reader', locale: 'en' });
  if (result.kind !== 'page') throw new Error(`Expected page, received ${result.kind}`);
  expect(pageProfile(result.page)?.operated).toBe(true);
  expect(pageProfile(result.page)?.operatorId).toBeNull();
  expect(pageProfile(result.overview)?.operatorId).toBeNull();
  expect(JSON.stringify(result.page.reads)).not.toContain(operatorId);
  expect(JSON.stringify(result)).not.toContain(operatorId);
});
