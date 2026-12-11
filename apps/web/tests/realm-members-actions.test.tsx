import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { boundedRealmMemberPage } from '../src/community/members/source';
import type { MemberRemovalIntent, MemberSelectionRead } from '../src/community/members/source';
import { RealmMembersVisit } from '../src/community/members/visit';
import { requestRealmMemberAddition } from '../src/community/realm-page-model';

test('the installed unavailable seam grants no enumeration, identity or command', async () => {
  expect(await boundedRealmMemberPage.readPage({ realmId: 'realm', cursor: null })).toEqual({ kind: 'unavailable' });
  expect(await boundedRealmMemberPage.readSelected({ realmId: 'realm', accountId: 'a', authority: 'g' })).toEqual({
    kind: 'unavailable',
  });
  expect(Object.keys(boundedRealmMemberPage).sort()).toEqual(['pageBound', 'readPage', 'readSelected']);
});

test('1/10/20 rows need one page request, no hydration and one explicit selected request', async () => {
  for (const count of [1, 10, 20]) {
    let pages = 0;
    let selections = 0;
    const visit = new RealmMembersVisit('realm', {
      pageBound: 20,
      readPage: async () => {
        pages++;
        return {
          kind: 'ready',
          page: {
            realm: { id: 'realm', label: 'Realm' },
            authority: 'grant',
            next: null,
            rows: Array.from({ length: count }, (_, index) => ({
              kind: 'disclosed',
              identity: { accountId: `${index}`, reference: `${index}`, label: 'Current private fallback' },
              membershipInterval: `interval-${index}`,
              membership: 'pending',
            })),
          },
        };
      },
      readSelected: async (address) => {
        selections++;
        return {
          kind: 'ready',
          ...address,
          identity: { accountId: address.accountId, reference: address.accountId, label: 'Current private fallback' },
          membershipInterval: address.membershipInterval ?? null,
          membershipEpisode: address.membershipInterval ?? `episode-${address.accountId}`,
          membership: 'pending',
          advice: { add: 'unavailable', ban: 'available', unban: 'unavailable' },
        };
      },
    });
    const stop = visit.connect();
    await Promise.resolve();
    expect([pages, selections]).toEqual([1, 0]);
    await visit.select(`${count - 1}`);
    expect([pages, selections]).toEqual([1, 1]);
    expect(visit.snapshot().selection?.read).toMatchObject({ membership: 'pending' });
    visit.closeSelection();
    expect([pages, selections]).toEqual([1, 1]);
    stop();
  }
});

test('sparse continuation and explicit failed-page retry preserve opaque cursor bytes', async () => {
  const addresses: unknown[] = [];
  const cursor = ' opaque/+==? &字 ';
  const visit = new RealmMembersVisit('realm', {
    pageBound: 20,
    readPage: async (address) => {
      addresses.push(address);
      return addresses.length === 2
        ? { kind: 'failed' }
        : {
            kind: 'ready',
            page: { realm: { id: 'realm', label: 'Realm' }, authority: 'grant', rows: [], next: cursor },
          };
    },
    readSelected: async () => {
      throw new Error('No hidden selected lookup');
    },
  });
  const stop = visit.connect();
  await Promise.resolve();
  await visit.more();
  expect(visit.snapshot().read.kind).toBe('failed');
  await visit.retryPage();
  expect(addresses).toEqual([
    { realmId: 'realm', cursor: null },
    { realmId: 'realm', cursor },
    { realmId: 'realm', cursor },
  ]);
  stop();
});

test('selected addition uses the native POST owner and treats only proven non-application as rejected', async () => {
  const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000201';
  const accountId = '0192f3a0-6c1e-7b2a-9d4e-000000000301';
  const idempotencyKey = '123e4567-e89b-42d3-a456-426614174000';
  const authorization = 'Bearer current-manager';
  const requests: Request[] = [];
  let outcome: 'accepted' | 'not-applied' | 'erased' | 'lost' = 'accepted';
  const client = createKernelClient('https://kernel.example.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      expect(new URL(request.url).pathname).toBe(`/v1/realms/${realmId}/members`);
      expect(request.method).toBe('POST');
      expect(request.headers.get('authorization')).toBe(authorization);
      expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
      expect(await request.json()).toEqual({ accountId });
      if (outcome === 'lost') throw new Error('Response lost after submission');
      if (outcome === 'accepted') return Response.json({ workflowId: 'native-add-workflow' }, { status: 202 });
      const body = {
        type: `https://rezics.com/problems/${outcome === 'erased' ? 'command_result_erased' : 'forbidden'}`,
        title: outcome === 'erased' ? 'Command Result Erased' : 'Forbidden',
        status: outcome === 'erased' ? 410 : 403,
        code: outcome === 'erased' ? 'command_result_erased' : 'forbidden',
        retryable: false,
        effect_status: outcome === 'erased' ? 'unknown' : 'not_applied',
        request_id: 'native-add-request',
      };
      return Response.json(body, { status: body.status });
    },
  });
  const issue = () =>
    requestRealmMemberAddition(
      client,
      new Request('https://site.example.test/action', { method: 'POST', headers: { authorization } }),
      {},
      { realmId, accountId, idempotencyKey },
    );

  expect(await issue()).toEqual({ kind: 'accepted', workflowId: 'native-add-workflow' });
  outcome = 'not-applied';
  expect(await issue()).toEqual({ kind: 'rejected' });
  outcome = 'erased';
  expect(await issue()).toEqual({ kind: 'unknown' });
  outcome = 'lost';
  expect(await issue()).toEqual({ kind: 'unknown' });
  expect(requests).toHaveLength(4);
});

