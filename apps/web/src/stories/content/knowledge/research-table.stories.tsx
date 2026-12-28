import type { Meta, StoryObj } from '@storybook/react-vite';
import { userEvent, within } from 'storybook/test';
import { prepareStoryServerRequests, setStoryRequestContext } from '../../../../.storybook/react-start';
import { knowledgeCreateAccount } from '../../../kernel/fake/knowledge-create-entry';
import { tableNotes } from '../../../kernel/fake/knowledge-table-notes';
import { tableCopy } from '../../../knowledge/table/copy';
import { csvCopy } from '../../../knowledge/table/csv-copy';
import { defaultView, emptyTable, type ResearchTable } from '../../../knowledge/table/records';
import { getLocale } from '../../../paraglide/runtime.js';
import { prepareTableLibrary } from '../../../kernel/fake/knowledge-tables';
import { viewerExposureQuery } from '../../../kernel/viewer-exposure';
import { browserObservation } from '../../../reader/lifetime/index';
import { sessionQuery } from '../../../session/query';
import { PageStory, type PageStoryContext } from '../../page';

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

function prepareNotes(renamed: boolean) {
  return () => {
    const releaseRequests = prepareStoryServerRequests();
    const release = tableNotes(renamed);
    return () => {
      release();
      releaseRequests();
    };
  };
}
const original = prepareNotes(false);
const renamed = prepareNotes(true);
const admitted = ['knowledge_document.private_read', 'knowledge_notebook.owned_list', 'knowledge_notebook.outline'];

const accountOperations = [
  ...admitted,
  'knowledge_table.list',
  'knowledge_table.read',
  'knowledge_table.create',
  'knowledge_table.revise',
  'knowledge_table.rename',
  'knowledge_table.delete',
];

function accountFixture() {
  const releaseNotes = original();
  const releaseTables = prepareTableLibrary({ ...crossings, views: [...crossings.views!].reverse() });
  return () => {
    releaseTables();
    releaseNotes();
  };
}

function accountEvents({ queryClient, router }: PageStoryContext) {
  // Simulate the document receiving a renewed session, a withdrawn grant or a different user.
  function update(event: KeyboardEvent) {
    if (!event.altKey || !event.shiftKey || !['KeyR', 'KeyL', 'KeyU'].includes(event.code)) return;
    event.preventDefault();
    if (event.code === 'KeyR') queryClient.setQueryData(sessionQuery.queryKey, (state) => state && { ...state });
    else if (event.code === 'KeyU') {
      const subject = '0192f3a0-6c1e-7b2a-9d4e-000000000182';
      setStoryRequestContext({ visitor: 'Signed In', accountId: subject, url: router.state.location.publicHref });
      queryClient.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject, csrfToken: crypto.randomUUID() });
    }
    const viewer = browserObservation(queryClient).getSnapshot();
    if (viewer.state === 'signed-in' && event.code !== 'KeyR')
      queryClient.setQueryData(viewerExposureQuery(viewer.observation).queryKey, {
        subject: viewer.observation.subject,
        admitted: [],
      });
  }
  window.addEventListener('keydown', update, true);
  return () => window.removeEventListener('keydown', update, true);
}

