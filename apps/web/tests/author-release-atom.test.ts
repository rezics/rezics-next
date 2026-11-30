import { createKernelClient } from '@rezics/client';
import { expect, test } from 'bun:test';
import { authorReleaseAtomId, authorReleaseFeedResponse } from '../src/syndication/author-releases.server.ts';

const origin = 'https://rezics.example';
const author = '019b0000-0000-7000-8000-000000000001';
const catalogue = '019b0000-0000-7001-8000-000000000002';
const release = '019b0000-0000-7002-8000-000000000003';
const path = `/feeds/authors/${author}/releases.atom`;
const publishedAt = '2026-11-29T00:04:00.012345Z';
const opening = {
  id: catalogue,
  authorId: author,
  availability: 'available',
  visibility: 'published',
  body: { text: 'Opening body outside the Atom projection' },
};
const discussion = {
  authorId: author,
  kind: 'discussion',
  availability: 'available',
  visibility: 'published',
  firstPost: opening,
};
const authorWindow = (threads: unknown[]) => Response.json({ threads, next: 'opaque' });
const hosted = (current: boolean) =>
  Response.json(
    {
      catalogueId: catalogue,
      revisionId: release,
      kind: 'publication',
      sourceRevisionId: null,
      title: 'Book & <guide>',
    },
    { headers: current ? { 'rezics-release-published-at': publishedAt } : {} },
  );

function feed(read: (url: URL) => Response, request = new Request(`${origin}${path}`)) {
  const reads: { request: Request; init?: RequestInit }[] = [];
  const response = authorReleaseFeedResponse(request, author, origin, 'en', () =>
    createKernelClient('https://kernel.example', {
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        reads.push({ request, ...(init ? { init } : {}) });
        return read(new URL(request.url));
      }) as typeof fetch,
    }),
  );
  return { response, reads };
}

test('author Atom is anonymous and emits only the current admitted exact release', async () => {
  const request = new Request(`https://incoming.invalid${path}?limit=1000`, {
    headers: { authorization: 'Bearer reader', cookie: 'private=cookie', 'rezics-session-token': 'private-session' },
  });
  const read = (url: URL) =>
    url.pathname.endsWith('/threads')
      ? authorWindow([discussion, { ...discussion, visibility: 'protected' }])
      : hosted(true);
  const first = feed(read, request);
  const response = await first.response;
  const xml = await response.text();
  expect(authorReleaseAtomId(path)).toBe(author);
  expect(authorReleaseAtomId(`/en${path}`)).toBeUndefined();
  expect(response.headers.get('content-type')).toBe('application/atom+xml; charset=utf-8');
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(xml).toContain(`href="${origin}${path}"`);
  expect(xml).toContain(`href="${origin}/en/books/${catalogue}/read?release=${release}&amp;view=contents"`);
  expect(xml).toContain(`<title>Book &amp; &lt;guide&gt;</title><updated>${publishedAt}</updated>`);
  expect(xml).not.toContain(opening.body.text);
  expect(xml).not.toContain('incoming.invalid');
  expect(await (await feed(read).response).text()).toBe(xml);
  expect(xml.match(/<entry>/g)).toHaveLength(1);
  expect(xml).toContain(`<id>urn:uuid:${release}</id>`);
  expect(first.reads.map(({ request }) => request.url)).toEqual([
    `https://kernel.example/v1/accounts/${author}/threads?kind=discussion&limit=5`,
    `https://kernel.example/v1/hostedCatalogues/${catalogue}?kind=publication&includeTitle=1`,
    `https://kernel.example/v1/accounts/${author}/threads?kind=discussion&limit=5`,
  ]);
  expect(first.reads[1]?.request.headers.get('rezics-release-author')).toBe(author);
  for (const { request, init } of first.reads) {
    expect(init?.credentials).toBe('omit');
    expect(request.headers.has('authorization')).toBe(false);
    expect(request.headers.has('cookie')).toBe(false);
    expect(request.headers.has('rezics-session-token')).toBe(false);
  }
});

test('author Atom withholds withdrawn releases and an author window concealed during assembly', async () => {
  const withdrawn = feed((url) => (url.pathname.endsWith('/threads') ? authorWindow([discussion]) : hosted(false)));
  expect(await (await withdrawn.response).text()).not.toContain('<entry>');
  expect(withdrawn.reads).toHaveLength(2);

  let windows = 0;
  const concealed = feed((url) =>
    url.pathname.endsWith('/threads') ? authorWindow(++windows === 1 ? [discussion] : []) : hosted(true),
  );
  expect(await (await concealed.response).text()).not.toContain('<entry>');
  expect(concealed.reads).toHaveLength(3);
});
