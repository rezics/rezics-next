import { pickZoneName } from '@rezics/composition/display';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { prepareZoneDirectoryStory } from '../kernel/fake/zone-directory';
import { editions } from '../kernel/fake/zone-static-editions';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageStory, pageReady } from './page';

const meta = {
  title: 'Community/Zones/Zone Directory',
  id: 'pages-community-zones-directory',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: { component: 'Fictional reading rooms served by the directory fixture for this review.' },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/zones" prepareFixture={prepareZoneDirectoryStory} />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Directory: Story = {
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const canvas = within(canvasElement);
    const heading = m.zone_directory_heading();
    await expect(await canvas.findByRole('heading', { name: heading, level: 1 })).toBeVisible();
    const list = await canvas.findByRole('list', { name: heading });
    expect(within(list).getAllByRole('link')).toHaveLength(4);
  },
};

export const ContinueAndOpen: Story = {
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const canvas = within(canvasElement);
    const next = await canvas.findByRole('link', { name: m.zone_directory_next_page() });
    await userEvent.click(next);
    const anime = pickZoneName({ labels: editions.anime.name, primaryLanguage: 'en' }, getLocale());
    await expect(await canvas.findByRole('link', { name: anime.text })).toBeVisible();
    const first = await canvas.findByRole('link', { name: m.zone_directory_first_page() });
    await userEvent.click(first);
    await expect(await canvas.findByRole('link', { name: m.zone_directory_next_page() })).toBeVisible();
    const book = pickZoneName({ labels: editions.book.name, primaryLanguage: 'en' }, getLocale());
    const link = await canvas.findByRole('link', { name: book.text });
    expect(within(link).getByText(book.text)).toHaveAttribute('lang', book.lang);
    await userEvent.click(link);
    await expect(await canvas.findByRole('heading', { name: book.text, level: 1 })).toBeVisible();
  },
};
