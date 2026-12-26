import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { selectBookListReview } from '../../../kernel/fake/a-collection-review';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import { fantasyBookCondition } from '../../../kernel/fake/search-link';
import { defaultSidebar } from '../../../shell/sidebar-model';
import { prepareRoutedReadingFixture, readingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { PageStory } from '../../page';

const meta = {
  title: 'Feeds/Home/Search feeds',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

function prepare() {
  const requests = prepareStoryServerRequests();
  const preferences = prepareRoutedReadingFixture(discussionReaderId);
  selectBookListReview('large');
  return () => {
    selectBookListReview(undefined, false);
    preferences();
    requests();
  };
}

function member(query: Record<string, string>) {
  return (
    <PageStory
      visitor="Signed In"
      path={`/search?${new URLSearchParams(query)}`}
      accountId={discussionReaderId}
      prepareSessionOnEntry
      prepareFixture={prepare}
    />
  );
}

export const Advanced: StoryObj<typeof meta> = {
  name: 'Save, read and refine a Book search',
  render: () => member({ condition: JSON.stringify(fantasyBookCondition), language: 'en' }),
};

export const Refine: StoryObj<typeof meta> = {
  name: 'Interpret an exclusion before saving',
  render: () => member({ q: '我想看点建筑，但不要二次元', syntax: 'advanced' }),
};

export const Spelling: StoryObj<typeof meta> = {
  name: 'Correct a Book title and keep its filters',
  render: () => member({ q: 'The Atlas of Quiet Harbuors', type: 'schema:Book', syntax: 'advanced' }),
};

const closed = {
  id: '0193ca00-0000-7000-8000-000000000107',
  title: 'Club reading',
  pinned: true,
  query: new URLSearchParams({
    filter: JSON.stringify({ collection: { id: '0193ca00-0000-7000-8000-000000000111' } }),
    q: 'Mira closed',
  }).toString(),
};

function prepareClosed() {
  const requests = prepareStoryServerRequests();
  const preferences = prepareRoutedReadingFixture(
    discussionReaderId,
    readingFixture('default', {
      sidebar: { ...defaultSidebar, feedTabs: ['home', 'following', closed.id], searchFeeds: [closed] },
    }),
  );
  return () => {
    preferences();
    requests();
  };
}

export const Closed: StoryObj<typeof meta> = {
  name: 'Reopen a closed Collection search',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/feeds/${closed.id}`}
      accountId={discussionReaderId}
      prepareSessionOnEntry
      prepareFixture={prepareClosed}
    />
  ),
};