export const AccountTables: Story = {
  parameters: {
    admitted: accountOperations,
    docs: {
      description: {
        story:
          'Choose In my account and open Island crossings. Save a board and return through My tables. A second Island crossings is on the next page. The first applied edit loses its response once. Another visit edits Winter timetable first. Alt+Shift+R renews the session, Alt+Shift+L removes read access and Alt+Shift+U changes accounts. Reloading resets this synthetic library.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      prepareSessionOnEntry
      credentialMode="session"
      path="/knowledge?view=table"
      prepareFixture={accountFixture}
      onReady={accountEvents}
    />
  ),
};

export const NotebookSources: Story = {
  parameters: {
    admitted,
    docs: {
      description: {
        story:
          'On record #2 choose the second Crossing in Island crossings. Cite passage seven. Link another record to the live note. Keep the file with private IDs and reopen it in Renamed Source.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      prepareSessionOnEntry
      credentialMode="session"
      path="/knowledge?view=table"
      prepareFixture={original}
    />
  ),
  play: ReopenedBoard.play!,
};

export const RenamedSource: Story = {
  parameters: {
    admitted,
    docs: {
      description: {
        story:
          'Open a file from Notebook Sources. Check the same passage against the renamed note and compare it with the live reference.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      prepareSessionOnEntry
      credentialMode="session"
      path="/knowledge?view=table"
      prepareFixture={renamed}
    />
  ),
};

export const Spreadsheet: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Map the second Name to Title, Notes to Finding and Date to a new text property. Fix or skip the last count. Add the records and return to Witness accounts to compare the two logs. Keep a JSON copy.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async (context) => {
    await ReopenedBoard.play!(context);
    const { canvas } = context;
    const words = csvCopy[getLocale()];
    await userEvent.click(await canvas.findByRole('button', { name: words.action }));
    const picker = await canvas.findByLabelText(words.choose, { selector: 'input' });
    const csv = [
      'Name,Name,Source,Date,Notes,Witnesses,Evidence',
      '"Sato, R.",The crossing,Notebook A,03/04/1954,"Fog at dawn.\nCompare ""East pier"".",2,Direct',
      'Rivera,The crossing,Notebook B,04/03/1954,Second interview,12,Direct',
      'Liu,At the docks,Letter 3,1955,Estimate,0,Indirect',
      'Rivera,After the crossing,Postcard,1955,Unconfirmed,1,Indirect',
      'Liu,At the docks,Letter 4,1956,Revised estimate,several,Direct',
    ].join('\r\n');
    await userEvent.upload(picker, new File([csv], 'Fieldwork.csv', { type: 'text/csv' }));
    await canvas.findByRole('heading', { name: words.map });
  },
};

export const ListingReport: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Two copies of Dunes share a title and disagree with a bookseller’s report. Change Separator to Tab. Match seller-sku to Source or page and quantity to Expected. Compare 007 and 7 on the second page of stock. Discard the proposals to keep the original counts.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async ({ canvas, canvasElement }) => {
    const stock: ResearchTable = {
      ...emptyTable,
      nextId: 15,
      properties: [{ key: 'p1', name: 'Expected', type: 'count' }],
      rows: Array.from({ length: 14 }, (_, i) => ({
        id: i + 1,
        title: i < 12 ? 'Island Review · Vol. ' + (i + 1) : 'Dunes',
        source: i < 12 ? 'IR-' + (i + 1) : i === 12 ? '007' : '7',
        finding: i === 12 ? 'Donated' : 'In stock',
        status: 'queue',
        year: null,
        answers: { p1: i === 12 ? 0 : 1 },
      })),
    };
    const copy = tableCopy[getLocale()];
    const words = csvCopy[getLocale()];
    await canvas.findByRole('button', { name: copy.open });
    await userEvent.upload(
      canvas.getByLabelText(copy.open, { selector: 'input' }),
      new File([JSON.stringify(stock)], 'Stock.json', { type: 'application/json' }),
    );
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: copy.open }));
    await canvas.findByText('IR-1');
    await userEvent.click(canvas.getByRole('button', { name: words.action }));
    const report = [
      'seller-sku\tquantity',
      '007\t1',
      '7\t0',
      ...stock.rows.slice(0, 12).map((row) => row.source + '\t1'),
    ];
    const picker = await canvas.findByLabelText(words.choose, { selector: 'input' });
    await userEvent.upload(picker, new File([report.join('\r\n')], 'ActiveListings.txt', { type: 'text/plain' }));
    await canvas.findByRole('combobox', { name: '1 · seller-sku quantity' });
  },
};

export const SemicolonFile: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Recover the rejected file by choosing Semicolon. Check the quoted punctuation, line break and leading zeros before adding both records.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async ({ canvas }) => {
    const words = csvCopy[getLocale()];
    await userEvent.click(await canvas.findByRole('button', { name: words.action }));
    const picker = await canvas.findByLabelText(words.choose, { selector: 'input' });
    const rows = [
      'title;source;finding',
      'Dunes;007;"Don, 2025; rayon ""Mer""\r\nExemplaire signé."',
      'Dunes;7;En stock',
    ];
    await userEvent.upload(picker, new File([rows.join('\r\n')], 'Exemplaires.csv', { type: 'text/csv' }));
    await canvas.findByText(words.bad, { exact: false });
  },
};

