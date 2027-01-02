import type { ArticleKind } from '@rezics/blog';
import type { Locale } from '../../paraglide/runtime.js';
import type { BlogSearch } from './types';

function listing(search: BlogSearch = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) if (value) query.set(key, value);
  return query.size ? '?' + query : '';
}

export function getBlogLinks(locale: Locale) {
  const desk = () => '/' + locale + '/my/pages';
  const manage = (id: string) => desk() + '/' + encodeURIComponent(id);
  const page = (id: string, search?: BlogSearch) => '/' + locale + '/pages/' + encodeURIComponent(id) + listing(search);
  const blog = (id: string, search?: BlogSearch) => '/' + locale + '/blogs/' + encodeURIComponent(id) + listing(search);
  return {
    desk,
    create: (withBlog: boolean) => desk() + '/new' + (withBlog ? '?blog=1' : ''),
    manage,
    write: (id: string, kind?: ArticleKind) => manage(id) + '/new' + (kind ? '?kind=' + kind : ''),
    edit: (id: string, articleId: string) => manage(id) + '/edit/' + encodeURIComponent(articleId),
    page,
    blog,
    entry: (id: string, slug: string, blogEnabled = true) =>
      (blogEnabled ? blog : page)(id) + '/posts/' + encodeURIComponent(slug),
    feed: (id: string, format: 'rss' | 'atom') => blog(id) + '/' + format + '.xml',
  };
}
