import type { Meta, StoryObj } from '@storybook/react-vite';
import { ReadingHome } from '../../feeds/home/reading-home';
import accounts from '../../../kernel/recorded/accounts.json';
import { albumId } from '../../../kernel/fake/catalogue-album-profile';
import { gameId } from '../../../kernel/fake/catalogue-game-profile';
import { prepareAlbumCorrection, prepareGameCorrection } from '../../../kernel/fake/catalogue-profile-review';
import { setReceiptMoneyStory } from '../../../kernel/fake/checkout';
import { deLocalizeUrl } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { storyVisitor, type StoryVisitor } from '../../support/visitor';

type RouteReviewArgs = { entry: string };

function prepareReceiptHistory() {
  setReceiptMoneyStory(true);
  return () => setReceiptMoneyStory(false);
}

function fixtureFor(path: string, visitor: StoryVisitor) {
  if (path === `/subjects/${albumId}/harbour-sessions/album`) return prepareAlbumCorrection;
  if (path === `/subjects/${gameId}/the-lantern-game/game`) return prepareGameCorrection;
  if (visitor === 'Signed In' && (path === '/orders' || path.startsWith('/orders/'))) return prepareReceiptHistory;
}

const meta = {
  title: 'Site Shell/Review Tools/Route Review',
  id: 'route-review',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'An interactive review tool for opening Web routes with local development recordings. Choose a visitor in the toolbar. Supply a local path in Controls or the iframe entry query parameter.',
      },
    },
  },
  args: { entry: '/' },
  argTypes: {
    entry: { description: 'Web route to open with development recordings and illustrative responses.' },
  },
  render({ entry }, { globals }) {
    // A direct iframe link can carry a fixture URL, including nested filters and encoded cursors.
    const path = new URLSearchParams(window.location.search).get('entry') ?? entry;
    if (!path.startsWith('/') || /^[/][\\/]/.test(path)) {
      return <p role="alert">Enter a local application path beginning with a slash.</p>;
    }
    const pathname = deLocalizeUrl(new URL(path, 'http://rezics.local')).pathname;
    if (pathname === '/') return <ReadingHome path={path} />;
    const prepareFixture = fixtureFor(pathname, storyVisitor(globals));
    return <PageStory accountId={accounts.accounts[0]!.id} path={path} {...(prepareFixture && { prepareFixture })} />;
  },
} satisfies Meta<RouteReviewArgs>;

export default meta;
export const ApplicationRoute: StoryObj<typeof meta> = {};
