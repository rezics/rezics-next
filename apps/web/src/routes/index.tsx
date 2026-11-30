import { createFileRoute } from '@tanstack/react-router';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { homePageQuery } from '../features/pages/home-queries';
import { HomeCatalogue } from '../features/pages/home-catalogue-component';
import { homeJsonLd } from '../features/pages/home-jsonld';
import { pageHead } from '../shell/head';
import { Home } from './-home';

export const Route = createFileRoute('/')({
  staticData: { publicCache: true },
  loader: async ({ context }) => {
    const result = await context.queryClient.fetchQuery(homePageQuery(getLocale()));
    if (result.catalogue !== undefined) await HomeCatalogue.preload?.();
    return result;
  },
  head: ({ loaderData }) => {
    const locale = getLocale();
    if (!loaderData) return { meta: [{ title: 'REZICS' }] };
    const origin = loaderData.origin;
    return pageHead(
      { description: m.home_meta_description(), jsonLd: homeJsonLd({ origin, locale }) },
      { origin, locale, path: '/' },
    );
  },
  component: Home,
});