function handoffTable(): ResearchTable {
  return {
    ...crossings,
    properties: [
      ...crossings.properties!,
      { key: 'p3', name: 'Register', type: 'text' },
      { key: 'p4', name: 'Private contact', type: 'text' },
    ],
    views: [{ name: 'Field notes', view: { ...defaultView, where: { p3: 'Field' }, sort: 'year', descending: true } }],
    rows: crossings.rows.map((row) => ({
      ...row,
      answers: { ...row.answers, p3: row.id === 3 ? 'Desk' : 'Field', p4: '@field-editor' },
      ...(row.id === 13 && {
        source: '00017',
        finding: 'Fog, then sun.\nSee "Pier B", page 4.',
        reference: {
          notebookId: '0192f3a0-6c1e-7b2a-9d4e-000000000701',
          target: { kind: 'document' as const, documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000711' },
        },
      }),
      ...(row.id === 14 && { source: '00018' }),
      ...(row.id === 8 && { finding: '=2+3' }),
    })),
  };
}

export const TableHandoff: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Export the 13 field records in date order. Put Source before Title and include Finding. Check both crossings and the final formula-like entry. Leave Private contact and the notebook reference out. Import the download in Start.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async ({ canvas, canvasElement }) => {
    const table = handoffTable();
    const copy = tableCopy[getLocale()];
    await canvas.findByRole('button', { name: copy.open });
    const picker = canvas.getByLabelText(copy.open, { selector: 'input' });
    await userEvent.upload(picker, new File([JSON.stringify(table)], 'Research.json', { type: 'application/json' }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: copy.open }));
    await canvas.findByText('00017');
  },
};

export const UnreadLogs: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'In Totals, summarize Title and open Rows with repeats. Compare #1, #13 and #14 from two pages. Return and select #13, then switch to Board and select #14 on page two. Review a change to Cited. Keep the file with the private reference, undo and check both logs again. Leave #1 untouched.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async ({ canvas, canvasElement }) => {
    const table = handoffTable();
    table.views = [
      { name: 'Unread logs', view: { ...defaultView, status: 'queue' } },
      { name: 'All sources', view: { ...defaultView, board: true } },
    ];
    table.rows = table.rows.map((row) => ({
      ...row,
      title: [1, 13, 14].includes(row.id) ? 'The crossing from the islands to the mainland' : row.title,
      status: row.id === 3 ? 'reading' : 'queue',
    }));
    const copy = tableCopy[getLocale()];
    await canvas.findByRole('button', { name: copy.open });
    const picker = canvas.getByLabelText(copy.open, { selector: 'input' });
    await userEvent.upload(picker, new File([JSON.stringify(table)], 'Logs.json', { type: 'application/json' }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: copy.open }));
    await canvas.findByText('00017');
  },
};

