import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  dualStoreGame,
  games,
  otherStoreGame,
  platformSubjectId,
  platformZoneId,
} from '../../../kernel/fixtures/zone-examples';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { prepareZoneDirectoryStory } from '../../../kernel/fake/zone-directory';

const meta = {
  title: 'Zones/Examples/Tidepool Games',
  id: 'zones-examples-platform-index',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A fictional game store index. The Zone uses the saved game/all scope and one platform filter per list. The linked stores and catalogue observations are examples.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareFixture={prepareZoneDirectoryStory}
      path={`/zones/${platformZoneId}`}
      previewNewTabs
    />
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Store: Story = {
  name: 'Browse the store',
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const title = (game: (typeof games)[number]) => pickText(game.labels, getLocale()).text;
    const first = await view.findByRole('link', { name: new RegExp(title(games[0]!)) });
    expect(first).toHaveAttribute('href', `/${getLocale()}/zones/${platformZoneId}/subjects/` + games[0]!.id);
    expect(view.getAllByRole('link', { name: new RegExp(title(dualStoreGame)) })).toHaveLength(1);
    expect(view.queryByText(title(otherStoreGame))).toBeNull();
  },
};

export const ListTabs: Story = {
  name: 'Compare both catalogue orders on one page',
  globals: { locale: 'en' },
  render: () => (
    <PageStory
      visitor="Signed Out"
      prepareFixture={prepareZoneDirectoryStory}
      path={`/zones/${platformZoneId}/titles`}
      previewNewTabs
    />
  ),
};

export const RankedReleases: Story = {
  name: 'Sort, narrow by year and return from a two-store game',
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const home = `/en/zones/${platformZoneId}`;
    const rows = () => [
      ...canvasElement.querySelectorAll<HTMLAnchorElement>('[data-slot="type-list"] a[href*="/subjects/"]'),
    ];
    const order = () => rows().map((link) => link.pathname.split('/').at(-1));
    const ranked = await view.findByRole('link', { name: 'Most collected' });
    expect(ranked).toHaveAttribute('href', home + '/popular');
    await userEvent.click(ranked);
    await waitFor(() => expect(rows()[0]).toHaveTextContent('Kite Courier'));
    expect(rows()[1]).toHaveTextContent('Skyward Rails');
    expect(order()).not.toContain(otherStoreGame.id);

    const recent = view.getByRole('link', { name: 'Released since 2025' });
    const address = home + '/recent/popular';
    expect(recent).toHaveAttribute('href', address);
    recent.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(rows()[1]).toHaveTextContent('Orbital Café');
    expect(rows()[2]).toHaveTextContent('Lantern Circuit');
    const before = order();
    const game = rows()[0]!;
    const via = new URLSearchParams({ via: address });
    expect(game).toHaveAttribute('href', home + '/subjects/' + dualStoreGame.id + '?' + via);
    await userEvent.click(game);
    await view.findByRole('heading', { name: dualStoreGame.labels.en, level: 1 });
    await userEvent.click(await view.findByRole('button', { name: m.offer_buy() }));
    const menu = within(canvasElement.ownerDocument.body);
    await menu.findByRole('link', { name: /Keel Arcade.*keel\.example/ });
    await menu.findByRole('link', { name: /Tidepool Games.*tidepool\.example/ });
    await userEvent.keyboard('{Escape}');
    const back = await view.findByRole('link', { name: m.zone_subject_return({ name: 'Popular' }) });
    expect(back).toHaveAttribute('href', address);
    await userEvent.click(back);
    await waitFor(() => expect(order()).toEqual(before));
    await userEvent.click(view.getByRole('link', { name: 'All release years' }));
    await waitFor(() => expect(rows()).toHaveLength(6));
    expect(rows()[0]).toHaveTextContent('Kite Courier');
    expect(rows()[1]).toHaveTextContent('Skyward Rails');
  },
};

export const PlatformEntry: Story = {
  name: 'From the curated store to the platform and its software',
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const entry = await view.findByRole('link', { name: 'About the platform' });
    expect(entry).toHaveAttribute('href', '/en/subjects/' + platformSubjectId);
    await userEvent.click(entry);
    const clients = await view.findByRole('link', { name: m.subject_platform_clients() });
    const overview = within(canvasElement.querySelector<HTMLElement>('[data-slot="platform-overview"]')!);
    expect(overview.getByText('Tidepool Cooperative')).toBeVisible();
    expect(overview.getByRole('link', { name: m.subject_platform_listings() })).toBeVisible();
    await userEvent.click(clients);
    await view.findByRole('link', { name: /Tidepool Desktop/ });
    await expect(canvasElement.querySelector('main [data-search-constraints]')).toHaveTextContent('Tidepool Games');
    expect(view.queryByText(dualStoreGame.labels.en)).toBeNull();
  },
};
