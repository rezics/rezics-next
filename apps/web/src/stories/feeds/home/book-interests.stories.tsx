import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareBookTopics } from '../../../kernel/fake/book-topics';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import { prepareInterestPicker } from '../../../kernel/fake/interest-picker';
import { prepareRoutedReadingFixture, readingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { crossingId, ghostId, courierId, novelZoneId, schemeId } from '../../../kernel/fixtures/zone-catalogue';
import { defaultSidebar } from '../../../shell/sidebar-model';
import { PageStory, pagePaths } from '../../page';

const meta = {
  title: 'Feeds/Home/Book interests',
  id: 'feeds-book-interests',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
const id = '0193ca00-0000-7000-8000-000000000150';
const interests = [
  { property: 'schema:keywords' as const, scheme: schemeId, concept: crossingId, label: 'Doorway between worlds' },
  { property: 'schema:keywords' as const, scheme: schemeId, concept: courierId, label: 'Messenger' },
  { property: 'schema:keywords' as const, scheme: schemeId, concept: ghostId, label: 'Ghost guide' },
];

function member(path: string, mode: 'start' | 'saved' | 'selected' | 'withdrawn' | 'separate' = 'selected') {
  function prepare() {
    const requests = prepareStoryServerRequests();
    const topics = prepareBookTopics();
    const picker = prepareInterestPicker();
    const preferences = prepareRoutedReadingFixture(
      discussionReaderId,
      readingFixture('default', {
        sidebar: {
          ...defaultSidebar,
          interests:
            mode === 'start'
              ? []
              : mode === 'separate'
                ? [interests[1]!, { ...interests[0]!, property: 'schema:genre' }]
                : interests,
          ...(mode === 'saved' || mode === 'withdrawn'
            ? {
                topicFeeds: [
                  {
                    id,
                    title: 'Travellers between worlds',
                    pinned: true,
                    terms: interests.slice(0, 1),
                    ...(mode === 'withdrawn' ? { zone: { id: novelZoneId, route: '', node: 'departed' } } : {}),
                  },
                ],
                feedTabs: ['home', 'following', id],
              }
            : {}),
        },
      }),
    );
    return () => {
      preferences();
      picker();
      topics();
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

export const Choose: StoryObj<typeof meta> = {
  name: 'Choose from a Zone’s tags',
  render: () => member('/zones/' + novelZoneId, 'start'),
};
export const Zone: StoryObj<typeof meta> = {
  name: 'Themes on the current light novel shelf',
  render: () => member('/zones/' + novelZoneId),
};
export const Books: StoryObj<typeof meta> = {
  name: 'Explore across the catalogue',
  render: () => member('/books'),
};
export const Separate: StoryObj<typeof meta> = {
  name: 'A tag and a genre with no shared works',
  render: () => member('/books', 'separate'),
};
export const Home: StoryObj<typeof meta> = {
  name: 'Switch from For You into a topic',
  render: () => member(pagePaths.home, 'saved'),
};
export const Saved: StoryObj<typeof meta> = {
  name: 'Reopen a topic on Home',
  render: () => member('/feeds/' + id, 'saved'),
};
export const Withdrawn: StoryObj<typeof meta> = {
  name: 'A Zone removed the original list',
  render: () => member('/feeds/' + id, 'withdrawn'),
};
