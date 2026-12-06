import { kernelClient } from '../../kernel/client.ts';
import { sitemapLocales, type SitemapFeed } from '../feeds.ts';

type AudienceItem = { id: string; lastModified?: string };

function family(item: AudienceItem) {
  const path = `/audiences/${encodeURIComponent(item.id)}`;
  return {
    paths: Object.fromEntries(sitemapLocales.map((locale) => [locale, `/${locale}${path}`])) as Record<
      (typeof sitemapLocales)[number],
      string
    >,
    ...(typeof item.lastModified === 'string' ? { lastmod: item.lastModified } : {}),
  };
}

export const feed: SitemapFeed<AudienceItem> = {
  type: 'audiences',
  key: ({ id }) => `${id.slice(24, 28)}${id}`,
  async read(cursor) {
    const result = await kernelClient().sitemap.audiences.get({
      query: { ...(cursor === null ? {} : { cursor }), limit: 1_000 },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    if (result.status !== 200 || !result.data)
      throw Object.assign(new Error(`Sitemap feed audiences returned ${result.status}`), { status: result.status });
    return result.data;
  },
  family,
};
