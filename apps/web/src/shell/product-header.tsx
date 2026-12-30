import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Menu } from '@rezics/ui/menu';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import { Button } from '@rezics/ui/shadcn/button';
import { Grid2X2, Search, Settings } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useProductShortcuts } from '../products/shortcut-store';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ShellPathLink } from './path-link';
import { productIcons } from './product-icons';
import { productName, productPaths, productsPath, relatedProducts, type ProductId } from './product-navigation';

const ShortcutLinks = lazy(() => import('../products/shortcut-links'));

function MenuDestinations({ product, locale }: { product: ProductId; locale: Locale }) {
  const { selection, guest, owner } = useProductShortcuts();
  const related = (pinned: string[]) =>
    relatedProducts[product]
      .filter((id) => !pinned.includes(productPaths[id]))
      .map((id) => {
        const RelatedIcon = productIcons[id];
        return (
          <ShellPathLink
            key={id}
            path={productPaths[id]}
            href={`/${locale}${productPaths[id]}`}
            className="ui-menu-row"
          >
            <RelatedIcon aria-hidden />
            {productName(id, locale)}
          </ShellPathLink>
        );
      });
  if (!selection.length && !owner) return related([]);
  return (
    <Suspense fallback={related([])}>
      <ShortcutLinks owner={owner} selection={selection} guest={guest} locale={locale} related={related} />
    </Suspense>
  );
}

// Only describe a destination when it is the same for every reader.
const startTitles: Partial<Record<ProductId, typeof m.rw_studio_overview>> = {
  studio: m.rw_studio_overview,
  lists: m.collection_discovery_heading,
  compare: m.subject_compare_reset,
  worlds: m.atlas_entry_public,
};

/** The product name always goes to its start. Opening the neighboring menu keeps the current work in place. */
export function ProductHeader({ product, locale, address }: { product: ProductId; locale: Locale; address: string }) {
  const Icon = productIcons[product];
  const directory = productName('products', locale);
  const exits = (
    <>
      <ShellPathLink path={productsPath} href={`/${locale}${productsPath}`} className="ui-menu-row">
        <Grid2X2 aria-hidden />
        {productName('allProducts', locale)}
      </ShellPathLink>
      <ShellPathLink path="/" href={`/${locale}`} className="ui-menu-row">
        <RezicsMark className="size-4 shrink-0" />
        REZICS · {m.nav_home({}, { locale })}
      </ShellPathLink>
    </>
  );
  return (
    <div className="flex min-w-0 items-center min-[24rem]:gap-1 md:gap-3">
      <ShellPathLink
        data-product-start
        title={startTitles[product]?.({}, { locale })}
        className="ui-touch-target flex min-h-10 min-w-0 items-center gap-2 rounded-md px-1 text-base leading-tight min-[24rem]:text-lg font-semibold tracking-tight wrap-anywhere hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        path={productPaths[product]}
        href={`/${locale}${productPaths[product]}`}
      >
        <Icon aria-hidden className="size-6 shrink-0 text-brand" />
        {productName(product, locale)}
      </ShellPathLink>
      <span className="hidden h-5 w-px shrink-0 bg-border min-[24rem]:block" aria-hidden />
      <Menu
        title={directory}
        closeOnNavigation
        navigationAddress={address}
        trigger={
          <Button
            type="button"
            data-product-switcher
            className="ui-touch-target text-muted-foreground max-md:size-10 max-md:p-0 [@media(scripting:none)]:hidden"
            variant="ghost"
            aria-label={directory}
            title={directory}
          >
            <Grid2X2 aria-hidden />
            <span className="max-md:hidden">{directory}</span>
          </Button>
        }
        content={
          <nav aria-label={directory} className="ui-menu-list grid min-w-0 gap-1">
            <MenuDestinations product={product} locale={locale} />
            <div className="grid gap-1 border-t border-border pt-1">{exits}</div>
          </nav>
        }
      />
      <noscript>
        <details>
          <NativeDisclosureSummary className="ui-menu-row">{directory}</NativeDisclosureSummary>
          <nav aria-label={directory} className="absolute inset-x-0 top-full border-b bg-background p-2">
            {exits}
            <a href={`/${locale}/search`} className="ui-menu-row">
              <Search aria-hidden />
              {m.nav_search({}, { locale })}
            </a>
            <a href={`/${locale}/settings`} className="ui-menu-row md:hidden">
              <Settings aria-hidden />
              {m.settings_heading({}, { locale })}
            </a>
          </nav>
        </details>
      </noscript>
    </div>
  );
}
