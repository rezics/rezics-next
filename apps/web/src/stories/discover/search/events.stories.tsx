import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import { PageStory } from '../../page';
import { eventCurator, prepareEventPickers } from '../../../kernel/fake/zone-candidates/events/pickers';
import { contextId, problemFilter } from '../../../kernel/fake/zone-candidates/events/mathematics';
import { eventHref } from '../../../search/events/address';
import { eventCollectionId } from '../../../kernel/fake/zone-candidates/events/catalogue';
import { m } from '../../../paraglide/messages.js';

const meta = {
  title: 'Discover/Search/Events',
  id: 'pages-discover-events',
  component: PageStory,
  parameters: {
    layout: 'fullscreen',
    admitted: [...defaultStoryAdmissions, 'search', 'search_advanced', 'knowledge_notebook.owned_list'],
    docs: {
      description: {
        component:
          'The event reader uses the same dated entries as the History of Mathematics and A Certain Magical Index Zones. The examples are local fixtures.',
      },
    },
  },
  args: { path: '/search/events', accountId: eventCurator, prepareFixture: prepareEventPickers },
} satisfies Meta<typeof PageStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Calendar: Story = {
  name: 'All calendar events',
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('list', { name: m.event_title() })).toBeVisible();
  },
};
export const Collection: Story = {
  name: 'Fermat · 1993–1995',
  args: { path: '/search/events?collection=' + eventCollectionId + '&from=1993&to=1995' },
};

export const ResearchProblem: Story = {
  name: 'Mathematics · Problem studied',
  args: {
    path: eventHref('en', { scope: { axis: 'calendar', contextId } }, { relations: [problemFilter] }).slice(
      '/en'.length,
    ),
  },
};
