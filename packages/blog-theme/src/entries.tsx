import type { PublishedSummary } from '@rezics/blog';
import { DocumentBody } from '@rezics/editor/reader';
import { blogImageRenderer, blogImageSource, renderBlogMedia } from './media.tsx';
import type { BlogListing, BlogReading, BlogViewProps } from './types.ts';

function readingContext({ locale, page, optionHref }: BlogViewProps) {
  const labels = new Map<string, string>();
  const counts = new Map<string, number>();
  const fields = page.classification.fields;
  for (const { options } of fields) {
    for (const { label } of options) counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  for (const { name, options } of fields) {
    for (const { id, label } of options) labels.set(id, counts.get(label) === 1 ? label : name + ' · ' + label);
  }
  const dates = new Intl.DateTimeFormat(locale ?? page.language, { timeZone: 'UTC', dateStyle: 'medium' });
  return { labels, dates, optionHref };
}

type EntryProps = { entry: PublishedSummary; context: ReturnType<typeof readingContext> };

function Metadata({ entry, context }: EntryProps) {
  const date = entry.originalDate ?? entry.publishedAt;
  return (
    <div className="blog-meta">
      <time dateTime={date}>{context.dates.format(new Date(date))}</time>
      {entry.byline && <bdi>{entry.byline}</bdi>}
    </div>
  );
}

function Categories({ entry, context }: EntryProps) {
  const active = entry.filing.choices.filter((id) => context.labels.has(id));
  if (!active.length) return null;
  return (
    <ul className="blog-categories">
      {active.map((id) => {
        const label = <bdi>{context.labels.get(id)}</bdi>;
        return <li key={id}>{context.optionHref ? <a href={context.optionHref(id)}>{label}</a> : label}</li>;
      })}
    </ul>
  );
}

export function Listing({ host, view }: { host: BlogViewProps; view: BlogListing }) {
  const { page, entryHref } = host;
  const context = readingContext(host);
  const compact = page.theme.listing === 'index';
  const Heading = view.kind === 'archive' ? 'h1' : 'h2';
  const Title = view.kind === 'home' && view.heading ? 'h3' : 'h2';
  return (
    <div className="blog-listing">
      {view.heading && (
        <Heading className="blog-list-heading" dir="auto">
          {view.heading}
        </Heading>
      )}
      {view.controls && <div className="blog-controls">{view.controls}</div>}
      {view.items.length ? (
        <div className="blog-entries">
          {view.items.map((entry, index) => {
            const cover =
              !compact && page.theme.cover !== 'hidden' && blogImageSource(entry.coverUrl, host.imageOrigin);
            return (
              <article className="blog-entry" key={entry.articleId} lang={entry.language}>
                <a className="blog-entry-link" href={entryHref(entry)}>
                  {cover && <img src={cover} alt="" loading={index ? 'lazy' : 'eager'} referrerPolicy="no-referrer" />}
                  <Title dir="auto" className="blog-entry-title">
                    {entry.title}
                  </Title>
                </a>
                <Metadata entry={entry} context={context} />
                {!compact && entry.summary && (
                  <p dir="auto" className="blog-excerpt">
                    {entry.summary}
                  </p>
                )}
                {!compact && <Categories entry={entry} context={context} />}
              </article>
            );
          })}
        </div>
      ) : (
        view.empty
      )}
      {view.pagination && <div className="blog-pagination">{view.pagination}</div>}
    </div>
  );
}

export function Reading({ host, view }: { host: BlogViewProps; view: BlogReading }) {
  const { article, body, afterBody, comments } = view;
  const context = readingContext(host);
  const image = host.page.theme.cover !== 'hidden' && blogImageSource(article.coverUrl, host.imageOrigin);
  // With many categories, let the reader reach the title and text before the full index of topics.
  const longIndex = article.filing.choices.length > 3;
  const categories = <Categories entry={article} context={context} />;
  return (
    <>
      <article className="blog-article" lang={article.language}>
        <header className="blog-headline">
          {!longIndex && categories}
          <h1 className="blog-title" dir="auto">
            {article.title}
          </h1>
          {article.summary && (
            <p className="blog-excerpt" dir="auto">
              {article.summary}
            </p>
          )}
          <Metadata entry={article} context={context} />
        </header>
        {image && <img className="blog-cover" src={image} alt="" referrerPolicy="no-referrer" />}
        <div className="blog-body">
          {body ?? (
            <DocumentBody
              document={article.body}
              visitKey={article.revisionId}
              locale={article.language}
              renderImage={blogImageRenderer(host.imageOrigin)}
              renderMedia={renderBlogMedia}
            />
          )}
        </div>
        {(longIndex || article.licence || afterBody) && (
          <footer className="blog-colophon">
            {longIndex && categories}
            {article.licence && <p dir="auto">{article.licence}</p>}
            {afterBody}
          </footer>
        )}
      </article>
      {comments && <div className="blog-discussion">{comments}</div>}
    </>
  );
}