export const PassengerTotals: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Choose Totals to reconcile the 1954 logs. The last log has an unassigned route. Follow the largest count there, correct it, undo and compare with the literal No value option. The 1955 survey stays out.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async ({ canvas, canvasElement }) => {
    const table: ResearchTable = {
      ...emptyTable,
      nextId: 17,
      properties: [
        { key: 'p1', name: 'Passengers', type: 'count' },
        { key: 'p2', name: 'Route', type: 'choice', options: ['East', 'West', 'No value'] },
      ],
      views: [
        { name: '1954 survey', view: { ...defaultView, year: '1954', sort: 'title', board: true, group: 'p2' } },
        { name: 'All logs', view: defaultView },
      ],
      rows: Array.from({ length: 16 }, (_, i) => ({
        id: i + 1,
        title: `Crossing ${String(i + 1).padStart(2, '0')}`,
        source: `Port register · folio ${73 + i}`,
        year: i === 15 ? 1955 : 1954,
        status: i % 2 ? 'cited' : 'reading',
        finding: i === 14 ? 'Check the digit count against the handwritten manifest.' : '',
        answers: {
          ...(i === 12 ? {} : { p1: i === 14 ? 999999999 : i * 7 }),
          ...(i === 14 ? {} : { p2: i === 13 ? 'No value' : i % 2 ? 'East' : 'West' }),
        },
      })),
    };
    const copy = tableCopy[getLocale()];
    await canvas.findByRole('button', { name: copy.open });
    await userEvent.upload(
      canvas.getByLabelText(copy.open, { selector: 'input' }),
      new File([JSON.stringify(table)], 'Survey.json', { type: 'application/json' }),
    );
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: copy.open }));
    await canvas.findByText('Crossing 01');
  },
};

export const ReadingGroups: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Check #1, #2, #3 and both logs on page two. Switch to Unread logs and review Sessions. Fill blanks with 3 while keeping zero, check the hidden record, then undo. Try Reading group and the custom Status option named No value.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async ({ canvas, canvasElement }) => {
    const table = handoffTable();
    table.properties = [
      { key: 'p1', name: 'Sessions', type: 'count' },
      { key: 'p2', name: 'Status', type: 'choice', options: ['New', 'Discussed', 'No value'] },
      { key: 'p3', name: 'Reading group', type: 'text' },
      { key: 'p4', name: 'Private contact', type: 'text' },
    ];
    table.views = [
      { name: 'All sources', view: defaultView },
      { name: 'Unread logs', view: { ...defaultView, status: 'queue', board: true, group: 'p2' } },
    ];
    table.rows = table.rows.map((row) => ({
      ...row,
      title: row.id === 1 ? 'The crossing' : row.title,
      status: row.id === 3 ? 'reading' : 'queue',
      answers: {
        ...(row.id === 1 ? { p1: 0, p2: 'New', p3: 'Tuesday' } : row.id === 2 ? { p1: 3, p2: 'No value' } : {}),
        p4: '@field-editor',
      },
    }));
    const copy = tableCopy[getLocale()];
    await canvas.findByRole('button', { name: copy.open });
    await userEvent.upload(
      canvas.getByLabelText(copy.open, { selector: 'input' }),
      new File([JSON.stringify(table)], 'Editions.json', { type: 'application/json' }),
    );
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: copy.open }));
    await canvas.findByText('Tuesday');
  },
};

export const WeeklySourceReview: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Switch from Survey to Weekly review. The logs need an interviewer but already have a count and an evidence label. Follow the second page, fill the last interview, undo, then export Current results.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async ({ canvas, canvasElement }) => {
    const survey = { ...defaultView, year: '1954', sort: 'title' as const };
    const table: ResearchTable = {
      ...emptyTable,
      nextId: 20,
      properties: [
        { key: 'p1', name: 'Witnesses', type: 'count' },
        { key: 'p2', name: 'Evidence', type: 'choice', options: ['Direct', 'No value', 'Indirect'] },
        { key: 'p3', name: 'Interviewer', type: 'text' },
      ],
      views: [
        { name: 'Survey', view: survey },
        { name: 'Weekly review', view: { ...survey, presence: { p1: 'answered', p2: 'answered', p3: 'missing' } } },
      ],
      rows: Array.from({ length: 19 }, (_, i) => {
        const id = 19 - i;
        return {
          id,
          title: `Crossing ${String(id).padStart(2, '0')}`,
          year: id === 19 ? 1955 : 1954,
          status: 'queue',
          source: `Folio ${id + 100}`,
          finding: '',
          answers: {
            ...(id === 17 ? {} : { p1: id === 1 ? 0 : id }),
            ...(id === 16 ? {} : { p2: id === 14 ? 'No value' : 'Direct' }),
            ...(id === 15 || id === 18 ? { p3: 'Elena' } : {}),
          },
        };
      }),
    };
    const copy = tableCopy[getLocale()];
    await canvas.findByRole('button', { name: copy.open });
    await userEvent.upload(
      canvas.getByLabelText(copy.open, { selector: 'input' }),
      new File([JSON.stringify(table)], 'Interviews.json', { type: 'application/json' }),
    );
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: copy.open }));
    await canvas.findByText('Crossing 01');
  },
};

