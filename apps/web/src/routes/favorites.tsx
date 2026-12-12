import { createFileRoute } from '@tanstack/react-router';
import { favoriteAddress } from '../favorites/contract';
import { FavoritesPage } from '../favorites/page';
import { preparePrivatePage } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { requireSignedIn } from '../session/guard';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

export const Route = createFileRoute('/favorites')({
  validateSearch: favoriteAddress,
  beforeLoad: async (args) => {
    preparePrivatePage();
    await requireSignedIn(args);
  },
  head: ({ match }) =>
    pageHead({ title: m.favorites_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: FavoritesRoute,
});

function FavoritesRoute() {
  const navigate = Route.useNavigate();
  return (
    <FavoritesPage
      address={Route.useSearch()}
      change={(search) => void navigate({ search, replace: true, resetScroll: false })}
    />
  );
}
