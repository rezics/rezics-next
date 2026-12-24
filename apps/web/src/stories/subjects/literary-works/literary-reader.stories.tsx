import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { bookSummary, seriesVolumes } from '../../../kernel/fixtures/book-showcase';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { LiteraryVisit } from '../../support/literary-overview-story';

const meta = {
  title: 'Subjects/Literary Works/Series and Edition Overviews',
  id: 'pages-subjects-literary-work',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Series: Story = {
  render: () => <LiteraryVisit subject="series" view="overview" visitor />,
};

export const Edition: Story = {
  render: () => <LiteraryVisit subject="edition" view="overview" visitor />,
};

export const VolumeReturn: Story = {
  ...Series,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const name = bookSummary(seriesVolumes[1]!.id, getLocale()).label.value;
    const volume = await canvas.findByRole('link', { name }, { timeout: 15_000 });
    await userEvent.click(volume);
    const back = await canvas.findByRole('link', { name: m.literary_series_return() }, { timeout: 15_000 });
    await userEvent.click(back);
    await waitFor(() => expect(canvas.getByRole('link', { name })).toHaveFocus(), { timeout: 15_000 });
  },
};
