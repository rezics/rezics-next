import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import accounts from '../../../kernel/recorded/accounts.json';
import { albumId } from '../../../kernel/fake/catalogue-album-profile';
import { gameId } from '../../../kernel/fake/catalogue-game-profile';
import { prepareAlbumCorrection, prepareGameCorrection } from '../../../kernel/fake/catalogue-profile-review';
import { setReceiptMoneyStory } from '../../../kernel/fake/checkout';
import { deLocalizeUrl } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

type RouteReviewArgs = { entry: string; visitor: 'Signed In' | 'Signed Out' };

function prepareReceiptHistory() {
  setReceiptMoneyStory(true);
  return () => setReceiptMoneyStory(false);
}

function fixtureFor(path: string, visitor: RouteReviewArgs['visitor']) {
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
          'An interactive review tool for opening Web routes with local development recordings. Choose a local path and visitor in Controls, or supply the path with the iframe entry query parameter.',
      },
    },
  },
  args: { entry: '/', visitor: 'Signed In' },
  argTypes: {
    entry: { description: 'Web route to open with development recordings and illustrative responses.' },
    visitor: { control: 'radio', options: ['Signed In', 'Signed Out'] },
  },
  render({ entry, visitor }) {
    // A direct iframe link can carry a fixture URL, including nested filters and encoded cursors.
    const path = new URLSearchParams(window.location.search).get('entry') ?? entry;
    if (!path.startsWith('/') || /^[/][\\/]/.test(path)) {
      return <p role="alert">Enter a local application path beginning with a slash.</p>;
    }
    const pathname = deLocalizeUrl(new URL(path, 'http://rezics.local')).pathname;
    // Start the gallery with the same reading, discovery and discussion cards as the Home stories.
    if (pathname === '/')
      return (
        <PageStory
          path={path}
          visitor={visitor}
          homeFeedFixture="reading"
          prepareFixture={prepareStoryServerRequests}
        />
      );
    const prepareFixture = fixtureFor(pathname, visitor);
    return (
      <PageStory
        accountId={accounts.accounts[0]!.id}
        path={path}
        {...(prepareFixture && { prepareFixture })}
        visitor={visitor}
        credentialMode={visitor === 'Signed In' ? 'session' : 'anonymous'}
      />
    );
  },
} satisfies Meta<RouteReviewArgs>;

export default meta;
export const ApplicationRoute: StoryObj<typeof meta> = {};
