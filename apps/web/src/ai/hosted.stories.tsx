import type { InferenceQuote } from '@rezics/client/inference';
import { BookPreviewReplySchema, readBookAnswer, type InferenceTask } from '@rezics/operations/inference';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { PatternStory } from '../stories/page';
import { HostedOption } from './hosted';
import { ModelExchange } from './model-exchange';
import type { HostedCommand, HostedResult } from './hosted-actions';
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

type Scenario =
  | 'answer'
  | 'lost'
  | 'unconfirmed'
  | 'held'
  | 'reserved'
  | 'expired'
  | 'invalid'
  | 'guest'
  | 'unavailable'
  | 'stale';

function Example({ scenario }: { scenario: Scenario }) {
  const [answer, setAnswer] = useState('');
  const quote = useRef<InferenceQuote | null>(null);
  const lost = useRef<string | null>(null);
  const request = async (command: HostedCommand): Promise<HostedResult> => {
    if (command.kind === 'quote') {
      quote.current = {
        quoteId: crypto.randomUUID(),
        promptFingerprint: command.promptFingerprint,
        model: 'gpt-5.4-mini-2026-03-17',
        purpose: task.purpose,
        priceVersion: '2026-06',
        maximum: '62',
        assetId: scenario === 'held' ? 'TEST-READING-CREDIT-EXPERIMENTAL-2026-EXTENDED' : 'TEST-CREDIT',
        scale: 4,
        inputPerMillion: '7500',
        outputPerMillion: '45000',
        maxInputTokens: 2048,
        maxOutputTokens: 1024,
        expiresAt: new Date(Date.now() + (scenario === 'expired' && !quote.current ? -1 : 300_000)).toISOString(),
      };
      return { kind: 'quoted', quote: quote.current };
    }
    if (
      command.kind !== 'run' ||
      !quote.current ||
      command.quoteId !== quote.current.quoteId ||
      command.authorizedMaximum !== quote.current.maximum ||
      (lost.current && lost.current !== command.idempotencyKey)
    )
      return { kind: 'rejected' };
    if ((scenario === 'lost' || scenario === 'unconfirmed') && !lost.current) {
      lost.current = command.idempotencyKey;
      return { kind: 'lost' };
    }
    const { promptFingerprint, ...terms } = quote.current;
    if (scenario === 'unconfirmed' || scenario === 'stale' || command.promptFingerprint !== promptFingerprint)
      return { kind: 'stale' };
    const held = scenario === 'held' || scenario === 'reserved';
    return {
      kind: 'receipt',
      replayed: !!lost.current,
      receipt: {
        ...terms,
        reservedAt: new Date().toISOString(),
        status: scenario === 'reserved' ? 'reserved' : held ? 'uncertain' : 'captured',
        cost: held ? null : '7',
        inputTokens: held ? null : 318,
        outputTokens: held ? null : 97,
      },
      text:
        held || lost.current
          ? null
          : JSON.stringify({
              ticket: scenario === 'invalid' ? 'abcdef12' : task.ticket,
              preview:
                'The slow pace and focus on character fit your request. The length is unknown, so it may take more than a weekend.',
            }),
    };
  };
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
