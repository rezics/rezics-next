import type { Meta, StoryObj } from '@storybook/react-vite';
import { m } from '../../../paraglide/messages.js';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import { prepareRoutedReadingFixture, readingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { novelZoneId } from '../../../kernel/fixtures/zone-catalogue';
import { defaultSidebar } from '../../../shell/sidebar-model';
import { animeCandidateIds } from '../../../kernel/fake/zone-candidates/anime';
import { animeShortRoute } from '../../../kernel/fake/zone-candidates/anime-discovery';
import { PageStory } from '../../page';
import type { TopicZone } from '../../../feeds/topic-selection';

const meta = {
  title: 'Feeds/Home/Zone lists',
  id: 'feeds-zone-lists',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const id = '0193ca00-0000-7000-8000-000000000152';
const films = { id: animeCandidateIds.admittedPreview, route: animeShortRoute, node: 'works' };

function member(path: string, zone?: TopicZone, first = false) {
  function prepare() {
    const requests = prepareStoryServerRequests();
    const preferences = prepareRoutedReadingFixture(
      discussionReaderId,
      readingFixture('default', {
        sidebar: {
          ...defaultSidebar,
          ...(zone
            ? {
                zoneFeeds: [{ id, title: 'Film night', zone, pinned: true }],
                feedTabs: first ? [id, 'home', 'following'] : ['home', 'following', id],
              }
            : {}),
        },
      }),
    );
    return () => {
      preferences();
      requests();
    };
  }
  return (
    <PageStory
      visitor="Signed In"
      accountId={discussionReaderId}
      prepareSessionOnEntry
      homeFeedFixture="reading"
      path={path}
      prepareFixture={prepare}
    />
  );
}

export const Films: Story = {
  name: 'Save a Zone list with its original duration filter',
  render: () => member('/zones/' + films.id + '/' + films.route),
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: m.feeds_zone_save() }, { timeout: 15000 });
  },
};
export const Tab: Story = {
  name: 'Save the active release list in a Zone',
  render: () => member('/zones/' + novelZoneId),
};
export const Home: Story = {
  name: 'Return to a saved list from a Home tab',
  render: () => member('/', films),
};
export const First: Story = {
  name: 'Open a saved Zone list as the first Home tab',
  render: () => member('/', films, true),
};
export const Empty: Story = {
  name: 'A saved Zone list has no matches',
  render: () => member('/feeds/' + id, { id: animeCandidateIds.readyEmpty, route: '', node: 'works' }),
};
export const Withdrawn: Story = {
  name: 'Manage a feed after its Zone goes private',
  render: () => member('/feeds/' + id, { id: animeCandidateIds.private, route: '', node: 'works' }),
};
