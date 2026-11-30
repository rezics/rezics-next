import { createFileRoute, redirect } from '@tanstack/react-router';
import { getLocale } from '../paraglide/runtime.js';
import { searchOverlayHref } from '../search/search-overlay-address';
import { searchParams } from '../search/search-params';

/** The old result address hands retained queries to the header on Home. */
export const Route = createFileRoute('/search')({
  staticData: { publicCache: true },
  validateSearch: searchParams,
  beforeLoad: ({ location }) => {
    const address = new URL(location.publicHref, 'https://rezics.invalid');
    throw redirect({
      href: searchOverlayHref(`/${getLocale()}`, address.search, address.hash === '#search-filters'),
      statusCode: 307,
    });
  },
});
