import { RezicsMark } from '@rezics/ui/rezics-mark';
import { Grid2X2, LibraryBig } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { productIcons } from '../shell/product-icons';
import { productName, productsPath, type ProductId } from '../shell/product-navigation';
import { AccountEntryActions } from './account-entry-actions';

export function signInProductName(product: ProductId | 'library', locale: Locale) {
  return product === 'library' ? m.library_heading({}, { locale }) : productName(product, locale);
}

/** A private product must have a resting place after cancelling sign-in or signing out. */
export function ProductSignIn({
  product,
  locale,
  returnTo,
  main,
}: {
  product: ProductId | 'library';
  locale: Locale;
  returnTo: string;
  main: string;
}) {
  const Icon = product === 'library' ? LibraryBig : productIcons[product];
  return (
    <>
      <header className="flex min-h-16 items-center justify-between gap-3 border-b px-5 sm:px-10">
        <a
          href={`${main}/${locale}`}
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold tracking-widest"
        >
          <RezicsMark className="size-6 text-brand" />
          REZICS
        </a>
        <a
          href={`${main}/${locale}${productsPath}`}
          className="inline-flex min-h-11 items-center gap-2 text-sm hover:underline"
        >
          <Grid2X2 className="size-4 shrink-0" aria-hidden />
          {productName('allProducts', locale)}
        </a>
      </header>
      <main className="mx-auto max-w-xl px-5 py-12 sm:py-24">
        <div className="flex items-center gap-3">
          <Icon aria-hidden className="size-8 shrink-0 text-brand" />
          <PageHeading>{signInProductName(product, locale)}</PageHeading>
        </div>
        <p className="mt-5 text-pretty text-muted-foreground">
          {product === 'library' ? m.library_sign_in({}, { locale }) : m.own_drafts_sign_in({}, { locale })}
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <AccountEntryActions returnTo={returnTo} locale={locale} primary="sign-in" />
        </div>
      </main>
    </>
  );
}
