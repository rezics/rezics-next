import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { blogImagePath, defaultBlogTheme, type PublisherPage, type PublishedSummary } from '@rezics/blog';
import { normalizeDocument, withDocumentIds } from '@rezics/document';
import { buildBlog, createBlogHandler, type BlogSource } from '../src/index.ts';

test('a sparse export preserves the previous site during withdrawal, then removes the page and search record', async () => {
  const page: PublisherPage = {
    id: crypto.randomUUID(),
    versionId: crypto.randomUUID(),
    name: 'Reading & writing',
    description: '',
    classification: { revision: 0, fields: [] },
    language: 'en',
    theme: defaultBlogTheme,
    visibility: 'public',
    blogEnabled: true,
    commentsEnabled: true,
  };
  const cover = blogImagePath(crypto.randomUUID());
  const photo = blogImagePath(crypto.randomUUID());
  const item: PublishedSummary = {
    articleId: crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
    pageId: page.id,
    slug: 'opening',
    language: 'fr',
    kind: 'article',
    title: 'First <chapter>',
    coverUrl: cover,
    summary: '',
    authorId: null,
    commentsEnabled: true,
    visibility: 'public',
    publishedAt: '2026-03-01T00:00:00.000Z',
    updatedAt: '2026-03-01T00:00:00.000Z',
    filing: { policyRevision: 0, choices: [] },
  };
  const body = normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: withDocumentIds({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'The book ends with </script>.' }] },
        { type: 'image', attrs: { src: photo, alt: 'Journey map' } },
        { type: 'image', attrs: { src: 'https://assets.example/chart.png', alt: 'Reading chart' } },
      ],
    }),
  });
  const article = { ...item, body, subjectIds: [], licence: 'CC0' };
  let state: 'visible' | 'withdrawing' | 'withdrawn' = 'visible';
  const source: BlogSource = {
    async entries(query) {
      const stamp = state === 'withdrawn' ? 'after' : 'before';
      const items = query.cursor && state !== 'withdrawn' ? [item] : [];
      return { op: 'entries', page, items, next: query.cursor ? null : 'after-gap', stamp };
    },
    async entry() {
      if (state === 'withdrawn') return null;
      if (state === 'withdrawing') state = 'withdrawn';
      return { op: 'entry', page, article, stamp: 'before' };
    },
  };
  const config = { siteUrl: 'https://press.example/notes', webUrl: 'https://web.example', pageId: page.id, source };
  // Feed readers must be able to cross the same gap before a static rebuild.
  const handler = createBlogHandler(config);
  const listing = await (await handler(new Request(config.siteUrl + '/'))).text();
  expect(listing).toContain('First &lt;chapter&gt;');
  expect(listing).not.toContain('cursor=after-gap');
  for (const format of ['atom', 'rss']) {
    const first = config.siteUrl + '/' + format + '.xml';
    const next = first + '?cursor=after-gap';
    const feed = await handler(new Request(first));
    const xml = await feed.text();
    expect(xml).toContain('rel="next"');
    expect(xml).toContain('href="' + next + '"');
    const older = await (await handler(new Request(next))).text();
    expect(older).toContain('First &lt;chapter&gt;');
    expect(older).toContain('href="' + next + '"');
    expect(older).not.toContain('rel="next"');
  }
  mkdirSync('.temp', { recursive: true });
  const output = mkdtempSync('.temp/blog-');
  const html = join(output, 'fr/posts/opening/index.html');
  const shard = join(output, 'search/0.json');
  const atom = () => readFileSync(join(output, 'atom.xml'), 'utf8');
  try {
    await buildBlog(config, output);
    const previous = readFileSync(html, 'utf8');
    expect(previous).toContain('https://web.example/fr/blogs/' + page.id + '/posts/opening#comment');
    expect(previous).not.toContain('with </script>');
    expect(previous).toContain('content="https://web.example' + cover + '"');
    expect(readFileSync(join(output, 'index.html'), 'utf8')).toContain('src="https://web.example' + cover + '"');
    expect(previous).toContain('src="https://web.example' + photo + '"');
    expect(previous).toContain('src="https://assets.example/chart.png"');
    expect(readFileSync(shard, 'utf8')).toContain('/notes/fr/posts/opening/');
    expect(atom()).toContain('First &lt;chapter&gt;');
    state = 'withdrawing';
    await expect(buildBlog(config, output)).rejects.toThrow('consistent snapshot');
    expect(readFileSync(html, 'utf8')).toBe(previous);
    await buildBlog(config, output);
    expect(existsSync(html)).toBe(false);
    expect(existsSync(shard)).toBe(false);
    expect(atom()).not.toContain('opening');
  } finally {
    rmSync(output, { force: true, recursive: true });
  }
});
