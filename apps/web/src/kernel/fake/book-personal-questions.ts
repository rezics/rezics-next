import type { KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules';
import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { book, bookId, bookLong, bookSubjectMap, bookSummary } from '../fixtures/book-showcase';
import accounts from '../recorded/accounts.json';
import { storyAccountId } from './identities';

export function bookPersonalQuestions() {
  const id = bookId(9740);
  return {
    merged: false,
    questions: [
      {
        id,
        lifecycle: { state: 'active', revision: 1 },
        label: 'Characterization',
        meaning: 'Do their choices make sense as the characters change?',
      },
    ],
    answers: new Map<string, { units: number | null; revision: number }>([[id + book.id, { units: 8, revision: 1 }]]),
    receipts: new Map<string, KernelRecording>(),
  };
}

export function bookPersonalQuestionRoutes(current: () => ReturnType<typeof bookPersonalQuestions>): FakeRoute[] {
  const path = '/v1/me/rating-questions';
  const denied = { status: 401, code: 'unauthorized' };
  const missing = { status: 404, code: 'not_found' };
  const definition = (question: ReturnType<typeof bookPersonalQuestions>['questions'][number]) => ({
    ...question,
    grain: 'work',
    scale: { min: 0, max: 10, displayStep: 1 },
  });
  const viewer = { accountId: accounts.accounts[0]!.id };
  return [
    // The merged-book visit continues in the owner's directory, independently of the old Book.
    {
      method: 'POST',
      path: path + ':directory',
      story: async ({ request }) => {
        const { merged, questions } = current();
        if (!merged) return;
        if (!request.headers.has('authorization') || storyAccountId() !== viewer.accountId) return denied;
        const { state, prefix = '' } = (await request.json()) as { state: string; prefix?: string };
        const start = prefix.normalize('NFKC').toLowerCase();
        const page = questions.filter((q) => q.lifecycle.state === state && q.label.toLowerCase().startsWith(start));
        return { status: 200, viewer, questions: page.map(definition), next: null };
      },
    },
    {
      method: 'POST',
      path: path + ':answers',
      story: async ({ request }) => {
        const { merged, questions, answers } = current();
        if (!merged) return;
        if (!request.headers.has('authorization') || storyAccountId() !== viewer.accountId) return denied;
        const { questionId } = (await request.json()) as { questionId: string };
        const question = questions.find((q) => q.id === questionId);
        if (!question) return missing;
        const score = answers.get(question.id + book.id);
        const rows = [];
        if (score?.units != null)
          rows.push({
            ...score,
            targetId: book.id,
            targetState: 'merged',
            subject: bookSummary(bookLong.id),
            at: '2026-10-01T12:00:00.000Z',
          });
        return { status: 200, viewer, question: definition(question), answers: rows, canClear: true, next: null };
      },
    },
    {
      method: 'GET',
      path,
      story: ({ request }) => {
        if (!request.headers.has('authorization')) return denied;
        const query = new URL(request.url).searchParams;
        const targetId = query.get('targetId')!;
        const id = query.get('questionId');
        const { questions, answers, merged } = current();
        const targetChanged =
          (merged && targetId === book.id) || ratingTargetGrain(bookSubjectMap.get(targetId)?.type) !== 'work';
        if (targetChanged && (!id || !answers.has(id + targetId))) return missing;
        const state = query.get('state') ?? 'active';
        const page = questions.filter((q) => (id ? q.id === id : q.lifecycle.state === state));
        if (id && !page.length) return missing;
        return {
          status: 200,
          targetId,
          next: null,
          questions: page.map((q) => ({
            ...definition(q),
            targetChanged,
            answer: answers.get(q.id + targetId) ?? null,
          })),
        };
      },
    },
    {
      method: 'POST',
      path,
      story: async ({ request }) => {
        if (!request.headers.has('authorization')) return denied;
        const { questions, receipts } = current();
        const key = request.headers.get('idempotency-key')!;
        if (receipts.has(key)) return receipts.get(key);
        const { label, meaning } = (await request.json()) as { label: string; meaning: string };
        const id = bookId(9740 + questions.length);
        questions.push({ id, label, meaning, lifecycle: { state: 'active', revision: 1 } });
        const saved = { status: 201, id };
        receipts.set(key, saved);
        return saved;
      },
    },
    {
      method: 'PUT',
      path: /^\/v1\/me\/rating-questions\/([^/]+)\/lifecycle$/,
      story: async ({ request, match }) => {
        if (!request.headers.has('authorization')) return denied;
        const { questions, receipts } = current();
        const question = questions.find((q) => q.id === match?.[1]);
        if (!question) return missing;
        const key = request.headers.get('idempotency-key')!;
        if (receipts.has(key)) return receipts.get(key);
        const { state, expectedLifecycleRevision } = (await request.json()) as {
          state: 'active' | 'retired';
          expectedLifecycleRevision: number;
        };
        if (question.lifecycle.state === state || question.lifecycle.revision !== expectedLifecycleRevision)
          return { status: 409, code: 'conflict' };
        question.lifecycle = { state, revision: expectedLifecycleRevision + 1 };
        const saved = { status: 200, questionId: question.id, lifecycle: question.lifecycle };
        receipts.set(key, saved);
        return saved;
      },
    },
    {
      method: 'PUT',
      path: /^\/v1\/me\/rating-questions\/([^/]+)\/answers\/([^/]+)$/,
      story: async ({ request, match }) => {
        if (!request.headers.has('authorization')) return denied;
        const { questions, answers, receipts } = current();
        const question = questions.find((q) => q.id === match?.[1]);
        if (!question) return missing;
        const key = request.headers.get('idempotency-key')!;
        if (receipts.has(key)) return receipts.get(key);
        const pair = match![1]! + match![2]!;
        const { units, expectedRevision, expectedLifecycleRevision } = (await request.json()) as {
          expectedLifecycleRevision: number;
          units: number | null;
          expectedRevision: number | null;
        };
        if (units !== null && current().merged && match![2] === book.id) return { status: 409, code: 'conflict' };
        if (units !== null && ratingTargetGrain(bookSubjectMap.get(match![2]!)?.type) !== 'work')
          return { status: 400, code: 'invalid_request' };
        if (
          (units === null && expectedRevision === null) ||
          question.lifecycle.revision !== expectedLifecycleRevision ||
          (question.lifecycle.state === 'retired' && units !== null) ||
          (answers.get(pair)?.revision ?? null) !== expectedRevision
        )
          return { status: 409, code: 'conflict' };
        const revision = (expectedRevision ?? 0) + 1;
        answers.set(pair, { units, revision });
        const saved = { status: 200, revision };
        receipts.set(key, saved);
        return saved;
      },
    },
  ];
}
