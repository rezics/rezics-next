import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { dreamLine, fieldGuide, novelZoneId, summer } from '../../../kernel/fixtures/zone-catalogue';
import { seriesBooks, seriesZoneId } from '../../../kernel/fixtures/zone-examples';
import { series } from '../../../kernel/fixtures/configured-zones/rainfall-station';
import { zoneRouteHref } from '../../../zones/visit';
import { ReadingHome } from '../../feeds/home/reading-home';
import { PageStory } from '../../page';

const meta = {
  title: 'Zones/Examples/Light novels',
  id: 'zones-examples-light-novels',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'A Book Zone with one literary form across stores. Choose a shelf, follow a topic, or open the series launch to read a sample.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={'/zones/' + novelZoneId} previewNewTabs />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  name: 'Browse light novels',
};

export const CharacterBands: Story = {
  name: 'Compare lengths across the full light novel shelf',
  globals: { locale: 'en' },
  render: () => (
    <ReadingHome
      visitor="Signed In"
      path={zoneRouteHref('en', novelZoneId, '', undefined, {
        tabs: { shelves: 'all' },
        characterBands: { all: ['100k-200k', '500k-1m'] },
      }).replace(/^\/en/, '')}
    />
  ),
};

export const BooksAcrossShops: Story = {
  name: 'Browse by form across bookshops, then narrow by theme',
  globals: { locale: 'en' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const shelves = await view.findByRole('navigation', { name: 'Browse the shelves' });
    const rows = () =>
      Array.from(canvasElement.querySelectorAll<HTMLAnchorElement>('[data-slot="type-list"] a[href*="/subjects/"]'));
    const ids = () => rows().map((item) => item.pathname.split('/').at(-1));
    await waitFor(() => expect(ids().sort()).toEqual([seriesBooks[2]!.id, dreamLine.id, summer.id].sort()));
    expect(view.queryByText(fieldGuide.labels.en!)).toBeNull();
    await userEvent.click(within(shelves).getByRole('link', { name: 'Most collected' }));
    await waitFor(() => expect(ids()[0]).toBe(dreamLine.id));
    expect(ids()).toHaveLength(5);
    await userEvent.click(view.getByRole('link', { name: 'Crossing into another world' }));
    await waitFor(() => expect(ids()).toHaveLength(4));
    expect(ids()).toContain(dreamLine.id);
    expect(ids()).not.toContain(summer.id);
    await userEvent.click(rows().find((link) => link.pathname.endsWith(dreamLine.id))!);
    await view.findByRole('heading', { level: 1, name: dreamLine.labels.en! });
  },
};

export const SeriesSpotlight: Story = {
  name: 'From the Book Zone to the multilingual series feature',
  globals: { locale: 'zh-Hant' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const launch = await view.findByRole('link', { name: series.labels['zh-Hant'] });
    expect(launch).toHaveAttribute('href', '/zh-Hant/zones/' + seriesZoneId);
    await userEvent.click(launch);
    await view.findByRole('heading', { level: 1, name: series.labels['zh-Hant'] });
    expect(view.getByRole('link', { name: '線上試閱' })).toHaveAttribute(
      'href',
      '/zh-Hant/zones/' + seriesZoneId + '/sample',
    );
    expect(view.getByRole('link', { name: '購買第 3 集' })).toHaveAttribute(
      'href',
      '/zh-Hant/zones/' + seriesZoneId + '/subjects/' + seriesBooks[2]!.id,
    );
  },
};
