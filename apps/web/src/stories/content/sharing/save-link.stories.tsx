import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import { prepareClassicBookFixture } from '../../../kernel/fake/classic-books';
import { classicBook } from '../../../kernel/fixtures/classic-books';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { ClassicBookStory, frontPageClassic } from '../../support/classic-book-story';

const meta = {
  title: 'Content/Sharing/Save to REZICS',
  id: 'pages-sharing-save-link',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Publisher: Story = {
  name: 'Create a link and preview as a visitor',
  render: () => (
    <PageStory path="/save" visitor="Signed Out" prepareFixture={prepareClassicBookFixture} previewNewTabs />
  ),
  play: async ({ canvasElement }) => {
    const input = await within(canvasElement).findByRole('textbox', { name: m.save_to_rezics_input() });
    await userEvent.type(input, classicBook(frontPageClassic).id);
    await userEvent.tab();
  },
};

export const Reader: Story = {
  name: 'Review a library change before saving',
  parameters: { admitted: ['personal_library'] },
  render: () => <ClassicBookStory query="?slot=save" />,
};
