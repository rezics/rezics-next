import type { SitemapFamily } from './pack.ts';
import { locales } from '../paraglide/runtime.js';

export const sitemapLocales = locales;

export type SitemapFeed<Item> = {
  type: string;
  read(cursor: string | null): Promise<{ items: Item[]; next: string | null }>;
  family(item: Item): SitemapFamily | null;
  key?(item: Item): string;
};

type FeedModule = { feed?: SitemapFeed<unknown> };

/** Loads one feed per module; the pages and their 1,000-item limit belong to the feed implementation. */
export function sitemapFeeds(): SitemapFeed<unknown>[] {
  const modules = import.meta.glob<FeedModule>('./feeds/*.ts', { eager: true });
  return Object.entries(modules)
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([, module]) => (module.feed ? [module.feed] : []));
}
