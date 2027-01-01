import type { Meta, StoryObj } from '@storybook/react-vite';
import { mathematicsExample } from '../../../kernel/fake/zone-candidates/events/mathematics';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { languageIndex } from '../../../kernel/fake/zone-candidates/events/catalogue';
import { chooseSelectValue } from '../../support/select-option';
import { PageStory, pageReady } from '../../page';
import { expect, userEvent, waitFor, within } from 'storybook/test';

const path = '/zones/' + mathematicsExample.zone.id;

const meta = {
  title: 'Zones/Discovery/History of Mathematics',
  id: 'zones-discovery-mathematics',
  component: PageStory,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'An example of an automatic topic index and a curated Collection. Dates, links and citations come from an authored bilingual fixture. Both pages use the Zone timeline reader. This preview grants no public source access.',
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

export const Home: Story = {
  name: 'History of mathematics',
};
export const Fermat: Story = {
  name: 'Fermat’s Last Theorem',
  args: { path: path + '/collection' },
};

export const UncertainYear: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const view = within(canvasElement);
    await view.findByRole('combobox', { name: m.search_sort_label() });
    async function filters() {
      if (!view.queryByRole('combobox', { name: m.event_time() })) {
        await userEvent.click(await view.findByText(m.search_filters(), { exact: false, selector: 'button' }));
      }
    }
    await filters();
    await chooseSelectValue(await view.findByRole('combobox', { name: m.event_time() }), 'year');
    await userEvent.type(await view.findByRole('textbox', { name: m.event_one_year() }), '-300');
    await userEvent.click(view.getByRole('button', { name: m.search_apply() }));
    await expect(await view.findByText(m.event_empty())).toBeVisible();
    await filters();
    await userEvent.click(await view.findByRole('checkbox', { name: m.event_approximate() }));
    await userEvent.click(view.getByRole('button', { name: m.search_apply() }));
    const first = () =>
      view.findByRole('link', {
        name: mathematicsExample.timelines[0]!.entries[0]!.labels[languageIndex(getLocale())],
      });
    const entry = await first();
    expect(canvasElement.querySelectorAll('[data-event-subject]')).toHaveLength(1);
    await userEvent.click(entry);
    await userEvent.click(await view.findByRole('link', { name: m.zone_subject_return({ name: m.event_title() }) }));
    await waitFor(async () => expect(await first()).toHaveFocus());
  },
};
