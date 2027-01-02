import { isArticleSlug, isBlogLanguage, type PageQueryFor } from '@rezics/blog';
import { blogFeedQuery, renderBlogFeedWindow } from '@rezics/blog/feeds';
import { BlogClientError } from '@rezics/client/blog';
import { readerScript } from './bundle.ts';
import { renderPage, styles } from './render.tsx';
import { selection } from './search.ts';
import { openSite, windowSize, type BlogConfig } from './source.ts';

const common = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

export function createBlogHandler(config: BlogConfig) {
  const site = openSite(config);
  const { root, pageId, source } = site;
  return async (request: Request): Promise<Response> => {
    const { method, signal } = request;
    const { pathname, searchParams } = new URL(request.url);
    function respond(body: string, type = 'text/html') {
      return new Response(method === 'HEAD' ? null : body, {
        headers: { ...common, 'content-type': type + '; charset=utf-8' },
      });
    }
    const unavailable = (status = 404) => new Response(null, { status, headers: common });
    if (method !== 'HEAD' && method !== 'GET') {
      return new Response(null, { status: 405, headers: { ...common, allow: 'GET, HEAD' } });
    }
    if (pathname === root.slice(0, -1))
      return new Response(null, { status: 308, headers: { ...common, location: root } });
    if (!pathname.startsWith(root)) return unavailable();
    const path = pathname.slice(root.length);
    try {
      if (path === 'styles.css') return respond(styles(site), 'text/css');
      if (path === 'reader.js') return respond(await readerScript(), 'text/javascript');
      const match = /^([^/]+)\/posts\/([^/]+)\/$/.exec(path);
      if (match) {
        const [, language, slug] = match;
        if (!isArticleSlug(slug) || !isBlogLanguage(language)) return unavailable();
        const data = await source.entry({ op: 'entry', pageId, slug }, signal);
        if (
          !data ||
          !site.visible(data.page, false) ||
          data.article.pageId !== pageId ||
          data.article.slug !== slug ||
          data.article.language !== language ||
          !['public', 'unlisted'].includes(data.article.visibility)
        )
          return unavailable();
        return respond(renderPage(site, data.page, path, data.article));
      }
      if (path === 'rss.xml' || path === 'atom.xml') {
        const query = blogFeedQuery(pageId, searchParams, windowSize);
        if (!query) return unavailable(400);
        const { items, page, next } = await source.entries(query, signal);
        if (!site.visible(page, true)) return unavailable();
        const format = path === 'rss.xml' ? 'rss' : 'atom';
        return respond(
          renderBlogFeedWindow(
            { format, items, page, siteUrl: site.siteUrl, articleUrl: site.articleUrl },
            query.cursor,
            next,
          ),
          'application/' + format + '+xml',
        );
      }
      const kind =
        path === ''
          ? 'home'
          : path === 'archive/'
            ? 'archive'
            : path === 'pages/'
              ? 'pages'
              : path === 'search/'
                ? 'search'
                : null;
      if (!kind) return unavailable();
      const cursor = searchParams.get('cursor');
      const filter = kind === 'search' ? selection(searchParams) : {};
      const query: PageQueryFor<'entries'> = {
        op: 'entries',
        pageId,
        limit: String(windowSize),
        ...filter,
        ...(cursor && { cursor }),
        ...(kind === 'home' || kind === 'archive' ? { kind: 'article' } : kind === 'pages' ? { kind: 'page' } : {}),
      };
      // Follow only empty HTML windows in this request. Keep machine feed links and the canonical entry address.
      const seen = new Set<string>(cursor ? [cursor] : []);
      let data = await source.entries(query, signal);
      for (let count = 1; ; count++) {
        if (
          !site.visible(data.page, false) ||
          data.items.some((entry) => entry.pageId !== pageId || entry.visibility !== 'public')
        )
          return unavailable();
        if (data.next === null) break;
        if (!data.next || seen.has(data.next)) return unavailable(409);
        if (data.items.length || count === 4 || method === 'HEAD') break;
        signal.throwIfAborted();
        seen.add(data.next);
        const nextWindow = await source.entries({ ...query, cursor: data.next }, signal);
        if (data.stamp !== nextWindow.stamp || data.page.versionId !== nextWindow.page.versionId)
          return unavailable(409);
        data = nextWindow;
      }
      const { items, page, next } = data;
      const params = new URLSearchParams(filter);
      if (cursor) params.set('cursor', cursor);
      const canonical = path + (params.size ? '?' + params.toString() : '');
      if (next) params.set('cursor', next);
      return respond(
        renderPage(site, page, canonical, {
          kind,
          items,
          params: searchParams,
          ...(next && { next: root + path + '?' + params.toString() }),
        }),
      );
    } catch (error) {
      if (error instanceof BlogClientError) {
        if ([401, 403, 404, 410].includes(error.status)) return unavailable();
        if ([400, 422].includes(error.status)) return unavailable(400);
        if (error.status === 409) return unavailable(409);
      }
      return unavailable(503);
    }
  };
}
