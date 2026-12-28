import { expect, test } from 'bun:test';
import { AgentError } from '@rezics/client/agent';
import { readAudiobookshelf, validateAudiobookshelfBinding } from '../src/agent/audiobookshelf.ts';

const binding = { origin: 'https://reader.test', userId: 'reader-7', libraryItemId: 'li_8' };
const media = {
  libraryItemId: binding.libraryItemId,
  episodeId: null,
  currentTime: 221.9,
  duration: 800,
  progress: 0.277375,
  lastUpdate: 1704067200000,
};
const me = () => Response.json({ id: binding.userId, token: 'private', bookmarks: [{ title: 'private' }] });

function host(...replies: Response[]) {
  const requests: Request[] = [];
  const transport = (async (input, init) => {
    requests.push(new Request(input, init));
    const reply = replies.shift();
    if (!reply) throw new Error('private transport detail');
    return reply;
  }) as typeof fetch;
  return { requests, transport };
}

test('a pending read stays on the captured server, account and book and returns only the selected position', async () => {
  const selected = { ...binding };
  const { requests, transport } = host(me(), Response.json({ ...media, token: 'private' }));
  const read = readAudiobookshelf(selected, 'test-only', new AbortController().signal, transport);
  Object.assign(selected, { origin: 'https://other.test', userId: 'other', libraryItemId: 'other' });
  expect(await read).toEqual({
    position: {
      source: 'Audiobookshelf',
      reference: binding.libraryItemId,
      second: '221',
      percent: '27.74',
      updatedAt: '2024-01-01T00:00:00.000Z',
    },
    updatedAt: media.lastUpdate,
  });
  expect(requests.map((request) => request.url)).toEqual([
    'https://reader.test/api/me',
    'https://reader.test/api/me/progress/li_8',
  ]);
  for (const request of requests) {
    expect(request.method).toBe('GET');
    expect(request.headers.get('authorization')).toBe('Bearer test-only');
    expect(request.credentials).toBe('omit');
    expect(request.redirect).toBe('error');
  }
});

test('only canonical origins and single bounded ID segments admit a bearer request', async () => {
  for (const origin of ['http://localhost:13378', 'http://127.0.0.1', 'http://[::1]:13378'])
    expect(validateAudiobookshelfBinding({ ...binding, origin })).toBe(true);
  const { requests, transport } = host();
  const signal = new AbortController().signal;
  for (const invalid of [
    { origin: 'http://reader.test' },
    { origin: 'https://reader.test/' },
    { origin: 'https://reader.test:443' },
    { origin: 'https://reader.test?next' },
    { origin: 'https://private@reader.test' },
    { userId: 'a'.repeat(129) },
    { libraryItemId: 'li_8/episode' },
    { libraryItemId: '%2F' },
  ]) {
    const selected = { ...binding, ...invalid };
    expect(validateAudiobookshelfBinding(selected)).toBe(false);
    await expect(readAudiobookshelf(selected, 'test-only', signal, transport)).rejects.toThrow(AgentError);
  }
  await expect(readAudiobookshelf(binding, 'bad\nheader', signal, transport)).rejects.toThrow(AgentError);
  expect(requests).toHaveLength(0);
});

test('account mismatch, redirects and oversized streamed replies stop before the item request', async () => {
  let cancelled = false;
  const oversized = new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(4 * 1024 * 1024).fill(32));
        controller.enqueue(new TextEncoder().encode(JSON.stringify({ id: binding.userId })));
      },
      cancel() {
        cancelled = true;
      },
    }),
  );
  for (const reply of [Response.json({ id: 'other' }), Response.redirect('https://other.test'), oversized]) {
    const { requests, transport } = host(reply, Response.json(media));
    await expect(readAudiobookshelf(binding, 'test-only', new AbortController().signal, transport)).rejects.toThrow(
      AgentError,
    );
    expect(requests).toHaveLength(1);
  }
  expect(cancelled).toBe(true);
});

test('incorrect items, episodes, missing source time and transport errors never disclose private details or retry', async () => {
  for (const reply of [
    Response.json({ ...media, libraryItemId: 'other' }),
    Response.json({ ...media, episodeId: 'ep_1' }),
    Response.json({ ...media, lastUpdate: 0 }),
    Response.json({ ...media, private: 'x'.repeat(64 * 1024) }),
    new Response('private response', { status: 401 }),
    undefined,
  ]) {
    const { requests, transport } = host(me(), ...(reply ? [reply] : []));
    const error = await readAudiobookshelf(binding, 'test-only', new AbortController().signal, transport).catch(
      (error: unknown) => error,
    );
    expect(error).toBeInstanceOf(AgentError);
    expect((error as AgentError).cause).toBeUndefined();
    expect(JSON.stringify(error)).not.toContain('private');
    expect(requests).toHaveLength(2);
  }
});

test('revocation during the account read suppresses the progress request', async () => {
  const controller = new AbortController();
  const { requests, transport } = host(me(), Response.json(media));
  const read = readAudiobookshelf(binding, 'test-only', controller.signal, transport);
  controller.abort(new Error('private reason'));
  await expect(read).rejects.toThrow(AgentError);
  expect(requests).toHaveLength(1);
});
