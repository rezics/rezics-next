import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { LiteraryOverviewStory } from '../../support/literary-overview-story';

const meta = {
  title: 'Book/Components/Overview',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Book: Story = {
  parameters: { __id: 'pages-subjects-literary-work--book' },
  render: () => <LiteraryOverviewStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 1, name: 'The Little Prince' });
    await expect(canvasElement.querySelector('[data-slot="subject-header"] [data-slot="cover"]')).not.toBeNull();
    await expect(canvasElement.querySelector('[data-slot="literary-window"]')).toBeNull();
  },
};
