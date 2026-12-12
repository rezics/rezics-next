import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { normalizeDocument, type DocumentSnapshot } from '@rezics/document';
import { readDocumentMentions, lookupAccountMention } from '../src/kernel/mentions.ts';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
function body(ids: string[]): DocumentSnapshot {
  return normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'blockquote',
          attrs: { id: 'q' },
          content: [
            {
              type: 'paragraph',
              attrs: { id: 'p' },
              content: ids.map((accountId) => ({ type: 'mention', attrs: { accountId } })),
            },
          ],
        },
      ],
    },
  });
}
test('revision documents batch the first 100 distinct accounts and skip empty reads', async () => {
  for (const size of [0, 1, 100, 120]) {
    const ids = Array.from({ length: size }, (_, i) => id(100 + i));
    const calls: URL[] = [];
    const client = createKernelClient('https://kernel.test', {
      fetch: async (input, init) => {
        const url = new URL(new Request(input, init).url);
        calls.push(url);
        return Response.json({
          accounts: (url.searchParams.get('ids')?.split(',') ?? []).map((accountId) => ({
            id: accountId,
            handle: `reader${accountId.slice(-3)}`,
            state: 'active',
          })),
        });
      },
    });
    const mentions = await readDocumentMentions(client, [body(ids)]);
    expect(calls.map((url) => url.pathname)).toEqual(size ? ['/v1/accounts'] : []);
    if (size) expect(calls[0]!.searchParams.get('ids')?.split(',')).toEqual(ids.slice(0, 100));
    expect(Object.keys(mentions)).toEqual(ids.slice(0, 100));
  }
});

test('document order, repeated ids, erased bodies, deleted accounts and optional read failures are handled', async () => {
  const calls: URL[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      calls.push(new URL(new Request(input, init).url));
      return Response.json({
        accounts: [
          { id: id(2), state: 'active', handle: 'renamed' },
          { id: id(3), state: 'deleted', handle: null },
          { id: id(4), state: 'active', handle: null },
          { id: id(99), state: 'active', handle: 'unrequested' },
        ],
      });
    },
  });
  expect(await readDocumentMentions(client, [body([id(2), id(3), id(2)]), null, body([id(4)])])).toEqual({
    [id(2)]: { handle: 'renamed' },
  });
  expect(calls[0]!.searchParams.get('ids')).toBe([id(2), id(3), id(4)].join(','));
  for (const fetch of [
    async () => new Response(null, { status: 503 }),
    async () => {
      throw new Error('offline');
    },
  ]) {
    expect(await readDocumentMentions(createKernelClient('https://kernel.test', { fetch }), [body([id(2)])])).toEqual(
      {},
    );
  }
});

test('composer lookup uses the exact active handle endpoint and forwards cancellation', async () => {
  for (const state of ['active', 'deleted', 'missing']) {
    const controller = new AbortController();
    let seen: Request | undefined;
    const client = createKernelClient('https://kernel.test', {
      fetch: async (input, init) => {
        seen = new Request(input, init);
        return Response.json({
          accounts: state === 'missing' ? [] : [{ id: id(2), handle: 'abcdefghij', displayName: '<b>Name</b>', state }],
        });
      },
    });
    const result = await lookupAccountMention(client, 'abcdefghij', controller.signal);
    expect(new URL(seen!.url).searchParams.get('handle')).toBe('abcdefghij');
    expect(seen!.method).toBe('GET');
    expect(result).toEqual(state === 'active' ? { accountId: id(2), handle: 'abcdefghij', name: '<b>Name</b>' } : null);
    controller.abort();
    expect(seen!.signal.aborted).toBe(true);
  }
});
