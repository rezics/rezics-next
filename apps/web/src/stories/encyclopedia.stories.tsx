import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageStory } from './page';

const meta = {
  title: 'Catalogue/Encyclopedia',
  id: 'pages-catalogue-encyclopedia',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function directory(element: HTMLElement) {
  const main = within(await within(element).findByRole('main'));
  await expect(await main.findByRole('heading', { level: 1, name: m.wikidesk_title() })).toBeVisible();
  await expect(await main.findByRole('combobox', { name: m.wikidesk_find() })).toBeEnabled();
  await expect(main.getByRole('link', { name: m.guide_title() })).toHaveAttribute(
    'href',
    `/${getLocale()}/catalogue/definitions`,
  );
  return main;
}

export const Reader: Story = {
  render: () => <PageStory path="/catalogue" visitor="Signed Out" prepareSessionOnEntry />,
  play: async ({ canvasElement }) => {
    const main = await directory(canvasElement);
    await expect(main.queryByRole('link', { name: m.prq_title() })).toBeNull();
    await expect(main.queryByRole('link', { name: m.ctxw_title() })).toBeNull();
    await expect(main.getByRole('link', { name: m.search_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/catalogue#search`,
    );
  },
};

export const Contributor: Story = {
  render: () => <PageStory path="/catalogue" visitor="Signed In" prepareSessionOnEntry />,
  play: async ({ canvasElement }) => {
    const main = await directory(canvasElement);
    await expect(await main.findByRole('link', { name: m.ctxw_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/my/contexts`,
    );
  },
};
