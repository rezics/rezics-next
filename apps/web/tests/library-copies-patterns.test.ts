import { expect, test } from 'bun:test';
import { routes, setCopiesStoryMode } from '../src/kernel/fake/copies-page-stories';

test('the Copies refusal fixture rejects creation with a validation problem', async () => {
  setCopiesStoryMode('refusal');
  try {
    const created = await routes
      .find((route) => route.method === 'POST' && route.path === '/v1/copies')
      ?.story?.({
        request: new Request('http://kernel.local/v1/copies', { method: 'POST' }),
        recordings: {},
        match: null,
      });
    expect(created).toEqual({
      status: 422,
      type: 'https://rezics.com/problems/invalid_request',
      code: 'invalid_request',
    });
  } finally {
    setCopiesStoryMode('many');
  }
});
