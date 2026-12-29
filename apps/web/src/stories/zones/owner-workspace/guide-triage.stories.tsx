import type { ZonePage } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { fixtureZoneId as id } from './zone-management-fixtures';
import { settingsStory } from '../settings/routed-settings';
import type { RoutedZoneFixture } from '../settings/routed-fixture';

export default {
  title: 'Zones/Owner workspace/Trail handbook',
  id: 'zones-trail-handbook',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

const labels = { en: 'Island trail handbook' };
const routes = ['', 'bay', 'cliffs', 'dunes', 'ferry', 'harbour', 'islet', 'lagoon', 'marsh', 'quarry'];
const names = ['Trailhead', 'Bay', 'Cliffs', 'Dunes', 'Ferry', 'Harbour', 'Islet', 'Lagoon', 'Marsh', 'Quarry'];
const locations = ['Market square', 'Pier', 'Shelter', 'Station', 'West gate'];
const stops = ['market', 'pier', 'shelter', 'station', 'gate'];
const pageId = (index: number) => '9ba29021-f190-4f7f-8e75-1d03ff4723' + String(index).padStart(2, '0');

function handbook(size: number): RoutedZoneFixture {
  const pages: ZonePage[] = routes.slice(0, Math.ceil(size / 10)).map((route, index) => ({
    id: pageId(index),
    route,
    document: {
      root: { props: {} },
      content: [
        { type: 'Heading', props: { id: 'title', level: 1, text: names[index]! } },
        ...['outbound', 'inbound'].map((leg, part) => ({
          type: 'LinkGrid',
          props: {
            id: leg,
            links: locations.slice(0, size === 2 ? 1 : 5).map((place, i) => {
              const stop = stops[i]!;
              const address =
                route === 'quarry'
                  ? 'transfers?focus=old-' + stop
                  : route === 'cliffs' && part === 1 && i === 4
                    ? 'old-port'
                    : index === 0 && i === 0 && part === 0
                      ? 'transfers?focus=old-market'
                      : index === 0 && part === 1 && i === 0
                        ? 'buses?focus=market'
                        : route === 'bay' && part === 0
                          ? 'jetty?focus=' + stop
                          : route === 'bay' && i === 4
                            ? 'transfers?season=autumn'
                            : (part ? 'transfers' : 'departures') + '?focus=' + stop;
              return { label: 'Meet at ' + place, href: '/zones/' + id + '/' + address };
            }),
          },
        })),
      ],
    },
  }));
  for (const route of ['departures', 'transfers'])
    pages.push({
      route,
      id: pageId(pages.length),
      ...(route === 'transfers' ? { aliases: ['buses', 'jetty'] } : {}),
      document: {
        root: { props: {} },
        content: [
          {
            type: 'Heading',
            props: { id: 'title', level: 1, text: route === 'transfers' ? 'Changing buses' : 'First departure' },
          },
          ...locations.map((text, index) => ({ type: 'Heading', props: { id: stops[index]!, level: 2, text } })),
        ],
      },
    });
  pages.sort((a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0));
  return {
    id,
    guestUnavailable: 'jetty',
    created: {
      zone: {
        id,
        labels,
        primaryLanguage: 'en',
        revision: '8',
        visibility: 'unlisted',
        navigation: pages.map(({ route }) => ({ route })),
        appearance: {},
      },
      configuration: { primaryLanguage: 'en', labels, pages, scope: [] },
      mounts: [],
    },
    guestDocument(page) {
      if (page.route !== 'transfers') return page.document;
      const document = structuredClone(page.document);
      document.content = document.content.filter((node) => node.props.id !== 'shelter');
      document.content.find((node) => node.props.id === 'pier')!.props.text = 'Ferry pier';
      return document;
    },
  };
}
export const Pocket = settingsStory(handbook(2));
export const Weekend = settingsStory(handbook(40));
export const Season = settingsStory(handbook(100));

export const CompareDestinations: StoryObj = {
  ...Weekend,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const summary = await within(canvasElement).findByText(m.zone_links_title({ count: 0 }), { selector: 'summary' });
    await userEvent.click(summary);
    const list = within(summary.closest('details')!);
    const missing = list.getByRole('button', { name: /old-market/ });
    const pier = list.getByRole('button', { name: /Meet at Pier.*departures/ });
    await userEvent.click(list.getByRole('button', { name: m.zone_guide_check() }));
    await waitFor(() => expect(pier).toBeEnabled());
    await userEvent.click(missing);
    await userEvent.keyboard('{ArrowDown}{Enter}');
    const confirmed = within(pier.closest('li')!);
    const unconfirmed = within(missing.closest('li')!);
    await expect(confirmed.getByRole('link', { name: m.zone_words_source() })).toBeVisible();
    await expect(missing).toHaveAttribute('aria-expanded', 'true');
    await expect(unconfirmed.queryByRole('link')).toBeNull();
    await userEvent.click(confirmed.getByRole('button', { name: m.zone_links_change() }));
    await userEvent.type(confirmed.getByRole('textbox'), ' east');
    await userEvent.click(missing);
    await expect(list.getByRole('textbox')).toHaveValue('Meet at Pier east');
    await userEvent.click(missing);
    await userEvent.click(unconfirmed.getByRole('button', { name: m.zone_links_change() }));
    await expect(list.getByRole('textbox')).toHaveValue('Meet at Market square');
    await userEvent.type(list.getByRole('searchbox'), 'Market');
    await expect(missing).toHaveAttribute('aria-expanded', 'false');
    await expect(list.queryByRole('textbox')).toBeNull();
  },
};
