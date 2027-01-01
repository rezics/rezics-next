import { isBlogUrl, type PublishedArticle } from '@rezics/blog';
import { BlogView } from '@rezics/blog-theme';
import '@rezics/blog-theme/styles.css';
import { m } from '../../paraglide/messages.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { SubjectLink, useSubjectLabels } from '../../subject/public-labels';
import { getBlogLinks, type BlogReaderProps, type BlogSearch } from '../bridge';
import { Discussion } from './discussion';
import { BlogDocument } from './document';
import { FollowPage } from './follow';
import { BlogNavigation } from './navigation';
import { SearchControls } from './search';

function RelatedWorks({ article }: { article: PublishedArticle }) {
  const labels = useSubjectLabels(article.subjectIds, article.revisionId);
  return (
    <section className="mt-6">
      <h2 className="font-medium">{m.work_franchise_title()}</h2>
      <ul className="flex flex-wrap gap-x-4">
        {article.subjectIds.map((id) => (
          <li key={id} className="min-w-0 wrap-anywhere">
            <SubjectLink id={id} labels={labels} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BlogReader({ api, subject, state, locale, visit, data, search }: BlogReaderProps) {
  const links = getBlogLinks(locale);
  const { page } = data;
  const listing = (selection?: BlogSearch) => links[visit](page.id, selection);
  const entry = ({ slug }: { slug: string }) => links.entry(page.id, slug, visit === 'blog');
  const current = data.op === 'entry' ? entry(data.article) : listing(search);
  const session = { api, subject, state, locale };
  const kind = data.op === 'entries' ? search.kind : undefined;
  const archive = kind === 'page' ? m.blog_reader_pages() : m.blog_reader_archive();
  const { cursor, ...selection } = search;
  const filtered = Object.keys(selection).length > 0 || !!cursor;
  const feeds = page.blogEnabled && page.visibility === 'public';
  return (
    <BlogView
      page={page}
      locale={locale}
      homeHref={listing()}
      entryHref={entry}
      optionHref={(filters) => listing({ filters })}
      navigation={
        <BlogNavigation page={page} article={data.op === 'entry'} kind={kind} visit={visit} locale={locale} />
      }
      actions={<FollowPage {...session} page={page} href={current} />}
      view={
        data.op === 'entry'
          ? {
              kind: 'article',
              article: data.article,
              body: <BlogDocument document={data.article.body} locale={locale} visitKey={data.article.revisionId} />,
              afterBody: data.article.subjectIds.length ? <RelatedWorks article={data.article} /> : null,
              comments: (
                <Discussion
                  {...session}
                  key={data.article.revisionId}
                  article={data.article}
                  enabled={page.commentsEnabled && data.article.commentsEnabled}
                  href={current}
                />
              ),
            }
          : {
              kind: filtered ? 'archive' : 'home',
              items: data.items,
              ...(filtered && { heading: kind ? archive : m.search_submit() }),
              controls: <SearchControls key={current} listing={listing} search={search} policy={page.classification} />,
              empty: (
                <p>
                  {data.next ? m.blog_reader_continue() : filtered ? m.blog_reader_no_results() : m.blog_reader_empty()}
                </p>
              ),
              pagination: (
                <VisitedPageNavigation
                  current={cursor}
                  offered={data.next}
                  section={archive}
                  href={(target) => listing({ ...selection, ...(target && { cursor: target }) })}
                  locale={locale}
                  footer
                />
              ),
            }
      }
      footer={
        (isBlogUrl(page.website) || feeds) && (
          <div className="flex flex-wrap items-center gap-x-5 text-sm">
            {isBlogUrl(page.website) && (
              <a className="ui-touch-target wrap-anywhere underline" href={page.website} rel="me noreferrer">
                {new URL(page.website).hostname}
              </a>
            )}
            {feeds && (
              <>
                <a className="ui-touch-target underline" href={links.feed(page.id, 'rss')}>
                  RSS
                </a>
                <a className="ui-touch-target underline" href={links.feed(page.id, 'atom')}>
                  Atom
                </a>
              </>
            )}
          </div>
        )
      }
    />
  );
}
