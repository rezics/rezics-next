import {
  entryPaths,
  parseProductEntries,
  productForPathname,
  productOwnsPath,
  productPaths,
  type ProductEntryConfig,
} from '../product-entry-config';

export type ProductSites = Partial<Record<keyof typeof productPaths, string[]>>;

/** Only Main can enumerate named product starts. Keep each distinct approved site in declaration order. */
export function directorySites(request: Request, config: ProductEntryConfig): ProductSites {
  const sites: ProductSites = {};
  if (new URL(request.url).origin !== config.PUBLIC_ORIGIN) return sites;

  for (const entry of parseProductEntries(config) ?? []) {
    if (entry.mode !== 'site' || !('product' in entry)) continue;
    const path = entryPaths[entry.product];
    const product = productForPathname(path);
    if (!product || path !== productPaths[product] || !productOwnsPath(entry, path)) continue;
    (sites[product] ??= []).push(entry.origin);
  }
  return sites;
}
