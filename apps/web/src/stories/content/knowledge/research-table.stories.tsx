import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import { tableCopy } from '../../../knowledge/table/copy';
import { defaultView, emptyTable, type ResearchTable } from '../../../knowledge/table/records';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Content/Knowledge/Research table',
  id: 'pages-knowledge-table',
  parameters: {
    layout: 'fullscreen',
    admitted: [],
    docs: {
      description: {
        component:
          'Private file visit. Add two sources with the same title, change one status on the board and reopen a downloaded table.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const crossings: ResearchTable = {
  ...emptyTable,
  nextId: 15,
  properties: [
    { key: 'p1', name: 'Witnesses', type: 'count' },
    { key: 'p2', name: 'Evidence', type: 'choice', options: ['Direct', 'Indirect'] },
  ],
  views: [
    {
      name: 'Witness accounts',
      view: { ...defaultView, sort: 'p1', descending: true, group: 'p2', board: true, where: { p1: 1 } },
    },
    { name: 'Source register', view: defaultView },
  ],
  rows: [
    {
      title: 'Letters from the islands',
      source: 'R. Sato · field diary, p. 54',
      year: 1954,
      finding: 'The ferry left at dawn. Compare this with the logbook.',
      status: 'queue',
      id: 1,
      answers: { p1: 2, p2: 'Direct' },
    },
    {
      title: 'Letters from the islands',
      source: 'L. Rivera · revised edition, p. 19',
      year: 1978,
      finding: 'An extra stop appears only in the second edition.',
      status: 'reading',
      id: 2,
      answers: { p1: 1, p2: 'Indirect' },
    },
    {
      title: 'Port registry',
      source: 'Archive 3 / folio 4',
      year: 1954,
      finding: 'No passenger list for 4 March.',
      status: 'cited',
      id: 3,
    },
    {
      title: 'Crossings in winter',
      source: 'Interview 8 · 12:26',
      year: 1984,
      finding: 'The fog lifted at noon.',
      status: 'reading',
      id: 4,
      answers: { p1: 3, p2: 'Indirect' },
    },
    {
      title: 'Coastal weather atlas',
      source: 'Map 218',
      year: 1953,
      finding: 'Compare the channel marks.',
      status: 'queue',
      id: 5,
    },
    {
      title: 'The missing pier',
      source: 'Public works plans',
      year: 1956,
      finding: 'Relocated in May.',
      status: 'queue',
      id: 6,
    },
    {
      title: 'Tide tables',
      source: 'Sheet 23',
      year: 1954,
      finding: 'Mean high water at 11:15.',
      status: 'cited',
      id: 7,
      answers: { p1: 1 },
    },
    {
      title: 'The ferry at dusk',
      source: 'Harbour museum · postcard 6',
      year: null,
      finding: 'Date uncertain.',
      status: 'queue',
      id: 8,
    },
    { title: 'Harbour views', source: 'Photo 2', year: 1962, finding: 'Second pier in view.', status: 'cited', id: 9 },
    { title: 'Spare parts', source: 'Crew inventory p. 80', year: 1954, finding: '', status: 'reading', id: 10 },
    {
      title: 'Names and places',
      source: 'Travel guide · p. 29',
      year: 1963,
      finding: 'Later spelling of the harbour name.',
      status: 'reading',
      id: 11,
    },
    { title: 'Storms on the coast', source: 'Public records 302', year: 1990, finding: '', status: 'queue', id: 12 },
    {
      title: 'The crossing',
      source: 'Pilot’s log · 4 March',
      year: 1954,
      finding: 'Ten witnesses on board. Only one mentions the lighthouse.',
      status: 'queue',
      id: 13,
      answers: { p1: 10, p2: 'Direct' },
    },
    {
      title: 'The crossing',
      source: 'Ship’s log',
      year: 1955,
      finding: 'A newspaper clipping.',
      status: 'cited',
      id: 14,
    },
  ],
};

export const ReopenedBoard: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Open the source register to find the pilot’s log on page two. Recall Witness accounts to rank it first, change its evidence and undo.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async ({ canvas, canvasElement }) => {
    const copy = tableCopy[getLocale()];
    await canvas.findByRole('button', { name: copy.open });
    const picker = canvas.getByLabelText(copy.open, { selector: 'input' });
    const file = new File([JSON.stringify(crossings)], 'Crossings.json', { type: 'application/json' });
    await userEvent.upload(picker, file);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: copy.open }));
    await canvas.findByText('Pilot’s log · 4 March');
  },
};

export const Start: Story = {
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
};
