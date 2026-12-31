import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { HostedTransport } from '../ai/hosted-access';
import { useHostedFixture } from '../ai/hosted-fixture';
import { m } from '../paraglide/messages.js';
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
type Scenario =
  | 'answer'
  | 'waiting'
  | 'lost'
  | 'replacement'
  | 'replacement-lost'
  | 'replacement-rejected'
  | 'replacement-waiting';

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
  const replaced = useRef(false);
  const request = useHostedFixture(
    scenario === 'replacement-waiting'
      ? 'waiting'
      : scenario === 'lost' || scenario === 'waiting'
        ? scenario
        : 'answer',
  );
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
            if (scenario.startsWith('replacement') && command.kind === 'run' && !replaced.current) {
              replaced.current = true;
              show([...entries].reverse());
              await new Promise((done) => setTimeout(done, 600));
              // Drop the first request before delivery. A retry could buy the obsolete task for the first time.
              if (signal.aborted || scenario === 'replacement-lost') return { kind: 'lost' };
              if (scenario === 'replacement-rejected') return { kind: 'rejected' };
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
export const ChangedBatchLost: Story = { render: () => <Example scenario="replacement-lost" /> };
export const ChangedBatchRejected: Story = { render: () => <Example scenario="replacement-rejected" /> };
export const ChangedBatchWaiting: Story = { render: () => <Example scenario="replacement-waiting" /> };

async function replaceDuringApproval(canvasElement: HTMLElement) {
  const main = await within(canvasElement).findByRole('main');
  await userEvent.click(within(main).getByRole('button'));
  const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
  await userEvent.click(dialog.getByRole('textbox', { name: m.feeds_tune_intent() }));
  await userEvent.paste('More interviews about translation.');
  await userEvent.click(dialog.getByText(m.ai_exchange_title()));
  await userEvent.click(await dialog.findByText(m.ai_hosted_title()));
  await userEvent.click(await dialog.findByRole('button', { name: m.ai_hosted_quote() }));
  await userEvent.click(await dialog.findByRole('button', { name: m.ai_hosted_send() }));
  await dialog.findByText(m.feeds_changed());
  await dialog.findByText(m.ai_hosted_history(), {}, { timeout: 5000 });
  return dialog;
}

export const RetiredBeforeDelivery: Story = {
  ...ChangedBatchLost,
  tags: ['!dev', 'interaction'],
  name: 'Recover a replaced request without retrying a possible first charge',
  play: async ({ canvasElement }) => {
    const dialog = await replaceDuringApproval(canvasElement);
    await expect(dialog.queryByRole('button', { name: m.ai_hosted_retry() })).toBeNull();
    await userEvent.click(dialog.getByText(m.ai_exchange_title()));
    await userEvent.click(dialog.getByRole('button', { name: m.ai_hosted_return() }));
    await userEvent.click(await dialog.findByRole('button', { name: m.ai_hosted_noted() }));
    await expect(dialog.queryByRole('button', { name: m.ai_hosted_quote() })).toBeNull();
    await userEvent.click(dialog.getByText(m.ai_exchange_title()));
    await waitFor(() => expect(dialog.queryByText(m.feeds_changed())).toBeNull());
    await userEvent.click(dialog.getByText(m.ai_exchange_title()));
    await userEvent.click(await dialog.findByText(m.ai_hosted_title()));
    const prompt = await dialog.findByRole('region', { name: m.ai_hosted_prompt() });
    await expect(prompt.textContent).toContain(entries[0]!.title);
    await expect(prompt.textContent).toContain(entries[1]!.title);
    await expect(prompt.textContent!.indexOf(entries[1]!.title)).toBeLessThan(
      prompt.textContent!.indexOf(entries[0]!.title),
    );
  },
};

export const RetiredRefusal: Story = {
  ...ChangedBatchRejected,
  tags: ['!dev', 'interaction'],
  name: 'A rejected request cannot quote the replaced batch',
  play: async ({ canvasElement }) => {
    const dialog = await replaceDuringApproval(canvasElement);
    await expect(dialog.queryByRole('button', { name: m.ai_hosted_quote() })).toBeNull();
    await expect(dialog.queryByRole('button', { name: m.ai_hosted_send() })).toBeNull();
  },
};
