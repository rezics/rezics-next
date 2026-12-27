import { isProductId, parseProductEntries, type ProductEntryConfig, type ProductId } from '../product-entry-config';

export type ProductSites = Partial<Record<ProductId, string[]>>;

/** Only Main can enumerate named product starts. Keep each distinct approved site in declaration order. */
export function directorySites(request: Request, config: ProductEntryConfig): ProductSites {
  const sites: ProductSites = {};
  if (new URL(request.url).origin !== config.PUBLIC_ORIGIN) return sites;

  for (const entry of parseProductEntries(config) ?? []) {
    if (entry.mode === 'site' && 'product' in entry && isProductId(entry.product))
      (sites[entry.product] ??= []).push(entry.origin);
  }
  return sites;
}
