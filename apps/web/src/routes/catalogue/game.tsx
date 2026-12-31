import { gameCreateSearch } from '../../features/catalogue/game-create-path';
import { CatalogueCreatePage } from '../../features/catalogue/create-subject-layout';
import { createFileRoute } from '@tanstack/react-router';
import { GameProfileSession } from '../../features/catalogue/game-profile-session';
import { getLocale } from '../../paraglide/runtime';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/catalogue/game')({
  staticData: { publicCache: false },
  validateSearch: gameCreateSearch,
  head: () => ({ meta: [{ title: m.game_profile_title() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: GameCreationPage,
});

function GameCreationPage() {
  const search = Route.useSearch();
  return (
    <CatalogueCreatePage locale={getLocale()}>
      <GameProfileSession
        locale={getLocale()}
        creation={search.type ? 'release' : search.genre ? 'visual-novel' : 'game'}
      />
    </CatalogueCreatePage>
  );
}
