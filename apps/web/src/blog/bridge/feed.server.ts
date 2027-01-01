import { blogFeedQuery, renderBlogFeedWindow } from '@rezics/blog/feeds';
import { blogClient, BlogClientError } from '@rezics/client/blog';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import { directKernelFetch } from '../../kernel/direct-fetch';
import { readWithin } from '../../kernel/read-deadline';
import { routedIdSchema } from '../../kernel/routed-id';
import { isLocale, type Locale } from '../../paraglide/runtime.js';
import { validatePublicOrigin } from '../../shell/origin';
import { getBlogLinks } from './links';

type FeedVisit = { pageId: string; locale: Locale; format: 'rss' | 'atom' };

export function blogFeedVisit(path: string): FeedVisit | undefined {
  const match = /^\/([^/]+)\/blogs\/([^/]+)\/(rss|atom)\.xml$/.exec(path);
  if (!match || !isLocale(match[1])) return;
  return { locale: match[1], pageId: match[2]!, format: match[3] === 'atom' ? 'atom' : 'rss' };
}

const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

export async function blogFeedResponse(
  request: Request,
  { pageId, locale, format }: FeedVisit,
  publicOrigin: string | undefined,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, { status: 405, headers: { ...headers, allow: 'GET, HEAD' } });
  if (!v.is(routedIdSchema(), pageId)) return new Response(null, { status: 404, headers });
  const query = blogFeedQuery(pageId, new URL(request.url).searchParams, 20);
  if (!query) return new Response(null, { status: 400, headers });
  try {
    const origin = validatePublicOrigin(publicOrigin, request.url);
    const api = blogClient(kernelClient(locale, undefined, directKernelFetch));
    const { page, items, next } = await readWithin((signal) => api.read(query, signal), request.signal, 10_000);
    if (page.visibility !== 'public' || !page.blogEnabled) return new Response(null, { status: 404, headers });
    const siteUrl = origin + getBlogLinks(locale).blog(pageId);
    return new Response(
      request.method === 'HEAD' ? null : renderBlogFeedWindow({ format, page, items, siteUrl }, query.cursor, next),
      {
        headers: { ...headers, 'content-type': 'application/' + format + '+xml; charset=utf-8' },
      },
    );
  } catch (error) {
    if (error instanceof BlogClientError) {
      if ([401, 403, 404, 410].includes(error.status)) return new Response(null, { status: 404, headers });
      if ([400, 422].includes(error.status)) return new Response(null, { status: 400, headers });
      if (error.status === 409) return new Response(null, { status: 409, headers });
    }
    return new Response(null, { status: 503, headers });
  }
}
