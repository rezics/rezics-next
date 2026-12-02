import { createFileRoute } from '@tanstack/react-router';
import { FavoritesPage } from '../favorites/page';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/favorites')({
  beforeLoad: async (args) => {
    preparePrivatePage();
    await requireSignedIn(args);
  },
  head: ({ match }) =>
    pageHead({ title: m.favorites_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: FavoritesPage,
});