test('removal replays the reviewed episode and keeps its receipt through exact status readback', async () => {
  const intent: MemberRemovalIntent = Object.freeze({
    realmId: 'realm',
    accountId: 'member',
    episode: 'exact-membership-episode',
    authority: 'manager-grant',
    idempotencyKey: 'command-key',
  });
  const { realmId, accountId, authority } = intent;
  const identity = { accountId, reference: 'member', label: 'Realm Member' };
  const selected = (episode: string): MemberSelectionRead => ({
    kind: 'ready',
    realmId,
    authority,
    identity,
    membership: 'current',
    membershipInterval: episode,
    membershipEpisode: episode,
    advice: { add: 'unavailable', ban: 'unavailable', unban: 'unavailable', remove: 'available' },
  });
  let pages = 0;
  let observation = selected(intent.episode);
  const selections: unknown[] = [];
  const commands: MemberRemovalIntent[] = [];
  const receipt = { realmId, accountId, episode: intent.episode, workflowId: 'stable-native-workflow' };
  const visit = new RealmMembersVisit(realmId, {
    pageBound: 20,
    readPage: async () => ({
      kind: 'ready',
      page: {
        realm: { id: realmId, label: 'Realm' },
        authority,
        rows:
          pages++ === 0
            ? [{ kind: 'disclosed', identity, membershipInterval: intent.episode, membership: 'current' }]
            : [],
        next: null,
      },
    }),
    readSelected: async (address) => {
      selections.push(address);
      return observation;
    },
    removeMember: async (command) => {
      commands.push(command);
      return commands.length === 1 ? { kind: 'unknown' } : { kind: 'accepted', receipt };
    },
  });
  const stop = visit.connect();
  await Promise.resolve();
  await visit.select(accountId);
  expect(await visit.submitRemoval({ ...intent, episode: 'wrong-episode' })).toBeNull();
  expect(await visit.submitRemoval(intent)).toEqual({ kind: 'unknown' });
  expect(await visit.submitRemoval(intent)).toEqual({ kind: 'accepted', receipt });
  expect(commands).toHaveLength(2);
  expect(commands[0]).toBe(commands[1]);
  expect(pages).toBe(2);
  expect(visit.snapshot()).toMatchObject({ selection: null, removal: { receipt, status: 'pending' } });

  await visit.checkRemoval();
  expect(visit.snapshot().removal).toMatchObject({ receipt, status: 'pending' });
  observation = { kind: 'failed' };
  await visit.checkRemoval();
  expect(visit.snapshot().removal).toMatchObject({ receipt, status: 'unavailable' });
  observation = selected('membership-after-rejoin');
  await visit.checkRemoval();
  expect(visit.snapshot().removal).toMatchObject({ receipt, status: 'ended' });
  expect(pages).toBe(3);
  expect(selections).toEqual([
    { realmId, accountId, authority, membershipInterval: intent.episode },
    ...Array.from({ length: 3 }, () => ({ realmId, accountId, authority })),
  ]);
  stop();
});

test('a new roster authority never proves a reviewed membership ended', async () => {
  const intent: MemberRemovalIntent = {
    realmId: 'realm',
    accountId: 'member',
    episode: 'old-epoch-episode',
    authority: 'old-manager-authority',
    idempotencyKey: 'command-key',
  };
  const { realmId, accountId, episode } = intent;
  const identity = { accountId, reference: 'member', label: 'Realm Member' };
  const receipt = { realmId, accountId, episode, workflowId: 'stable-native-workflow' };
  let accepted = false;
  let selectedReads = 0;
  const visit = new RealmMembersVisit(realmId, {
    pageBound: 20,
    readPage: async () => ({
      kind: 'ready',
      page: {
        realm: { id: realmId, label: 'Realm' },
        rows: [{ kind: 'disclosed', identity, membershipInterval: episode, membership: 'current' }],
        next: null,
        authority: accepted ? 'new-manager-authority' : intent.authority,
      },
    }),
    readSelected: async () => {
      selectedReads++;
      return {
        kind: 'ready',
        realmId,
        authority: accepted ? 'new-manager-authority' : intent.authority,
        identity,
        membership: 'current',
        membershipInterval: accepted ? 'new-epoch-episode' : episode,
        membershipEpisode: accepted ? 'new-epoch-episode' : episode,
        advice: { add: 'unavailable', ban: 'unavailable', unban: 'unavailable', remove: 'available' },
      };
    },
    removeMember: async () => {
      accepted = true;
      return { kind: 'accepted', receipt };
    },
  });
  const stop = visit.connect();
  await Promise.resolve();
  await visit.select(accountId);
  expect(await visit.submitRemoval(intent)).toEqual({ kind: 'accepted', receipt });
  await visit.checkRemoval();
  expect(visit.snapshot().removal).toMatchObject({ receipt, status: 'unavailable' });
  expect(selectedReads).toBe(1);
  stop();
});
