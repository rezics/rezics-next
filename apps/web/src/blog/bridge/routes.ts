import { isArticleSlug, type PageQueryFor } from '@rezics/blog';
import { BlogClientError } from '@rezics/client/blog';
import { notFound } from '@tanstack/react-router';
import * as v from 'valibot';
import { PageReadError } from '../../features/pages/page-read-failure';
import { PlatformClosedError } from '../../kernel/platform-closed';
import { routedIdSchema } from '../../kernel/routed-id';
import { m } from '../../paraglide/messages.js';
import { getLocale, locales } from '../../paraglide/runtime.js';
import { pageHead, type PagePaths } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { getBlogLinks } from './links';
import { websiteBlogClient } from './transport';
import type { BlogReaderProps, BlogSearch } from './types';

const searchSchema = v.object({
  query: v.exactOptional(v.pipe(v.string(), v.maxLength(256))),
  language: v.exactOptional(v.pipe(v.string(), v.maxLength(35))),
  kind: v.exactOptional(v.picklist(['article', 'page'])),
  month: v.exactOptional(v.pipe(v.string(), v.regex(/^\d{4}-(0[1-9]|1[0-2])$/))),
  filters: v.exactOptional(v.pipe(v.string(), v.maxLength(4096))),
  match: v.exactOptional(v.picklist(['any', 'all'])),
  descendants: v.exactOptional(v.literal('yes')),
  cursor: v.exactOptional(v.pipe(v.string(), v.maxLength(4096))),
});

export function listingSearch(input: Record<string, unknown>): { selection: BlogSearch | null } {
  // Native GET forms submit empty text, language and month controls.
  const pairs = Object.entries(input).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]);
  const parsed = v.safeParse(searchSchema, Object.fromEntries(pairs.filter(([, value]) => value !== '')));
  // The router merges the validated fields into the original search object. Only this
  // projection may supply Kernel inputs, including after sign-in or a private retry.
  return { selection: parsed.success ? parsed.output : null };
}

export type ReadingVisit = {
  visit: BlogReaderProps['visit'];
  pageId: string;
  slug?: string;
  search: BlogSearch;
};

export function listingVisit(visit: ReadingVisit['visit'], pageId: string, search: BlogSearch | null): ReadingVisit {
  if (!search) throw new PageReadError('invalid_request', 400);
  return { visit, pageId, search };
}

export function readingQuery({ visit, pageId, slug, search }: ReadingVisit): PageQueryFor<'entry' | 'entries'> {
  if (slug !== undefined) return { op: 'entry', pageId, slug };
  // The Blog front page and its continuations show posts. Search and the Page include site pages.
  const posts = visit === 'blog' && Object.keys(search).every((key) => key === 'cursor');
  return { ...search, ...(posts && { kind: 'article' as const }), op: 'entries', pageId };
}

export function concealed(error: unknown) {
  return error instanceof BlogClientError && error.code !== 'platform_closed' && [401, 403, 404].includes(error.status);
}

export function requirePageId(id: string) {
  if (!v.is(routedIdSchema(), id)) throw notFound();
}

export function validAddress({ pageId, slug }: ReadingVisit) {
  return v.is(routedIdSchema(), pageId) && (slug === undefined || isArticleSlug(slug));
}

type ReadingResult = {
  data: BlogReaderProps['data'];
  address: ReadingVisit;
  paths: PagePaths;
};

export async function readPublished(address: ReadingVisit, signal: AbortSignal): Promise<ReadingResult> {
  if (!validAddress(address)) throw notFound();
  const locale = getLocale();
  const api = websiteBlogClient(
    locale,
    null,
    () => true,
    () => null,
  );
  try {
    const data = await api.read(readingQuery(address), signal);
    if (data.page.visibility === 'private' || (address.visit === 'blog' && !data.page.blogEnabled)) throw notFound();
    // A direct Page link survives Blog being switched on or off. One canonical article owns both addresses.
    const links = getBlogLinks(locale);
    const canonical =
      data.op === 'entry'
        ? links.entry(data.page.id, data.article.slug, data.page.blogEnabled)
        : links[address.visit](data.page.id);
    const path = canonical.slice(locale.length + 1);
    const paths = Object.fromEntries(locales.map((language) => [language, path])) as PagePaths;
    return { data, address, paths };
  } catch (error) {
    if (concealed(error)) throw notFound();
    if (!(error instanceof BlogClientError)) throw error;
    if (error.code === 'platform_closed') throw new PlatformClosedError(403, undefined);
    throw new PageReadError(error.code, error.status || 503, error.failure.retryAfter ?? undefined);
  }
}

function localImage(url: string | undefined, origin: string) {
  if (!url) return;
  try {
    const image = new URL(url, origin);
    if (image.origin === origin && !image.username && !image.password) return image.href;
  } catch {
    // A missing preview must not prevent reading the publication.
  }
}

export function readingHead({
  loaderData,
  match,
}: {
  loaderData?: ReadingResult | undefined;
  match: { pathname: string };
}) {
  const context = pageHeadContext(match.pathname);
  if (!loaderData) return pageHead({ robots: 'noindex' }, context);
  const { data, paths, address } = loaderData;
  const { page } = data;
  const article = data.op === 'entry' ? data.article : undefined;
  const disclosed = page.visibility === 'public' && (!article || article.visibility === 'public');
  const index =
    disclosed &&
    !Object.keys(address.search).length &&
    (data.op === 'entry' || data.items.length > 0 || (!data.next && !!page.description));
  const { origin, locale } = context;
  const url = origin + '/' + locale + paths[locale];
  const image = localImage(article?.coverUrl, origin) ?? localImage(page.coverUrl, origin);
  const title = article
    ? article.title + ' – ' + page.name
    : address.visit === 'blog'
      ? page.name + ' – ' + m.blog_reader_blog()
      : page.name;
  const description = article?.summary || page.description || title;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': article
      ? article.kind === 'article'
        ? page.blogEnabled
          ? 'BlogPosting'
          : 'Article'
        : 'WebPage'
      : address.visit === 'blog'
        ? 'Blog'
        : 'CollectionPage',
    name: article?.title ?? page.name,
    url,
    description,
    inLanguage: article?.language ?? page.language,
    ...(image && { image }),
    ...(article && {
      headline: article.title,
      datePublished: article.originalDate ?? article.publishedAt,
      dateModified: article.updatedAt,
      ...(article.byline && { author: { '@type': 'Person', name: article.byline } }),
      publisher: { '@type': 'Organization', name: page.name },
    }),
  };
  const head = pageHead(
    {
      title,
      description,
      type: article?.kind === 'article' ? 'article' : 'website',
      ...(image && { image }),
      ...(index ? { jsonLd } : { robots: disclosed ? 'noindex, follow' : 'noindex, nofollow' }),
    },
    { ...context, paths },
  );
  const links = getBlogLinks(locale);
  return {
    ...head,
    links:
      page.blogEnabled && page.visibility === 'public'
        ? (['rss', 'atom'] as const).map((format) => ({
            rel: 'alternate',
            type: 'application/' + format + '+xml',
            title: page.name + ' · ' + format.toUpperCase(),
            href: origin + links.feed(page.id, format),
          }))
        : [],
  };
}

export function deskHead({ match }: { match: { pathname: string } }) {
  return pageHead({ title: m.blog_bridge_desk(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname));
}
