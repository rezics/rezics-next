import { createKernelClient } from '@rezics/client';
import { describe, expect, test } from 'bun:test';
import { boardAtomId, boardAtomResponse } from '../src/threads/board-atom.server.ts';
import { boardAtomLink } from '../src/threads/board-atom.ts';

const origin = 'https://rezics.example';
const boardId = '019b0000-0000-7000-8000-000000000001';
const otherBoardId = '019b0000-0000-7000-8000-000000000002';
const path = `/audiences/${boardId}/atom.xml`;
const board = {
  id: boardId,
  title: 'Fiction & Games',
  visibility: 'published',
  availability: 'available',
  createdAt: '2026-11-28T00:00:00.000Z',
};
const openingPost = {
  visibility: 'published',
  availability: 'available',
  body: { text: 'body outside the subscription projection' },
};

function thread(number: number, title: string, minute: number) {
  return {
    id: `019b0000-0000-7001-8000-${String(number).padStart(12, '0')}`,
    boardId,
    title,
    visibility: 'published',
    availability: 'available',
    createdAt: `2026-11-29T00:${String(minute).padStart(2, '0')}:00.000Z`,
    firstPost: openingPost,
  };
}

function feed(read: (url: URL) => Response, incoming = new Request(`${origin}${path}`)) {
  const reads: { request: Request; init?: RequestInit }[] = [];
  const client = () =>
    createKernelClient('https://kernel.example', {
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        reads.push({ request, ...(init ? { init } : {}) });
        return read(new URL(request.url));
      }) as typeof fetch,
    });
  return { response: boardAtomResponse(incoming, boardId, origin, 'en', client), reads };
}

function page(threads: unknown[] = [], pinnedThreads: unknown[] = []) {
  return Response.json({ threads, pinnedThreads, rankRefreshedAt: null, next: 'opaque-native-continuation' });
}

