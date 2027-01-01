import { isBlogUrl, type PublishedArticle, type PublishedSummary, type PublisherPage } from '@rezics/blog';
import { blogImageSource, BlogView, type BlogViewProps } from '@rezics/blog-theme';
import themeCss from '@rezics/blog-theme/styles.css' with { type: 'text' };
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { ArticleBody, type BodyProps } from './body.tsx';
import { Search } from './controls.tsx';
import { languageTag, words } from './labels.ts';
import { selection, type SearchSetup } from './search.ts';
import { articlePath, type Site } from './source.ts';
import hostCss from './styles.css' with { type: 'text' };

export const styles = (site: Site) => [themeCss, hostCss, site.theme?.css].join('\n');

export type Listing = {
  kind: 'home' | 'archive' | 'pages' | 'search';
  items: readonly PublishedSummary[];
  params?: URLSearchParams;
  next?: string;
  previous?: string;
  shards?: number;
};

export function renderPage(site: Site, page: PublisherPage, path: string, content: Listing | PublishedArticle) {
  const { root, siteUrl } = site;
  const article = 'articleId' in content ? content : undefined;
  const language = article?.language ?? page.language;
  const text = words(language);
  const web = site.webUrl + '/' + languageTag(language);
  const canonical = siteUrl + '/' + path;
  const index =
    page.visibility === 'public' &&
    (!article || article.visibility === 'public') &&
    !('items' in content && content.items.length === 0 && content.next) &&
    !path.includes('?') &&
    !path.startsWith('search/');
  const feeds = page.visibility === 'public';
  const entryHref = (entry: PublishedSummary) => root + articlePath(entry);
  const description = article?.summary || page.description;
  const imageOrigin = new URL(site.webUrl).origin;
  const cover =
    blogImageSource(article?.coverUrl, imageOrigin) ?? (isBlogUrl(page.coverUrl) ? page.coverUrl : undefined);
  const search = root + 'search/';
  let data: SearchSetup | BodyProps | undefined;
  let view: BlogViewProps['view'];
  let title = page.name;
  if ('articleId' in content) {
    title = content.title + ' · ' + page.name;
    data = { body: content.body, locale: language, imageOrigin };
    const comments = web + '/blogs/' + page.id + '/posts/' + encodeURIComponent(content.slug) + '#comments';
    view = {
      kind: 'article',
      article: content,
      // Isolate React's IDs for footnotes and disclosures from the surrounding theme's tree.
      body: <div id="blog-document" dangerouslySetInnerHTML={{ __html: renderToString(<ArticleBody {...data} />) }} />,
      afterBody: content.subjectIds.length > 0 && (
        <div className="host-links">
          {content.subjectIds.map((id, position) => (
            <a key={id} href={web + '/subjects/' + encodeURIComponent(id)}>
              {text.subject} {position + 1}
            </a>
          ))}
        </div>
      ),
      comments: !site.local && page.commentsEnabled && content.commentsEnabled && (
        <div className="host-comments" id="comments">
          <a href={comments}>{text.comment}</a>
        </div>
      ),
    };
  } else {
    const { kind, items, params, next, previous, shards } = content;
    const heading = kind === 'home' ? undefined : text[kind];
    if (heading) title = heading + ' · ' + page.name;
    if (shards !== undefined) data = { index: root + 'search/', language, shards, classification: page.classification };
    view = {
      kind: kind === 'home' ? 'home' : 'archive',
      ...(heading && { heading }),
      items,
      controls: (kind === 'archive' || kind === 'search') && (
        <Search page={page} action={search} defaults={selection(params ?? new URLSearchParams())} />
      ),
      empty:
        shards === undefined ? (
          next ? null : (
            <p>{text.empty}</p>
          )
        ) : (
          <div id="blog-search-results" aria-live="polite">
            <noscript>{text.js}</noscript>
          </div>
        ),
      pagination: (previous || next) && (
        <div className="host-links">
          {previous && (
            <a href={previous} rel="prev">
              {text.previous}
            </a>
          )}
          {next && (
            <a href={next} rel="next">
              {text.next}
            </a>
          )}
        </div>
      ),
    };
  }
  return (
    '<!doctype html>' +
    renderToStaticMarkup(
      <html lang={language}>
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{title}</title>
          <meta name="description" content={description} />
          {!index && <meta name="robots" content="noindex,follow" />}
          <link rel="canonical" href={canonical} />
          <meta property="og:url" content={canonical} />
          <meta property="og:site_name" content={page.name} />
          <meta property="og:type" content={article?.kind === 'article' ? 'article' : 'website'} />
          <meta property="og:title" content={title} />
          <meta property="og:description" content={description} />
          {cover && <meta property="og:image" content={cover} />}
          {article && <meta property="article:published_time" content={article.publishedAt} />}
          {article && <meta property="article:modified_time" content={article.updatedAt} />}
          {article?.byline && <meta name="author" content={article.byline} />}
          {feeds && <link rel="alternate" type="application/rss+xml" href={root + 'rss.xml'} />}
          {feeds && <link rel="alternate" type="application/atom+xml" href={root + 'atom.xml'} />}
          <link rel="stylesheet" href={root + 'styles.css'} />
        </head>
        <body>
          <main>
            <BlogView
              page={page}
              view={view}
              homeHref={root}
              entryHref={entryHref}
              locale={language}
              imageOrigin={imageOrigin}
              {...(site.theme && { design: site.theme })}
              optionHref={(id) => search + '?filters=' + encodeURIComponent(id)}
              navigation={
                <>
                  <a href={root + 'archive/'}>{text.archive}</a>
                  <a href={root + 'pages/'}>{text.pages}</a>
                  <a href={search}>{text.search}</a>
                </>
              }
              actions={!site.local && <a href={web + '/pages/' + page.id}>{text.follow}</a>}
              footer={
                feeds && (
                  <div className="host-links">
                    <a href={root + 'rss.xml'}>RSS</a>
                    <a href={root + 'atom.xml'}>Atom</a>
                  </div>
                )
              }
            />
          </main>
          {data && (
            <>
              <script
                id="blog-data"
                type="application/json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
              />
              <script type="module" src={root + 'reader.js'} />
            </>
          )}
        </body>
      </html>,
    )
  );
}
