import { useRouterState } from '@tanstack/react-router';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { productInstallation } from '../product-manifest';
import { productForPath, type ProductId } from './product-navigation';

/** Retire the previous installation link while the next route is unresolved or unavailable. */
export function ProductManifest() {
  const pathname = useRouterState({
    select: (state) =>
      state.isLoading ||
      state.matches.length === 0 ||
      state.matches.some((match) => match.status !== 'success' || match._notFound || match.isFetching)
        ? undefined
        : state.location.pathname,
  });
  if (!pathname) return null;
  const locale = getLocale();
  const product = productForPath({ locale, pathname });
  if (!product) return <link rel="manifest" href="/manifest.webmanifest" />;

  return <ProductManifestLinks product={product} locale={locale} />;
}

export function ProductManifestLinks({ product, locale }: { product: ProductId; locale: Locale }) {
  const { href, label } = productInstallation(product, locale);
  return (
    <>
      <link rel="manifest" href={href} referrerPolicy="no-referrer" />
      <meta name="application-name" content={label} />
      <meta name="apple-mobile-web-app-title" content={label} />
    </>
  );
}
