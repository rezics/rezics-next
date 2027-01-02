import type { PageQueryFor, PublishedSummary, PublisherPage } from './index.ts';

type BlogFeed = {
  format: 'rss' | 'atom';
  page: PublisherPage;
  items: readonly PublishedSummary[];
  siteUrl: string;
  selfUrl?: string;
  nextUrl?: string;
  articleUrl?: (article: PublishedSummary) => string;
};

// Each request reads one bounded public window, including empty windows with later matches.
export function blogFeedQuery(pageId: string, params: URLSearchParams, limit: number): PageQueryFor<'entries'> | null {
  const cursors = params.getAll('cursor');
  const cursor = cursors[0];
  if (cursors.length > 1 || (cursor !== undefined && (!cursor.trim() || cursor.length > 4096))) return null;
  return { op: 'entries', pageId, kind: 'article', limit: String(limit), export: 'yes', ...(cursor && { cursor }) };
}

export function renderBlogFeedWindow(
  feed: Omit<BlogFeed, 'selfUrl' | 'nextUrl'>,
  cursor: string | undefined,
  next: string | null,
) {
  const url = feed.siteUrl.replace(/\/$/, '') + '/' + feed.format + '.xml';
  const address = (token: string) => url + '?' + new URLSearchParams({ cursor: token });
  return renderBlogFeed({
    ...feed,
    selfUrl: cursor ? address(cursor) : url,
    ...(next && { nextUrl: address(next) }),
  });
}

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
export function escapeFeedText(text: string) {
  return text
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>"']/g, (key) => entities[key]!);
}

/** Render one anonymous public window. Permanent entry IDs survive corrections and address changes. */
export function renderBlogFeed({ format, page, items, siteUrl, articleUrl, selfUrl, nextUrl }: BlogFeed) {
  if (page.visibility !== 'public' || !page.blogEnabled) throw new Error('Feed is unavailable');
  const home = siteUrl.replace(/\/$/, '');
  const xml = escapeFeedText;
  const atom = format === 'atom';
  function link(rel: 'self' | 'next', href: string) {
    return atom
      ? `<link rel="${rel}" href="${xml(href)}"/>`
      : `<atom:link href="${xml(href)}" rel="${rel}" type="application/rss+xml"/>`;
  }
  const links = link('self', selfUrl ?? `${home}/${format}.xml`) + (nextUrl ? link('next', nextUrl) : '');
  const entries = items.filter(
    (entry) => entry.pageId === page.id && entry.kind === 'article' && entry.visibility === 'public',
  );
  const updated = entries.reduce((latest, item) => Math.max(latest, Date.parse(item.updatedAt)), 0);
  const title = `<title>${xml(page.name)}</title>`;
  const body = entries
    .map((entry) => {
      const href = xml(articleUrl?.(entry) ?? `${home}/posts/${encodeURIComponent(entry.slug)}`);
      const id = `urn:uuid:${xml(entry.articleId)}`;
      const content = `<title>${xml(entry.title)}</title>`;
      const summary = xml(entry.summary);
      if (atom)
        return `<entry xml:lang="${xml(entry.language)}"><id>${id}</id>${content}<link href="${href}"/>
<published>${xml(entry.publishedAt)}</published><updated>${xml(entry.updatedAt)}</updated>
<author><name>${xml(entry.byline || page.name)}</name></author><summary>${summary}</summary></entry>`;
      return `<item><guid isPermaLink="false">${id}</guid>${content}<link>${href}</link>
<pubDate>${new Date(entry.publishedAt).toUTCString()}</pubDate><description>${summary}</description></item>`;
    })
    .join('\n');
  const declaration = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const language = xml(page.language);
  const description = xml(page.description || page.name);
  if (atom)
    return `${declaration}<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${language}">
<id>urn:uuid:${xml(page.id)}</id>${title}<subtitle>${description}</subtitle>
<link href="${xml(home)}"/>${links}
<updated>${new Date(updated).toISOString()}</updated><author><name>${xml(page.name)}</name></author>
${body}</feed>`;
  return `${declaration}<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
${title}<description>${description}</description><language>${language}</language><link>${xml(home)}</link>
${links}
${body}</channel></rss>`;
}
