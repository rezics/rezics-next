import { useMemo } from 'react';
import { documentTextWithoutSpoilers, fromPlainText, normalizeDocument } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { memoCapturedAt, type MemoDetail, type MemoSummary } from '../../../knowledge/memo';
import { MemoPortability } from '../../../knowledge/memo-portability';
import type { MemoOperations } from '../../../knowledge/memo-workspace';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { knowledgeViewports } from './knowledge-document-fixtures';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const passages = [
  'Read the letter aloud before the ferry leaves.',
  'The second boat has no passengers. Why?',
  'Look up the tide tables for March.',
  'Monday’s reading group · compare the two maps.',
  'Is this the same house? No lantern in the window.',
  'Find an older photograph of the harbor.',
  'Reread the scene at the station.',
  'End the chapter with the bell.',
  'A change of narrator on the last page',
  'What did the lighthouse keeper know?',
  'Ask about the return ticket.',
  'A red coat drying on the rail.',
  'Add a line about the wind here.',
  '雨の港 · 낡은 등대 · 港口的最后一盏灯',
  'Index the tickets by date.',
  'Check the two dates in the margin.',
  'Two copies of the letter',
  'An unanswered message',
  'The crossing takes half an hour.',
  'Return the borrowed map.',
  'Compare the last boat with the first one.\n\nThe harbor is empty. 🌊',
];

type Scenario = 'private' | 'changed' | 'interrupted' | 'spoiler';
function fixture(scenario: Scenario) {
  const rows: MemoDetail[] = passages.map((text, index) => ({
    memoId: id(index),
    revisionId: id(100 + index),
    versionId: id(200 + index),
    createdAt: new Date(Date.UTC(2026, 9, 30 - index, 23, 40)).toISOString(),
    originalCapturedAt: index === passages.length - 1 ? '2025-10-16T12:00:00.000Z' : null,
    savedAt: new Date(Date.UTC(2026, 9, 31 - index, 1, 25)).toISOString(),
    body: fromPlainText(text),
    links: [],
    pinned: index === 0,
    tags: index === 0 ? ['draft', 'Harbor'] : [],
  }));
  const head = rows[0]!;
  head.links = [{ id: id(800), title: 'Linked catalogue record' }, null];
  head.body = normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'text',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: id(600) },
          content: [{ type: 'text', text: passages[0]!, marks: [{ type: 'italic' }] }],
        },
        {
          type: 'paragraph',
          attrs: { id: id(601) },
          content: [
            { type: 'text', text: 'Ask ' },
            { type: 'mention', attrs: { accountId: id(780) } },
            { type: 'text', text: ' about the ' },
            {
              type: 'text',
              text: 'first draft',
              marks: [
                { type: 'link', attrs: { href: 'https://example.invalid/private', title: 'Private destination' } },
              ],
            },
            scenario === 'spoiler'
              ? { type: 'text', marks: [{ type: 'spoiler' }], text: '. The envelope was empty.' }
              : { type: 'text', text: '.' },
          ],
        },
      ],
    },
  });
  let reads = 0;
  const operations: MemoOperations = {
    current: () => true,
    can: (action) => action === 'read' || action === 'list' || action === 'create',
    read: async (query) => {
      if (query.kind === 'active') {
        const start = query.cursor ? 20 : 0;
        const items = rows.slice(start, start + 20).map(({ body, links: _links, ...row }): MemoSummary => ({
          ...row,
          deletedAt: null,
          restoreUntil: null,
          excerpt: documentTextWithoutSpoilers(body).slice(0, 160),
        }));
        return { state: 'page', page: { items, next: start + 20 < rows.length ? 'next' : null } };
      }
      if (query.kind !== 'read') return { state: 'unavailable' };
      const item = rows.find((row) => row.memoId === query.memoId);
      if (!item) return { state: 'missing' };
      if (item === head) {
        reads++;
        if (scenario === 'interrupted' && reads === 1) return { state: 'unavailable' };
        if (scenario === 'changed' && reads === 2) {
          rows[rows.indexOf(head)] = { ...head, versionId: id(900), pinned: false };
        }
      }
      const detail = rows.find((row) => row.memoId === query.memoId)!;
      return {
        state: 'detail',
        detail: query.resolveLinks === false ? { ...detail, links: detail.links.map(() => null) } : detail,
      };
    },
    prepare: async () => ({
      state: 'ready',
      binding: { viewer: id(902), credential: 'illustrative', csrfToken: 'illustrative' },
    }),
    write: async ({ change }) => {
      if (change.kind !== 'create') return { state: 'rejected' };
      const receipt = { memoId: crypto.randomUUID(), revisionId: crypto.randomUUID(), versionId: crypto.randomUUID() };
      const now = new Date().toISOString();
      rows.push({
        ...receipt,
        body: change.body,
        savedAt: now,
        createdAt: now,
        originalCapturedAt: change.originalCapturedAt ?? null,
        links: [],
        tags: change.tags ?? [],
        pinned: change.pinned ?? false,
      });
      rows.sort((a, b) => memoCapturedAt(b).localeCompare(memoCapturedAt(a)) || b.memoId.localeCompare(a.memoId));
      return { state: 'acknowledged', receipt };
    },
  };
  return { operations, head };
}

function Example({ scenario }: { scenario: Scenario }) {
  const { head, operations } = useMemo(() => fixture(scenario), [scenario]);
  const locale = getLocale();
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{m.knowledge_memo_body()}</h1>
        <MemoPortability
          key={scenario + locale}
          operations={operations}
          head={head}
          locale={locale}
          disabled={false}
          onImported={() => {}}
        />
      </div>
      <p className="whitespace-pre-wrap">{documentTextWithoutSpoilers(head.body)}</p>
    </main>
  );
}

const meta = {
  title: 'Content/Knowledge/Memo portability',
  id: 'pages-knowledge-memo-portability',
  component: Example,
  args: { scenario: 'private' },
  parameters: {
    viewport: { options: knowledgeViewports },
    docs: {
      description: {
        component:
          'Synthetic private memos. Files download locally. Import adds copies to this in-memory list only. Choose the first memo and the one on page two, then preview each file format.',
      },
    },
  },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const PrivateFiles: Story = {};
export const ChangedAfterPreview: Story = {
  args: { scenario: 'changed' },
  parameters: {
    docs: {
      description: {
        story:
          'Export the open memo. A pin changes between preview and download. Reselect it in the list to review the new version.',
      },
    },
  },
};
export const InterruptedRead: Story = { args: { scenario: 'interrupted' } };
export const Spoiler: Story = { args: { scenario: 'spoiler' } };
