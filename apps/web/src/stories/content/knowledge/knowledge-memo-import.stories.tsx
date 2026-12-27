import type { Meta, StoryObj } from '@storybook/react-vite';
import { fromMarkdown } from '@rezics/document';
import { userEvent, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { knowledgeCreateAccount } from '../../../kernel/fake/knowledge-create-entry';
import { prepareMemos } from '../../../kernel/fake/knowledge-memos';
import { memoPortableVersion } from '../../../knowledge/memo-portable-format';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Content/Knowledge/Import memos',
  id: 'pages-knowledge-memo-import',
  parameters: {
    layout: 'fullscreen',
    admitted: ['knowledge_memo.list', 'knowledge_memo.read', 'knowledge_memo.create'],
    docs: {
      description: {
        component:
          'Private Notes with synthetic local files and an in-memory owner. Review the first page, choose entries and save. The first response is lost after storage. Retry it and check the timeline after finishing.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function prepare() {
  const requests = prepareStoryServerRequests();
  const memos = prepareMemos('lost');
  return () => {
    memos();
    requests();
  };
}

function files() {
  const metadata = {
    uid: 'Pine17',
    creator: 'painter',
    createTime: '2024-04-11T09:30:00Z',
    updateTime: '2024-04-16T12:15:00Z',
    state: 'NORMAL',
    visibility: 'PUBLIC',
    pinned: true,
    tags: ['Sketches', 'Trips/Rail'],
    contentPath: 'memos/Pine17.md',
    attachments: [
      {
        uid: 'map',
        filename: 'sketch.png',
        type: 'image/png',
        size: 5401,
        createTime: '2024-04-11T09:30:00Z',
        externalLink: 'https://example.invalid/sketch.png',
      },
    ],
  };
  const sketch = 'Sketch the view from the ridge before the first train arrives.';
  return [
    new File([sketch], 'Pine17.md'),
    new File([JSON.stringify(metadata)], 'Pine17.json'),
    new File(['# A quieter route\n\n- Find the **old station**\n- Check the last departure'], 'Walking notes.markdown'),
    new File([sketch], 'Second copy.txt'),
    new File(['![Map](./map.jpg)\n\nThe old path crosses the stream twice.'], 'Map.md'),
    new File([''], 'Blank.txt'),
    ...['Juniper', 'Cedar', 'Willow', 'Larch', 'Birch', 'Elm'].map(
      (tree) => new File([`${tree} · compare the two pencil studies.`], tree + '.md'),
    ),
  ];
}

function notes() {
  const memo = (text: string) => ({
    memoId: crypto.randomUUID(),
    versionId: crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
    createdAt: '2025-07-03T17:20:00.000Z',
    savedAt: '2025-07-04T08:45:00.000Z',
    body: fromMarkdown(text, 'text'),
  });
  const memos = [
    {
      ...memo('Take the **river path** at dawn.\n\n- Pack a pencil\n- Sketch the *old bridge*'),
      originalCapturedAt: '2024-10-10T06:00:00.000Z',
      tags: ['Field notes', 'Bridges'],
      pinned: true,
    },
    {
      ...memo('Ask the station keeper about the last ferry.'),
      originalCapturedAt: '2024-02-31T06:00:00.000Z',
      tags: ['Research', 'research', null, 'A very long tag from my former notebook that needs a shorter name'],
      pinned: 'yes',
    },
    {
      ...memo('Index the drawings from the summer trip.'),
      tags: [
        'Art',
        'Summer',
        'Travel',
        'Trains',
        'Bridges',
        'Pencil',
        'Map',
        'Trees',
        'Prints',
        'Ferry',
        'Boats',
        'Rail',
        'Routes',
      ],
      pinned: false,
    },
  ];
  return [new File([JSON.stringify({ version: memoPortableVersion, memos })], 'Sketchbook.json')];
}

function review(choose: () => File[], total: number): Story {
  return {
    render: () => (
      <PageStory
        visitor="Signed In"
        accountId={knowledgeCreateAccount}
        credentialMode="session"
        path="/knowledge"
        prepareFixture={prepare}
      />
    ),
    play: async ({ canvas, canvasElement }) => {
      const screen = within(canvasElement.ownerDocument.body);
      await userEvent.click(await canvas.findByRole('button', { name: m.notes_transfer_title() }));
      await userEvent.click(await screen.findByText(m.notes_transfer_import()));
      await userEvent.upload(await screen.findByLabelText(m.notes_import_choose(), { selector: 'input' }), choose());
      await screen.findByText(m.notes_import_totals({ total, saved: 0 }));
    },
  };
}

export const ReviewLocalFiles = review(files, 11);
export const ReviewNotesJson = review(notes, 3);
