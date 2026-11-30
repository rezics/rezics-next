import type { Meta, StoryObj } from '@storybook/react-vite';
import { LiteraryOverviewStory } from '../../support/literary-overview-story';

const meta = {
  title: 'Subjects/Literary Works/Series and Edition Overviews',
  id: 'pages-subjects-literary-work',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Series: Story = { render: () => <LiteraryOverviewStory type="schema:BookSeries" /> };
export const Edition: Story = { render: () => <LiteraryOverviewStory type="bf:Instance" /> };