describe('public Board Atom', () => {
  test('advertises only an available public Board as an Atom alternate', () => {
    expect(boardAtomLink(board, origin)).toEqual({
      rel: 'alternate',
      type: 'application/atom+xml',
      href: `${origin}${path}`,
      title: board.title,
    });
    expect(boardAtomLink({ ...board, visibility: 'protected' }, origin)).toBeUndefined();
    expect(boardAtomLink({ ...board, availability: 'erased' }, origin)).toBeUndefined();
  });

  test('uses one exact anonymous newest page and publishes only current titles, links and times', async () => {
    const visible = thread(1, 'Fish & <chips>', 4);
    const newPin = thread(2, 'Newest pin', 5);
    const oldPin = thread(3, 'Old pin', 2);
    const incoming = new Request(`https://incoming.invalid${path}?cursor=foreign&limit=1000`, {
      headers: {
        authorization: 'Bearer viewer',
        cookie: 'rezics_session=viewer',
        'rezics-session-token': 'viewer-session',
      },
    });
    const { response, reads } = feed(
      (url) =>
        url.pathname.endsWith('/threads')
          ? page(
              [
                visible,
                { ...thread(4, 'Protected topic', 3), visibility: 'protected' },
                { ...thread(5, 'Other Board', 2), boardId: otherBoardId },
                { ...thread(6, 'Erased topic', 2), availability: 'erased' },
                {
                  ...thread(7, 'Erased opening', 2),
                  firstPost: { ...openingPost, availability: 'erased' },
                },
                {
                  ...thread(8, 'Protected opening', 2),
                  firstPost: { ...openingPost, visibility: 'protected' },
                },
              ],
              [oldPin, newPin, visible],
            )
          : Response.json({ board }),
      incoming,
    );
    const result = await response;
    const body = await result.text();
    expect(result.status).toBe(200);
    expect(result.headers.get('content-type')).toBe('application/atom+xml; charset=utf-8');
    expect(result.headers.get('cache-control')).toBe('no-store');
    expect(result.headers.get('set-cookie')).toBeNull();
    expect(reads.map(({ request }) => request.url)).toEqual([
      `https://kernel.example/v1/audiences/${boardId}`,
      `https://kernel.example/v1/audiences/${boardId}/threads?sort=newest&limit=20`,
    ]);
    for (const { request, init } of reads) {
      expect(init?.credentials).toBe('omit');
      expect(init?.cache).toBe('no-store');
      expect(request.headers.has('authorization')).toBe(false);
      expect(request.headers.has('cookie')).toBe(false);
      expect(request.headers.has('rezics-session-token')).toBe(false);
    }
    expect(body).toContain('<title>Fiction &amp; Games</title>');
    expect(body).toContain('<title>Fish &amp; &lt;chips&gt;</title><updated>2026-11-29T00:04:00.000Z</updated>');
    expect(body).toContain(`href="${origin}/en/threads/${visible.id}/fish-chips"`);
    expect(body).toContain(`href="${origin}${path}"`);
    expect(body).toContain(`<id>urn:uuid:${visible.id}</id>`);
    expect(body.indexOf('Newest pin')).toBeLessThan(body.indexOf('Fish &amp;'));
    expect(body.indexOf('Fish &amp;')).toBeLessThan(body.indexOf('Old pin'));
    expect(body.match(/<entry>/g)).toHaveLength(3);
    for (const withheld of [
      'body outside the subscription projection',
      'Protected topic',
      'Other Board',
      'Erased topic',
      'Erased opening',
      'Protected opening',
      'opaque-native-continuation',
      'incoming.invalid',
    ]) {
      expect(body).not.toContain(withheld);
    }
  });

  test('returns a neutral miss for absent, protected, foreign or newly concealed Boards', async () => {
    for (const unavailable of [
      () => new Response(null, { status: 404 }),
      () => Response.json({ board: { ...board, visibility: 'protected' } }),
      () => Response.json({ board: { ...board, availability: 'erased' } }),
      () => Response.json({ board: { ...board, id: otherBoardId } }),
    ]) {
      const { response, reads } = feed(unavailable);
      const result = await response;
      expect(result.status).toBe(404);
      expect(await result.text()).toBe('');
      expect(reads).toHaveLength(1);
    }
    const changed = feed((url) =>
      url.pathname.endsWith('/threads') ? new Response(null, { status: 404 }) : Response.json({ board }),
    );
    expect((await changed.response).status).toBe(404);
    expect(changed.reads).toHaveLength(2);
  });

  test('handles an empty page, HEAD and unsupported methods with the same route contract', async () => {
    expect(boardAtomId(path)).toBe(boardId);
    expect(boardAtomId(`/en${path}`)).toBeUndefined();
    expect(boardAtomId(`/audiences/${boardId}/moderation`)).toBeUndefined();
    const read = (url: URL) => (url.pathname.endsWith('/threads') ? page() : Response.json({ board }));
    const empty = await feed(read).response;
    expect(empty.status).toBe(200);
    const xml = await empty.text();
    expect(xml).toContain(`<updated>${board.createdAt}</updated>`);
    expect(xml).not.toContain('<entry>');

    const head = feed(read, new Request(`${origin}${path}`, { method: 'HEAD' }));
    const headResponse = await head.response;
    expect(headResponse.status).toBe(200);
    expect(headResponse.headers.get('content-type')).toBe(empty.headers.get('content-type'));
    expect(await headResponse.text()).toBe('');
    expect(head.reads).toHaveLength(2);

    const rejected = feed(read, new Request(`${origin}${path}`, { method: 'POST' }));
    const rejectedResponse = await rejected.response;
    expect(rejectedResponse.status).toBe(405);
    expect(rejectedResponse.headers.get('allow')).toBe('GET, HEAD');
    expect(rejected.reads).toHaveLength(0);
  });

  test('merges newly created pins inside the single twenty-entry bound', async () => {
    const ordinary = Array.from({ length: 20 }, (_, index) => thread(index + 1, `Topic ${index + 1}`, 40 - index));
    const newest = thread(21, 'Newest pin', 41);
    const old = thread(22, 'Earlier pin', 10);
    const { response, reads } = feed((url) =>
      url.pathname.endsWith('/threads') ? page(ordinary, [old, newest]) : Response.json({ board }),
    );
    const xml = await (await response).text();
    expect(reads).toHaveLength(2);
    expect(xml.match(/<entry>/g)).toHaveLength(20);
    expect(xml.indexOf('Newest pin')).toBeLessThan(xml.indexOf('<title>Topic 1</title>'));
    expect(xml).toContain('<title>Topic 19</title>');
    expect(xml).not.toContain('<title>Topic 20</title>');
    expect(xml).not.toContain('Earlier pin');
  });

  test('returns unavailable when the native thread read fails', async () => {
    const failed = feed((url) =>
      url.pathname.endsWith('/threads') ? new Response(null, { status: 503 }) : Response.json({ board }),
    );
    const result = await failed.response;
    expect(result.status).toBe(503);
    expect(result.headers.get('cache-control')).toBe('no-store');
    expect(await result.text()).toBe('');
  });
});
