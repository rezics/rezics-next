import type { Meta, StoryObj } from '@storybook/react-vite';
import { indexExample } from '../../../kernel/fake/zone-candidates/events/index-series';
import { zoneRouteHref } from '../../../zones/visit';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { exampleId } from '../../../kernel/fake/zone-candidates/events/catalogue';
import { chooseSelectValue } from '../../support/select-option';
import { PageStory, pageReady } from '../../page';
import { expect, userEvent, waitFor, within } from 'storybook/test';

const path = '/zones/' + indexExample.zone.id;

const meta = {
  title: 'Zones/Encyclopedia/A Certain Magical Index',
  id: 'zones-encyclopedia-index',
  component: PageStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'An unofficial example using the first twenty episodes of the anime and the first five Japanese novels. The story reader gates the fictional chronology at a chosen episode. Publication dates use the calendar reader. The linked full chronicle contains spoilers.',
      },
    },
  },
  args: { path: path + '/timeline' },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      if (!canvasElement.querySelector('[data-event-subject]')) throw new Error('Waiting for the timeline');
    });
  },
} satisfies Meta<typeof PageStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {};
export const EpisodeNineteen: Story = {
  name: 'When episode 19 changes the previous day',
  args: {
    path: zoneRouteHref('en', indexExample.zone.id, 'timeline', undefined, {
      events: { through: 19, direction: 'desc' },
    }).slice('/en'.length),
  },
  parameters: {
    docs: {
      description: {
        story:
          'Spoilers through episode 19. Switch from the latest story dates to latest reveal first. A scene on August 30 changes position relative to the morning of August 31. Reduce progress to 18 to hide it again.',
      },
    },
  },
};
export const Publication: Story = { args: { path: path + '/publication' } };

export const ProgressCut: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    const sort = async (value: string) =>
      chooseSelectValue(await view.findByRole('combobox', { name: m.search_sort_label() }), value);
    const through = async (value: string) =>
      chooseSelectValue(await view.findByRole('combobox', { name: m.event_progress() }), value);
    const ids = () =>
      Array.from(canvasElement.querySelectorAll('[data-event-subject]'), (link) =>
        link.getAttribute('data-event-subject'),
      );
    await through('18');
    await waitFor(() => expect(ids()).toHaveLength(8));
    await sort('desc');
    await waitFor(() => expect(ids()[0]).toBe(exampleId(521)));
    expect(ids()).not.toContain(exampleId(520));
    await through('19');
    await waitFor(() => expect(ids().slice(0, 3)).toEqual([522, 521, 520].map(exampleId)));
    await sort('reveal-desc');
    await waitFor(() => expect(ids().slice(0, 3)).toEqual([522, 520, 521].map(exampleId)));
    const row = canvasElement.querySelector('[data-event-subject="' + exampleId(520) + '"]')!.closest('li')!;
    const name = getLocale().startsWith('zh') ? '最后之作' : 'Last Order';
    await userEvent.click(within(row).getByRole('link', { name: m.event_filter_by({ name }) }));
    await waitFor(() => expect(ids()).toEqual([exampleId(520)]));
    await through('18');
    await waitFor(() => expect(ids()[0]).toBe(exampleId(521)));
    expect(canvasElement.textContent).not.toContain(name);
    expect(canvasElement.innerHTML).not.toContain(exampleId(411));
  },
};
