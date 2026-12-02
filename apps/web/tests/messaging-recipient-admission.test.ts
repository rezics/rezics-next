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
