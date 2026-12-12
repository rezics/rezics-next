import { startDevServer } from './support/dev-server.ts';
import { afterAll, expect, test } from 'bun:test';
import { join } from 'node:path';
import { slug } from '@rezics/definitions/slug';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import type { ReadingPage } from '../src/threads/thread-page';
import realmRecording from '../src/kernel/recorded/board-realm-realm.json';
import recording from '../src/kernel/recorded/thread.json';

const app = join(import.meta.dir, '..');
const { realm } = realmRecording;
const thread = structuredClone(recording.thread);
thread.title = 'Ｆlight notes: 星の王子さま!';
thread.subjectIds = [];
const author = { id: thread.authorId, displayName: 'Aviator', handle: 'aviator', state: 'active', avatar: null };
const opening = 'A careful reader follows the little prince across the stars. '.repeat(5).trim();
thread.firstPost.body.doc.content = [
  { type: 'paragraph', attrs: { id: 'opening' }, content: [{ type: 'text', text: opening }] },
] as never;
const reply = {
  ...thread.firstPost,
  id: 'reply-one',
  body: {
    ...thread.firstPost.body,
    doc: {
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: { id: 'reply' }, content: [{ type: 'text', text: 'A thoughtful reply.' }] },
      ],
    },
  },
};
const calls: string[] = [];
let erased = false;
const fake = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  fetch(request) {
    const url = new URL(request.url);
    calls.push(url.pathname + url.search);
    const path = url.pathname;
    const current = {
      ...thread,
      placeId: realm.realmId,
      title: erased ? null : thread.title,
      firstPost: erased ? { ...thread.firstPost, body: null, availability: 'erased' } : thread.firstPost,
      replyCount: 7,
    };
    if (path === `/v1/threads/${thread.id}`) return Response.json({ thread: current });
    if (path === `/v1/threads/${thread.id}/reading-page`) {
      const page = authoredReadingPage(
        current as ReadingPage['thread'],
        [reply] as ReadingPage['replies']['items'],
        [author],
      );
      page.query.cursor = url.searchParams.get('cursor');
      page.replies.next = page.query.cursor ? null : 'page-two';
      return Response.json(page);
    }
    if (path === `/v1/realms/${realm.realmId}`) return Response.json({ realm });
    return Response.json({ code: 'not_found' }, { status: 404 });
  },
});
let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: fake.url.origin,
      PUBLIC_ORIGIN: 'https://rezics.com',
      WEB_TEST_STATE_DIR: join(app, '../../.temp/thread-urls/state'),
      AUTH_ISSUER: '',
      WEBSITE_CLIENT_ID: '',
    },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}
afterAll(async () => {
  await server?.stop();
  await fake.stop(true);
});
async function read(path: string) {
  const base = await site();
  calls.length = 0;
  const response = await fetch(`${base}${path}`, { redirect: 'manual' });
  return { response, html: await response.text(), calls: [...calls] };
}
const canonical = `/en/threads/${thread.id}/${encodeURIComponent(slug(thread.title))}`;
const graphs = (html: string) =>
  [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].map((match) =>
    JSON.parse(match[1]!),
  );
const meta = (html: string, name: string) =>
  new RegExp(`<meta[^>]*(?:name|property)="${name}"[^>]*content="([^"]*)"`).exec(html)?.[1];

test('canonical, bare and outdated thread URLs preserve cursor and have bounded reads; inaccessible ids are 404', async () => {
  for (const locale of ['en', 'zh-Hans']) {
    const path = canonical.replace('/en/', `/${locale}/`);
    const page = await read(path);
    expect(page.response.status).toBe(200);
    expect(page.calls.filter((url) => url.startsWith('/v1/threads/') || url.startsWith('/v1/realms/'))).toEqual([
      `/v1/threads/${thread.id}/reading-page`,
      `/v1/realms/${realm.realmId}`,
    ]);
    for (const suffix of ['', '/outdated']) {
      const hop = await read(`/${locale}/threads/${thread.id}${suffix}?cursor=opaque%2Bcursor`);
      expect(hop.response.status).toBe(301);
      expect(hop.response.headers.get('location')).toBe(`${path}?cursor=opaque%2Bcursor`);
      expect(hop.calls).toEqual([`/v1/threads/${thread.id}`]);
    }
    for (const id of ['unknown', 'unreadable', 'removed'])
      expect((await read(`/${locale}/threads/${id}/anything`)).response.status).toBe(404);
  }
  erased = true;
  try {
    const hop = await read(`/en/threads/${thread.id}/old`);
    expect(hop.response.status).toBe(301);
    expect(hop.response.headers.get('location')).toBe(`/en/threads/${thread.id}/thread`);
    expect((await read(`/en/threads/${thread.id}/thread`)).response.status).toBe(200);
  } finally {
    erased = false;
  }
}, 300_000);

test('untitled threads retain a canonical URL', async () => {
  const { threadHref } = await import('../src/threads/thread-href');
  expect(threadHref(thread)).toBe(canonical.slice(3));
  expect(threadHref({ id: thread.id, title: null })).toBe(`/threads/${thread.id}/thread`);
});

test('thread head describes the opening, article card and one forum/breadcrumb graph using visible replies', async () => {
  const page = await read(canonical);
  expect(page.html).toContain(`${thread.title} – REZICS`);
  const description = meta(page.html, 'description')!;
  expect(description.length).toBeLessThanOrEqual(160);
  expect(description).toBe(opening.slice(0, 161).slice(0, opening.slice(0, 161).lastIndexOf(' ')));
  expect(meta(page.html, 'og:type')).toBe('article');
  expect(meta(page.html, 'og:image')).toBe('https://rezics.com/cards/default.png');
  const data = graphs(page.html);
  expect(data).toHaveLength(1);
  const posting = data[0]['@graph'].find((node: any) => node['@type'] === 'DiscussionForumPosting');
  expect(posting).toMatchObject({
    headline: thread.title,
    text: opening,
    author: { '@type': 'Person', name: 'Aviator', url: 'https://rezics.com/en/@aviator' },
    datePublished: thread.createdAt,
    url: `https://rezics.com${canonical}`,
    comment: [
      {
        '@type': 'Comment',
        text: 'A thoughtful reply.',
        datePublished: reply.createdAt,
        author: { '@type': 'Person', name: 'Aviator' },
      },
    ],
    interactionStatistic: {
      '@type': 'InteractionCounter',
      interactionType: 'https://schema.org/CommentAction',
      userInteractionCount: 7,
    },
  });
  expect(
    data[0]['@graph']
      .find((node: any) => node['@type'] === 'BreadcrumbList')
      .itemListElement.map((item: any) => item.name),
  ).toEqual([realm.title, thread.title]);
  expect(meta(page.html, 'robots')).toBeUndefined();
  expect(meta((await read(`${canonical}?cursor=page-two`)).html, 'robots')).toBe('noindex, follow');
});
