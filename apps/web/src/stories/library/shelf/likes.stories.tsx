import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageStory } from '../../page';
import { likeVisit } from '../../support/like-visit';

const meta = { title: 'Library/Entries/Likes', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;
const reader = likeVisit('after-hidden');

/** The account default is now public. The first change takes effect but its acknowledgement is lost. */
export const SavedLikes: StoryObj<typeof meta> = {
  render: () => <PageStory visitor="Signed In" {...reader} path="/library/records?kind=likes" />,
};