export const StationDays: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Match Station with Survey day, in the reverse order from the CSV. Review the Marsh count, Weir photo and new day. Discard the import and summarize Station with Survey day in Totals. Clear filters to reveal the Pier pair across statuses. The two inlet codes stay separate.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path="/knowledge?view=table" />,
  play: async ({ canvas, canvasElement }) => {
    const observations: [string, string, number][] = [
      ['Marsh', '03', 8],
      ['Marsh', '04', 5],
      ['Weir', '03', 1],
      ['Weir', '04', 4],
      ['Inlet|B', '05', 3],
      ['Inlet', 'B|05', 2],
      ['Pier', '08', 4],
      ['Pier', '08', 2],
      ['Lake', '03', 9],
      ['Lake', '04', 7],
      ['Dune', '04', 1],
      ['Dune', '03', 2],
      ['Bay', '04', 9],
      ['Bay', '03', 6],
    ];
    const survey: ResearchTable = {
      ...emptyTable,
      nextId: observations.length + 1,
      properties: [
        { key: 'p1', type: 'text', name: 'Station' },
        { key: 'p2', type: 'text', name: 'Survey day' },
        { key: 'p3', type: 'count', name: 'Tracks' },
        { key: 'p4', type: 'choice', name: 'Evidence', options: ['Cast', 'Photo'] },
      ],
      views: [{ name: 'Unpublished', view: { ...defaultView, status: 'reading' } }],
      rows: observations.map(([station, day, count], i) => ({
        id: i + 1,
        title: 'March survey',
        source: 'Ledger ' + (i + 1),
        year: 2026,
        status: i === 7 ? 'cited' : 'reading',
        finding: i === 0 ? 'Keep this private note.' : '',
        answers: { p1: station, p2: day, p3: count, ...(i === 0 ? { p4: 'Cast' } : {}) },
        ...(i === 0 && {
          reference: {
            notebookId: '0192f3a0-6c1e-7b2a-9d4e-000000000701',
            target: { kind: 'document', documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000711' },
          },
        }),
      })),
    };
    const csv = [
      'Survey day,title,Station,Tracks,Evidence',
      '03,March survey,Marsh,0,',
      '04,March survey,Weir,,Photo',
      '05,March survey,Marsh,7,Cast',
      '04,March survey,Marsh,4,',
      '08,March survey,Pier,12,',
      ',March survey,Marsh,5,',
      '04,March survey,Marsh,17,',
      '05,March survey,Inlet|B,6,',
      'B|05,March survey,Inlet,8,',
      '03,March survey,Weir,1,',
    ].join('\n');
    const copy = tableCopy[getLocale()];
    const words = csvCopy[getLocale()];
    await canvas.findByRole('button', { name: copy.open });
    await userEvent.upload(
      canvas.getByLabelText(copy.open, { selector: 'input' }),
      new File([JSON.stringify(survey)], 'Survey.json', { type: 'application/json' }),
    );
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: copy.open }));
    await canvas.findByText('Ledger 1');
    await userEvent.click(canvas.getByRole('button', { name: words.action }));
    const input = await canvas.findByLabelText(words.choose, { selector: 'input' });
    await userEvent.upload(input, new File([csv], 'revised.csv', { type: 'text/csv' }));
    await canvas.findByRole('heading', { name: words.map });
  },
};
