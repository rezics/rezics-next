import type { Meta, StoryObj } from '@storybook/react-vite';
import { LiteraryVisit } from '../../support/literary-overview-story';

const meta = {
  title: 'Subjects/Book Series/The Tide Archive',
  id: 'pages-subjects-literary-grain',
  component: LiteraryVisit,
  args: { subject: 'series', view: 'overview', visitor: true },
  parameters: { layout: 'fullscreen', controls: { disable: true } },
} satisfies Meta<typeof LiteraryVisit>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Series: Story = { name: 'Overview' };
export const Contents: Story = { name: 'Published volumes', args: { view: 'contents' } };
