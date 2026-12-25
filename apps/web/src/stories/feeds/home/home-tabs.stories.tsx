import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import { prepareRoutedReadingFixture, readingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { defaultSidebar } from '../../../shell/sidebar-model';
import { PageStory, pagePaths } from '../../page';

const meta = {
  title: 'Feeds/Home/Home tabs',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

const mix = '0193ca00-0000-7000-8000-000000000106';
const club = '0193ca00-0000-7000-8000-000000000105';

function member(tabs: string[]) {
  function prepare() {
    const requests = prepareStoryServerRequests();
    const preferences = prepareRoutedReadingFixture(
      discussionReaderId,
      readingFixture('default', {
        sidebar: {
          ...defaultSidebar,
          feedTabs: tabs,
          feeds: [{ id: club, title: 'Book club', sources: ['books', 'authors'], events: ['releases'], pinned: false }],
          feedMixes: [{ id: mix, title: 'Long reads for a quiet evening on the train', stream: 'home' }],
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
      path={pagePaths.home}
      accountId={discussionReaderId}
      prepareSessionOnEntry
      homeFeedFixture="reading"
      prepareFixture={prepare}
    />
  );
}

export const PersonalTabs: StoryObj<typeof meta> = {
  name: 'Switch feeds and rearrange Home',
  render: () => member(['home', 'following', club, mix, 'books', 'channels']),
};

export const PersonalDefault: StoryObj<typeof meta> = {
  name: 'Open Home directly in a personal feed',
  render: () => member([club, 'following', 'home']),
};
