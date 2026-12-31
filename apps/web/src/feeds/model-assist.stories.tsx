import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { HostedTransport } from '../ai/hosted-access';
import { useHostedFixture } from '../ai/hosted-fixture';
import { SidebarContext } from '../shell/sidebar-controls';
import { defaultSidebar } from '../shell/sidebar-model';
import { PatternStory } from '../stories/page';
import type { Candidate } from './tuning';
import { useFeedTuning } from './use-tuning';

const meta = {
  title: 'Feeds/Tune feed with AI',
  id: 'patterns-feed-payment',
  parameters: {
    docs: { description: { component: 'In-memory feed, wallet and assistant. No payments or account changes.' } },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Scenario = 'answer' | 'waiting' | 'lost' | 'replacement';

const entries: Candidate[] = [
  { id: 'fall', title: 'Autumn releases', detail: 'This month in new fiction', group: 'news', label: 'Post' },
  {
    id: 'desk',
    title: 'At the translator’s desk',
    detail: 'An interview with Mei Lin',
    group: 'books',
    label: 'Interview',
  },
];

function Feed({ items }: { items: Candidate[] }) {
  const tuning = useFeedTuning({
    id: 'home',
    groups: [{ items }],
    describe: (row: Candidate) => row,
    enabled: true,
    busy: false,
    manual: undefined,
    scope: 'example',
    order: 'default',
    position: () => ({ cursor: undefined, next: null }),
    response: (group) => group.items,
    onApply() {},
    home: { stream: 'home', select() {} },
  });
  return (
    <main className="mx-auto max-w-xl space-y-4">
      {tuning.button}
      <ol className="divide-y">
        {tuning.groups[0]?.items.map((item) => (
          <li key={item.id} className="py-3">
            <h2 className="font-medium">{item.title}</h2>
            <p>{item.detail}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}

function Example({ scenario }: { scenario: Scenario }) {
  const [feedSession] = useState(() => ({}));
  const [settings, save] = useState(defaultSidebar);
  const [items, show] = useState(entries);
  const request = useHostedFixture(scenario === 'replacement' ? 'answer' : scenario);
  return (
    <PatternStory visitor="Signed In" accountId="0197ac30-26e1-72a7-9b6d-e87aab04c510">
      <SidebarContext
        value={{
          enabled: true,
          feedSession,
          settings,
          busy: false,
          pending: false,
          failed: false,
          retry() {},
          save: async (next) => {
            save(next);
            return true;
          },
        }}
      >
        <HostedTransport
          value={async (command, signal) => {
            if (scenario === 'replacement' && command.kind === 'run') {
              show([...entries].reverse());
              await new Promise((done) => setTimeout(done, 600));
            }
            const reply = await request(command, signal);
            if (
              reply.kind !== 'receipt' ||
              !reply.text ||
              command.kind !== 'run' ||
              command.task.purpose !== 'feed_tuning'
            )
              return reply;
            return {
              ...reply,
              text: JSON.stringify({
                ticket: command.task.ticket,
                more: ['interview'],
                less: [],
                keep: [],
                variety: false,
                allOf: [],
                anyOf: [],
                exclude: [],
                caps: [],
                order: command.task.items.map(({ number }) => number).reverse(),
              }),
            };
          }}
        >
          <Feed items={items} />
        </HostedTransport>
      </SidebarContext>
    </PatternStory>
  );
}

export const WaitingForPayment: Story = { render: () => <Example scenario="waiting" /> };
export const InterruptedPayment: Story = { render: () => <Example scenario="lost" /> };
export const Suggestions: Story = { render: () => <Example scenario="answer" /> };
export const ChangedBatch: Story = { render: () => <Example scenario="replacement" /> };
