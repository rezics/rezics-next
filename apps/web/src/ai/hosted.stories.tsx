import { BookPreviewReplySchema, readBookAnswer, type InferenceTask } from '@rezics/operations/inference';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { PatternStory } from '../stories/page';
import { HostedAction, HostedOption } from './hosted';
import { HostedTransport } from './hosted-access';
import { ModelExchange } from './model-exchange';
import { useHostedFixture, type Scenario } from './hosted-fixture';
import { HostedReview } from './hosted-review';

const meta = {
  title: 'Commerce/Economy/Reading suggestions',
  id: 'patterns-ai-hosted',
  parameters: {
    docs: {
      description: {
        component: 'Simulated private Wallet and OpenAI responses for one book preview. No provider call or payment.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const accountId = '0197ac30-26e1-72a7-9b6d-e87aab04c510';
const task = {
  purpose: 'book_preview',
  ticket: 'f90bd473',
  request: 'I want a slower story about people. Could I read this one in a weekend?',
  book: {
    title: 'A Map Still Unfolding',
    languages: ['en'],
    characterCount: null,
    moods: ['reflective'],
    pace: 'slow',
    difficulty: null,
    focus: ['character'],
  },
} satisfies InferenceTask;

function Example({ scenario }: { scenario: Scenario }) {
  const [answer, setAnswer] = useState('');
  const request = useHostedFixture(scenario);
  function accept(text: string) {
    try {
      const reply = readBookAnswer(task, JSON.parse(text));
      if (!reply || !('preview' in reply)) return false;
      setAnswer(reply.preview);
      return true;
    } catch {
      return false;
    }
  }
  return (
    <PatternStory visitor={scenario === 'guest' ? 'Signed Out' : 'Signed In'} accountId={accountId}>
      <div className="mx-auto max-w-xl space-y-4">
        <h2 className="text-xl font-semibold">{task.book.title}</h2>
        <p>{task.request}</p>
        {scenario === 'guest' || scenario === 'unavailable' ? (
          <ModelExchange task={task} constraint={BookPreviewReplySchema} accept={accept} />
        ) : (
          <HostedOption>
            <HostedReview accountId={accountId} task={task} current={() => true} request={request} accept={accept} />
          </HostedOption>
        )}
        {answer && <p>{answer}</p>}
      </div>
    </PatternStory>
  );
}

export const BookPreview: Story = { render: () => <Example scenario="answer" /> };
export const LostResponse: Story = { render: () => <Example scenario="lost" /> };
export const Unconfirmed: Story = { render: () => <Example scenario="unconfirmed" /> };
export const ChangedPrompt: Story = { render: () => <Example scenario="stale" /> };
export const SettlementUnconfirmed: Story = { render: () => <Example scenario="reserved" /> };
export const UsageUnderReview: Story = { render: () => <Example scenario="held" /> };
export const UnusableAnswer: Story = { render: () => <Example scenario="invalid" /> };
export const ExpiredQuote: Story = { render: () => <Example scenario="expired" /> };
export const Guest: Story = { render: () => <Example scenario="guest" /> };
export const Unavailable: Story = { render: () => <Example scenario="unavailable" /> };
export const StopWaiting: Story = { render: () => <Example scenario="waiting" /> };

function WithdrawnAccess() {
  const request = useHostedFixture('answer');
  const withdrawn = useRef(false);
  const [answer, setAnswer] = useState('');
  const other = { ...task, ticket: '2bc10f82', book: { ...task.book, title: 'Walking Back to the Sea' } };
  return (
    <HostedTransport
      value={async (command, signal) => {
        if (withdrawn.current) return { kind: 'unavailable' };
        const result = await request(command, signal);
        if (result.kind === 'receipt') withdrawn.current = true;
        return result;
      }}
    >
      <PatternStory visitor="Signed In" accountId={accountId}>
        <div className="mx-auto max-w-xl space-y-4">
          {[task, other].map((book) => (
            <section key={book.ticket}>
              <h2 className="text-xl font-semibold">{book.book.title}</h2>
              <HostedAction
                task={book}
                accept={(text) => {
                  setAnswer(text);
                  return true;
                }}
              />
            </section>
          ))}
          {answer && <p>{answer}</p>}
        </div>
      </PatternStory>
    </HostedTransport>
  );
}

export const AccessWithdrawnDuringPayment: Story = { render: () => <WithdrawnAccess /> };
