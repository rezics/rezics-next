import type { InferenceQuote } from '@rezics/client/inference';
import { emptyReadingPlan } from '@rezics/operations/reading-choice';
import type { InferenceTask } from '@rezics/operations/inference';
import { useRef } from 'react';
import type { HostedCommand, HostedResult } from './hosted-actions';

function answer(task: InferenceTask, invalid: boolean) {
  const ticket = invalid ? 'abcdef12' : task.ticket;
  if (task.purpose === 'book_plan')
    return {
      ticket,
      plan: {
        ...emptyReadingPlan(),
        language: 'zh',
        maxCharacters: 200000,
        moods: ['lighthearted'],
        avoid: ['tragedy'],
        purchased: 'prefer',
        unread: 'prefer',
      },
    };
  if (task.purpose === 'list_order') {
    return {
      version: 1,
      kind: 'list',
      ticket,
      order: task.items.toReversed().map(({ number, title }, index) => {
        const repeat = task.items.some((entry) => entry.number !== number && entry.title === title);
        return {
          number,
          uncertain: repeat,
          reason: repeat
            ? index === 0
              ? 'Start with the later reading. The titles alone cannot distinguish these visits.'
              : 'Compare this visit with the other readings of the same work.'
            : 'Use a different title to separate two readings.',
        };
      }),
    };
  }
  if (task.purpose === 'book_shortlist')
    return {
      ticket,
      ranking: task.books
        .map((book, index) => ({
          number: index + 1,
          fact: 'characterCount',
          reason:
            book.characterCount && book.characterCount < 116000
              ? 'A shorter choice if you want to finish this weekend.'
              : 'The length fits your limit and leaves a little more time with the characters.',
        }))
        .reverse(),
    };
  return {
    ticket,
    preview:
      'The slow pace and focus on character fit your request. The length is unknown, so it may take more than a weekend.',
  };
}

export type Scenario =
  | 'answer'
  | 'waiting'
  | 'lost'
  | 'unconfirmed'
  | 'held'
  | 'reserved'
  | 'expired'
  | 'invalid'
  | 'guest'
  | 'unavailable'
  | 'stale';

export function useHostedFixture(scenario: Scenario) {
  const quote = useRef<InferenceQuote | null>(null);
  const lost = useRef<string | null>(null);
  return async (command: HostedCommand, signal: AbortSignal): Promise<HostedResult> => {
    if (command.kind === 'access') return { kind: 'available' };
    if (command.kind === 'quote') {
      quote.current = {
        quoteId: crypto.randomUUID(),
        promptFingerprint: command.promptFingerprint,
        model: 'gpt-5.4-mini-2026-03-17',
        purpose: command.task.purpose,
        priceVersion: '2026-06',
        maximum: command.task.purpose === 'list_order' ? '431' : '62',
        assetId: scenario === 'held' ? 'TEST-READING-CREDIT-EXPERIMENTAL-2026-EXTENDED' : 'TEST-CREDIT',
        scale: 4,
        inputPerMillion: '7500',
        outputPerMillion: '45000',
        maxInputTokens: command.task.purpose === 'list_order' ? 32768 : 2048,
        maxOutputTokens: command.task.purpose === 'list_order' ? 4096 : 1024,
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
    if (scenario === 'waiting')
      return new Promise((resolve) =>
        signal.addEventListener('abort', () => resolve({ kind: 'lost' }), { once: true }),
      );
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
      text: held || lost.current ? null : JSON.stringify(answer(command.task, scenario === 'invalid')),
    };
  };
}
