import type { Locale } from './paraglide/runtime.js';
import { productName, productPaths, type ProductId } from './shell/product-navigation';

export const productManifestRoot = '/_apps';

/** The installation belongs to the product on this origin. Language only changes its label and launch. */
export function productInstallation(product: ProductId, locale: Locale) {
  const id = `${productManifestRoot}/${product}`;
  return {
    id,
    href: `${id}/${locale}.webmanifest`,
    label: productName(product, locale),
    start: `/${locale}${productPaths[product]}`,
  };
}
