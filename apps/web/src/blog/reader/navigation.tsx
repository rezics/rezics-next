import type { ArticleKind, PublisherPage } from '@rezics/blog';
import { m } from '../../paraglide/messages.js';
import { getBlogLinks, type BlogReaderProps, type BlogSearch } from '../bridge';

export function BlogNavigation({
  page,
  article,
  kind,
  visit,
  locale,
}: Pick<BlogReaderProps, 'locale' | 'visit'> & {
  page: PublisherPage;
  article: boolean;
  kind?: ArticleKind | undefined;
}) {
  const links = getBlogLinks(locale);
  const listing = (selection?: BlogSearch) => links[visit](page.id, selection);
  return (
    <>
      <a href={listing({ kind: 'article' })} aria-current={kind === 'article' ? 'page' : undefined}>
        {m.blog_reader_archive()}
      </a>
      <a href={listing({ kind: 'page' })} aria-current={kind === 'page' ? 'page' : undefined}>
        {m.blog_reader_pages()}
      </a>
      {visit === 'page' && page.blogEnabled && <a href={links.blog(page.id)}>{m.blog_reader_blog()}</a>}
      {visit === 'blog' && <a href={links.page(page.id)}>{m.blog_reader_page()}</a>}
      {article && <a href="#comments">{m.video_comments_heading()}</a>}
    </>
  );
}
