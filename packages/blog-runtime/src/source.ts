import { isArticleSlug, isBlogLanguage } from '@rezics/blog';
import type { PageQueryFor, PageResultFor, PublishedSummary, PublisherPage } from '@rezics/blog';
import { resolveBlogTheme, type BlogTheme } from '@rezics/blog-theme';
import { createKernelClient } from '@rezics/client';
import { blogClient } from '@rezics/client/blog';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface BlogSource {
  entries(query: PageQueryFor<'entries'>, signal?: AbortSignal): Promise<PageResultFor<'entries'>>;
  entry(query: PageQueryFor<'entry'>, signal?: AbortSignal): Promise<PageResultFor<'entry'> | null>;
}

export type BlogConfig = {
  siteUrl: string;
  webUrl: string;
  pageId: string;
  apiUrl?: string;
  source?: BlogSource;
  theme?: BlogTheme;
  /** A project without a linked Page has no public follow or comment destination. */
  local?: boolean;
};

export async function loadBlogTheme(path: string): Promise<BlogTheme> {
  const module = await import(pathToFileURL(resolve(path)).href);
  return resolveBlogTheme(module.default);
}

function absoluteUrl(value: string) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new TypeError('Expected an HTTP(S) URL without credentials, query or fragment');
  }
  return url.href.replace(/\/+$/, '');
}

function publicSource(apiUrl?: string): BlogSource {
  if (!apiUrl) throw new TypeError('Set apiUrl or supply a BlogSource');
  const api = absoluteUrl(apiUrl);
  // Kernel clients observe session rotation. Never share a viewer or forward request headers.
  const reader = () => blogClient(createKernelClient(api));
  const deadline = (signal?: AbortSignal) => {
    const timeout = AbortSignal.timeout(15_000);
    return signal ? AbortSignal.any([signal, timeout]) : timeout;
  };
  return {
    entries: (query, signal) => reader().read(query, deadline(signal)),
    entry: (query, signal) => reader().read(query, deadline(signal)),
  };
}

export const windowSize = 20;
export type Site = ReturnType<typeof openSite>;

export function articlePath(article: PublishedSummary) {
  if (!isBlogLanguage(article.language) || !isArticleSlug(article.slug)) {
    throw new Error('Invalid publishing address');
  }
  return `${article.language}/posts/${article.slug}/`;
}

export function openSite(config: BlogConfig) {
  const siteUrl = absoluteUrl(config.siteUrl);
  const webUrl = absoluteUrl(config.webUrl);
  const root = new URL(siteUrl + '/').pathname;
  const pageId = config.pageId;
  const source = config.source ?? publicSource(config.apiUrl);
  const articleUrl = (article: PublishedSummary) => siteUrl + '/' + articlePath(article);
  function visible(page: PublisherPage, exporting: boolean) {
    return (
      page.id === pageId &&
      page.blogEnabled &&
      (page.visibility === 'public' || (!exporting && page.visibility === 'unlisted'))
    );
  }
  return { pageId, source, siteUrl, root, webUrl, articleUrl, visible, theme: config.theme, local: config.local };
}
