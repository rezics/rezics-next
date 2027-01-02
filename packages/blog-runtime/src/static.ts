import type { PageResultFor, PublishedSummary } from '@rezics/blog';
import { renderBlogFeed } from '@rezics/blog/feeds';
import { documentTextWithoutSpoilers } from '@rezics/document';
import { readerScript } from './bundle.ts';
import { publish, sitemap } from './output.ts';
import { renderPage, styles } from './render.tsx';
import type { SearchRecord } from './search.ts';
import { articlePath, openSite, windowSize, type BlogConfig } from './source.ts';

export function buildBlog(config: BlogConfig, outputDir: string) {
  const site = openSite(config);
  const { pageId, source, siteUrl, articleUrl } = site;
  return publish(outputDir, async (write) => {
    const read = (cursor?: string) =>
      source.entries({
        op: 'entries',
        pageId,
        limit: String(windowSize),
        export: 'yes',
        ...(cursor && { cursor }),
      });
    let window = await read();
    const { stamp, page } = window;
    function check(data: PageResultFor<'entries'> | PageResultFor<'entry'>) {
      if (!stamp || data.stamp !== stamp || data.page.versionId !== page.versionId || !site.visible(data.page, true)) {
        throw new Error(
          'Public Blog changed or became unavailable during export. Rebuild to publish a consistent snapshot.',
        );
      }
    }
    check(window);
    write('styles.css', styles(site));
    write('reader.js', await readerScript());
    const map = sitemap(siteUrl, write);
    const lists = (kind: 'home' | 'archive' | 'pages', prefix: string) => {
      let number = 1;
      const items: PublishedSummary[] = [];
      const path = (n: number) => (n === 1 ? prefix : prefix + 'page/' + n + '/');
      const flush = (more: boolean) => {
        const current = path(number);
        write(
          current + 'index.html',
          renderPage(site, page, current, {
            kind,
            items,
            ...(more && { next: site.root + path(number + 1) }),
            ...(number > 1 && { previous: site.root + path(number - 1) }),
          }),
        );
        if (kind === 'home') {
          for (const format of ['rss', 'atom'] as const) {
            const name = format + '.xml';
            const href = (n: number) => siteUrl + '/' + path(n) + name;
            write(
              current + name,
              renderBlogFeed({
                format,
                page,
                items,
                siteUrl,
                articleUrl,
                selfUrl: href(number),
                ...(more && { nextUrl: href(number + 1) }),
              }),
            );
          }
        }
        map.add(current);
        items.length = 0;
        number++;
      };
      return {
        push(item: PublishedSummary) {
          if (items.length === windowSize) flush(true);
          items.push(item);
        },
        finish: () => flush(false),
      };
    };
    const home = lists('home', '');
    const archive = lists('archive', 'archive/');
    const pages = lists('pages', 'pages/');
    let articles = 0;
    let shards = 0;
    let bytes = 0;
    const records: string[] = [];
    function flushSearch() {
      if (!records.length) return;
      write('search/' + shards++ + '.json', '[' + records.join(',') + ']');
      records.length = 0;
      bytes = 0;
    }
    for (;;) {
      check(window);
      for (const item of window.items) {
        if (item.pageId !== pageId || item.visibility !== 'public')
          throw new Error('Unexpected non-public export entry');
        const result = await source.entry({ op: 'entry', pageId, slug: item.slug, export: 'yes' });
        if (!result) throw new Error('An entry disappeared during export');
        check(result);
        const { article } = result;
        if (
          article.visibility !== 'public' ||
          article.pageId !== pageId ||
          article.slug !== item.slug ||
          article.articleId !== item.articleId ||
          article.revisionId !== item.revisionId ||
          article.language !== item.language
        ) {
          throw new Error('A publication changed while exporting');
        }
        const path = articlePath(article);
        write(path + 'index.html', renderPage(site, page, path, article));
        map.add(path, article.updatedAt);
        articles++;
        if (item.kind === 'article') {
          archive.push(item);
          home.push(item);
        } else pages.push(item);
        const record: SearchRecord = {
          href: site.root + path,
          title: item.title,
          summary: item.summary,
          body: documentTextWithoutSpoilers(article.body),
          month: item.publishedAt.slice(0, 7),
          choices: item.filing.choices,
        };
        const line = JSON.stringify(record);
        records.push(line);
        bytes += Buffer.byteLength(line);
        if (records.length >= windowSize || bytes >= 512 * 1024) flushSearch();
      }
      // Admission can return an empty window before the last visible publication.
      const cursor = window.next;
      if (cursor === null) break;
      window = await read(cursor);
      if (!cursor || window.next === cursor) throw new Error('Blog export did not advance');
    }
    home.finish();
    archive.finish();
    pages.finish();
    map.finish();
    flushSearch();
    write('search/index.html', renderPage(site, page, 'search/', { kind: 'search', items: [], shards }));
    check(await read());
    return articles;
  });
}
