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

function render() {
  return (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path="/knowledge"
      prepareFixture={prepare}
    />
  );
}

function review(choose: () => File[], total: number): Story {
  return {
    render,
    play: async ({ canvas, canvasElement }) => {
      const screen = within(canvasElement.ownerDocument.body);
      await canvas.findByText(m.notes_transfer_title());
      const more = canvas.queryByRole('button', { name: m.notes_workspace_tools() });
      if (more) await userEvent.click(more);
      await userEvent.click(await canvas.findByRole('button', { name: m.notes_transfer_title() }));
      await userEvent.click(await screen.findByText(m.notes_transfer_import()));
      await userEvent.upload(await screen.findByLabelText(m.notes_import_choose(), { selector: 'input' }), choose());
      await screen.findByText(m.notes_import_totals({ total, saved: 0 }));
    },
  };
}

export const ReviewLocalFiles = review(files, 11);
export const ReviewNotesJson = review(notes, 3);

const opening = 'Watching the tide from the north pier. '.repeat(5);

function crossing(second: boolean) {
  const entries = [
    'Rain at the crossing. #walk',
    opening + (second ? 'Sandpiper.' : 'Heron.'),
    opening + 'Kingfisher.',
    '',
    ...(second ? ['Rain at the crossing. #walk', opening + 'Heron.', 'Return by the footbridge. #walk'] : []),
  ];
  return entries.flatMap((text, index) => {
    const uid = 'Pier' + (index + 1);
    const time = `2024-04-11T09:1${[2, 5].includes(index) ? 1 : index}:00Z`;
    const metadata = {
      uid,
      creator: 'walker',
      contentPath: 'memos/' + uid + '.md',
      state: index === 1 ? 'ARCHIVED' : 'NORMAL',
      visibility: 'PRIVATE',
      createTime: time,
      updateTime: time,
      pinned: !index,
      tags: text.includes('#walk') ? ['walk'] : [],
    };
    return [new File([JSON.stringify(metadata)], uid + '.json'), new File([text], uid + '.md')];
  });
}

export const RepeatMemosImport: Story = {
  render,
  parameters: {
    docs: {
      description: {
        story:
          'Two synthetic Memos exports from the same day. After a lost response and exact retry, compare the second set. Retry the interrupted read on item 2 and check both endings. Items 3 and 6 each match one of the two saved versions at the same instant. Skip one, review the empty file and select the new sighting.',
      },
    },
  },
  play: async ({ canvas, canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
    const upload = async (second: boolean) => {
      await userEvent.upload(
        await screen.findByLabelText(m.notes_import_choose(), { selector: 'input' }),
        crossing(second),
      );
      await screen.findByText(m.notes_import_totals({ total: second ? 7 : 4, saved: 0 }));
    };
    await canvas.findByText(m.notes_transfer_title());
    const tools = canvas.queryByRole('button', { name: m.notes_workspace_tools() });
    if (tools) await userEvent.click(tools);
    await userEvent.click(await canvas.findByRole('button', { name: m.notes_transfer_title() }));
    await userEvent.click(await screen.findByText(m.notes_transfer_import()));
    await upload(false);
    await userEvent.click(await screen.findByText(m.notes_import_dates()));
    await userEvent.click(await screen.findByText(m.notes_import_organization()));
    await press(m.notes_import_select());
    await press(m.notes_import_save({ count: 3 }));
    await press(m.knowledge_private_retry_exact());
    await press(m.notes_import_save({ count: 2 }));
    await screen.findByText(m.notes_import_totals({ total: 4, saved: 3 }));
    await press(m.notes_import_clear());
    await upload(true);
    await press(m.notes_import_compare());
  },
};

function flomo() {
  const sighting = '<p>At the <strong>north pier</strong> #Coast/Birds</p><p>Two terns &amp; a gull.<br>High tide.</p>';
  const entries = [
    sighting,
    '<p>Last ferry #Coast/Boats</p><p>Ask about the <a href="https://example.invalid/">winter route</a>.</p>',
    sighting,
    '',
    '<p>Withdrawn draft</p>',
    '<p>Rain before dawn. #Weather</p>',
    ...['Mudflats', 'Beach', 'Marsh', 'Lagoon', 'River mouth', 'Headland'].map(
      (place) => '<p>' + place + ' #Coast</p>',
    ),
  ].map((content, index) => {
    const media = [0, 3].includes(index) ? '<img src="file/2025-10-26/101/shore.png">' : '';
    return `<div class="memo${index === 4 ? ' withdrawn' : ''}">
      <div class="time">2025-10-26 01:${30 + index}:00</div>
      <div class="content">${content}</div>
      <div class="files">${media}</div>
    </div>`;
  });
  const html = '<!doctype html><html><body><div class="memos">' + entries.join('') + '</div></body></html>';
  return [new File([html], 'Harbour.html', { type: 'text/html' })];
}

export const ReviewFlomo = review(flomo, 12);

function fieldTasks() {
  const route = [
    'Bird survey',
    '',
    '- [ ] Walk the **ridge**',
    '  - [X] Charge recorder',
    '  - [ ] Ask about >!owl roost!<',
    '- Parking is free',
    '- [x] Label samples',
  ].join('\n');
  const metadata = {
    uid: 'Ridge17',
    creator: 'walker',
    contentPath: 'memos/Ridge17.md',
    visibility: 'PRIVATE',
    state: 'NORMAL',
    createTime: '2024-04-11T09:30:00Z',
    updateTime: '2024-04-16T12:15:00Z',
    pinned: true,
    tags: ['Birds', 'North/Ridge'],
  };
  return [
    new File([route], 'Ridge17.md'),
    new File([JSON.stringify(metadata)], 'Ridge17.json'),
    new File([route.replace('[X]', '[ ]')], 'Before charging.md'),
    new File(['4. [x] Rinse bottles\n5. [ ] Label bottles\n   - [ ] Save notes'], 'Protocol.markdown'),
    new File(['- \\[x] Example\n- [x] Actual task\n\n~~~md\n- [ ] Sample\n~~~'], 'Legend.md'),
    new File(['- [ ] Copy this line'], 'Instructions.txt'),
  ];
}

export const ReviewChecklists = review(fieldTasks, 5);

function travelClocks() {
  const entries = [
    ['2026-12-07 00:15:00', 'First light #Coast/Pier'],
    ['2026-12-07 08:25:00', 'Boarding the ferry'],
    ['2026-12-07 23:45:00', 'Late flight'],
    ['2026-02-30 01:05:00', 'Missing date'],
    ['2099-05-10 18:33:00', 'Future train'],
  ].map(
    ([clock, text]) => `<div class="memo"><div class="time">${clock}</div>
    <div class="content"><p>${text}</p><p>Travel diary.</p></div></div>`,
  );
  return [new File([entries.join('')], 'Harbour.html', { type: 'text/html' })];
}

export const TravelDates: Story = {
  ...review(travelClocks, 5),
  parameters: {
    admitted: [...meta.parameters.admitted, 'knowledge_memo.search'],
    docs: {
      description: {
        story:
          'Select the first two clocks and apply +05:45. Give the flight −08:00 separately. After the lost reply, retry and save the remaining selection. Open Journal on a day shown in the preview.',
      },
    },
  },
};
