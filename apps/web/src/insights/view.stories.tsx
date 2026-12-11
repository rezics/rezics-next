import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../paraglide/messages.js';
import { AppShell } from '../shell/shell';
import { PatternStory } from '../stories/page';
import type { BookActivity, Days, RealmActivity } from './activity';
import type { Result, Scope } from './contract';
import { InsightsView } from './view';

const id = (number: number) => '01933ab0-564a-7d51-8f18-' + String(number).padStart(12, '0');
const observedAt = '2026-12-12T09:24:00Z';
const realm: RealmActivity = {
  kind: 'realm',
  id: id(1),
  title: 'Night Train · Translation workshop',
  observedAt,
  more: false,
  pending: { count: 2, more: false, oldest: { id: id(4), createdAt: '2026-11-30T12:00:00Z' } },
  filings: [
    { id: id(2), target: 'post', createdAt: '2026-12-11T11:15:00Z', outcome: null, resolvedAt: null },
    {
      id: id(3),
      target: 'thread',
      createdAt: '2026-12-08T21:45:00Z',
      outcome: 'dismissed',
      resolvedAt: '2026-12-09T08:00:00Z',
    },
    {
      id: id(5),
      target: 'post',
      createdAt: '2026-12-02T19:32:00Z',
      outcome: 'actioned',
      resolvedAt: '2026-12-05T08:45:00Z',
    },
    { id: id(4), target: 'post', createdAt: '2026-11-30T12:00:00Z', outcome: null, resolvedAt: null },
  ],
};
const book: BookActivity = {
  kind: 'book',
  id: id(9),
  title: 'The Last Night Train',
  observedAt,
  more: false,
  changes: [
    { id: id(11), createdAt: '2026-12-10T08:30:00Z', change: 'release' },
    { id: id(10), createdAt: '2026-12-07T11:13:00Z', change: 'withdrawal' },
    { id: id(8), createdAt: '2026-11-30T18:05:00Z', change: 'release' },
  ],
};
const author = { kind: 'book', id: book.id } as const;
const reviewer = { kind: 'realm', id: realm.id } as const;

function InsightsExample({ scope, page }: { scope: Scope; page: Result }) {
  const [days, setDays] = useState<Days>('7');
  const [retried, retry] = useState(false);
  const result = retried && page.kind === 'unavailable' ? book : page;
  return (
    <PatternStory
      visitor="Signed In"
      path={scope.kind === 'realm' ? '/insights/realms/' + scope.id : '/insights/studio'}
    >
      <AppShell>
        <InsightsView
          scope={scope}
          result={result}
          days={days}
          onDays={setDays}
          busy={false}
          onRead={() => retry(true)}
        />
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Studio/Insights/Operational activity',
  component: InsightsExample,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Illustrative authorized snapshots use the production comparison, links and responsive view. Switch complete UTC periods or retry a failed Book read. No native data is recorded.',
      },
    },
  },
  args: { scope: reviewer, page: realm },
} satisfies Meta<typeof InsightsExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const DiscussionReports: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = await canvas.findByRole('group', { name: m.rw_insights_periods() });
    const longer = within(group).getAllByRole('button')[1]!;
    await userEvent.click(longer);
    await expect(longer).toHaveAttribute('aria-pressed', 'true');
    await expect(
      within(canvas.getByRole('article')).getByRole('link', { name: m.rw_insights_queue() }),
    ).toHaveAttribute('href', expect.stringContaining('order=oldest'));
  },
};
export const SparsePendingQueue: Story = {
  args: { page: { ...realm, more: true, pending: { count: 0, more: true, oldest: null } } },
};
export const ReviewerAccessLost: Story = { args: { page: { kind: 'denied' } } };
export const AuthorChoosingABook: Story = {
  args: {
    scope: { kind: 'inventory', page: null },
    page: {
      kind: 'inventory',
      binding: {
        viewer: { accountId: id(25), authnEpoch: 3 },
        scope: { kind: 'all-homes', route: 1, crossHome: 'partial' },
      },
      books: [
        { id: book.id, title: book.title },
        { id: id(16), title: 'Return to the Salt Marsh · A Field Guide to the Lost Stations' },
      ],
      next: null,
    },
  },
};
export const ReleaseAndWithdrawal: Story = { args: { scope: author, page: book } };
export const EmptyAuthorHistory: Story = { args: { scope: author, page: { ...book, changes: [] } } };
export const AuthorRetry: Story = { args: { scope: author, page: { kind: 'unavailable' } } };
export const ExactOutline: Story = {
  args: {
    scope: { kind: 'version', id: book.id, revisionId: id(11), cursor: null },
    page: {
      kind: 'version',
      id: book.id,
      title: book.title,
      revisionId: id(11),
      withdrawn: false,
      next: null,
      items: [
        { kind: 'part', title: 'Part two · The crossing' },
        { kind: 'chapter', title: 'City lights on the frozen lake' },
        { kind: 'chapter', title: null },
      ],
    },
  },
};
