import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageStory } from '../../page';

type Entry = '/books' | '/audiences?purpose=reviews';

const meta = {
  title: 'Site Shell/Navigation/Global Destinations',
  parameters: { layout: 'fullscreen' },
  render: ({ entry }: { entry: Entry }) => <PageStory visitor="Signed Out" path={entry} />,
} satisfies Meta<{ entry: Entry }>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BookCatalogue: Story = { args: { entry: '/books' } };
export const BoardReviews: Story = { args: { entry: '/audiences?purpose=reviews' } };
