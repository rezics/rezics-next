import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { nativeMessagingPort } from '../src/messaging/native';

const accountId = 'cf6c5a95-7516-466a-9685-1b126a782ce5';
const credential = 'Bearer signed-in-viewer';

function recipientLookup(admitted: string[]) {
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    headers: { authorization: credential },
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      switch (new URL(request.url).pathname) {
        case '/v1/platform/exposure':
          return Response.json({ admitted });
        case '/v1/accounts':
          return Response.json({
            accounts: [{ id: accountId, state: 'active', kind: 'actor', handle: 'reader', displayName: 'Reader' }],
          });
        default:
          throw new Error(`Unexpected recipient lookup request: ${request.url}`);
      }
    }) as typeof fetch,
  });
  return { port: nativeMessagingPort(client), requests };
}

test('recipient lookup stops before public identity when the current viewer lacks the Messaging grant', async () => {
  const { port, requests } = recipientLookup(['collections']);

  expect(await port.recipient({ accountId }, new AbortController().signal)).toEqual({ kind: 'closed' });
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual(['/v1/platform/exposure']);
  expect(requests[0]?.headers.get('authorization')).toBe(credential);
});

test('recipient lookup reads public identity after native Messaging admission', async () => {
  const { port, requests } = recipientLookup(['messaging']);

  expect(await port.recipient({ accountId }, new AbortController().signal)).toEqual({
    kind: 'ready',
    data: { accountId, name: 'Reader', handle: 'reader' },
  });
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual(['/v1/platform/exposure', '/v1/accounts']);
  expect(new URL(requests[1]!.url).searchParams.get('ids')).toBe(accountId);
});

test('recipient lookup does not substitute a different handle from an account result', async () => {
  const { port } = recipientLookup(['messaging']);
  expect(await port.recipient({ handle: 'other-reader' }, new AbortController().signal)).toEqual({ kind: 'denied' });
});

test('the directory exposes bounded open previews and omits request, invitation and closed text', async () => {
  const base = {
    kind: 'direct',
    state: 'open',
    membership: 'active',
    membershipId: 'membership',
    peer: { accountId, displayName: 'A reader', handle: 'reader' },
    title: null,
    ownerAccountId: null,
    unreadCount: 1,
    readThroughMessageId: null,
    updatedAt: '2026-12-01T11:00:00Z',
    latestMessage: { body: 'private text' },
  };
  const items = [
    { ...base, id: 'open', latestMessage: { body: '🌙'.repeat(125) } },
    { ...base, id: 'erased', peer: null, latestMessage: { body: null } },
    { ...base, id: 'request', state: 'pending' },
    { ...base, id: 'incoming', state: 'pending', membership: 'invited' },
    { ...base, id: 'invited', peer: null, kind: 'group', title: 'A group', membership: 'invited' },
    { ...base, id: 'closed', state: 'closed' },
  ];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async () => Response.json({ items, viewerAccountId: accountId, nextCursor: null })) as typeof fetch,
  });
  const result = await nativeMessagingPort(client).list(null, new AbortController().signal);
  if (result.kind !== 'ready') throw new Error('Directory unavailable');
  expect(result.data.items.map((item) => item.peerHandle)).toEqual([
    'reader',
    undefined,
    'reader',
    'reader',
    undefined,
    'reader',
  ]);
  expect(result.data.items.map((item) => item.preview)).toEqual([
    '🌙'.repeat(120),
    null,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  expect(JSON.stringify(result)).not.toContain('private text');
});

test('checking a direct destination returns its action without preview text or identity data', async () => {
  const client = createKernelClient('https://kernel.test', {
    fetch: (async () =>
      Response.json({
        kind: 'direct',
        id: 'received',
        membership: 'invited',
        state: 'pending',
        members: [{ accountId, handle: 'reader', displayName: 'Reader' }],
        latestMessage: { body: 'Private request' },
      })) as typeof fetch,
  });
  expect(await nativeMessagingPort(client).direct(accountId, new AbortController().signal)).toEqual({
    kind: 'ready',
    data: { id: 'received', membership: 'invited', canSend: false },
  });
});
