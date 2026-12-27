import type { KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules';
import { book, bookId } from '../fixtures/book-showcase';

export function bookPersonalQuestions() {
  const id = bookId(9740);
  return {
    questions: [{ id, label: 'Characterization', meaning: 'Do their choices make sense as the characters change?' }],
    answers: new Map<string, { units: number | null; revision: number }>([[id + book.id, { units: 8, revision: 1 }]]),
    receipts: new Map<string, KernelRecording>(),
  };
}

export function bookPersonalQuestionRoutes(current: () => ReturnType<typeof bookPersonalQuestions>): FakeRoute[] {
  const path = '/v1/me/rating-questions';
  const denied = { status: 401, code: 'unauthorized' };
  const missing = { status: 404, code: 'not_found' };
  return [
    {
      method: 'GET',
      path,
      story: ({ request }) => {
        if (!request.headers.has('authorization')) return denied;
        const query = new URL(request.url).searchParams;
        const targetId = query.get('targetId')!;
        const id = query.get('questionId');
        const { questions, answers } = current();
        const page = questions.filter((q) => !id || q.id === id);
        if (id && !page.length) return missing;
        return {
          status: 200,
          targetId,
          next: null,
          questions: page.map((q) => ({
            ...q,
            grain: 'work',
            scale: { min: 0, max: 10, displayStep: 1 },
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
        questions.push({ id, label, meaning });
        const saved = { status: 201, id };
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
        if (!questions.some((q) => q.id === match?.[1])) return missing;
        const key = request.headers.get('idempotency-key')!;
        if (receipts.has(key)) return receipts.get(key);
        const pair = match![1]! + match![2]!;
        const { units, expectedRevision } = (await request.json()) as {
          units: number | null;
          expectedRevision: number | null;
        };
        if ((answers.get(pair)?.revision ?? null) !== expectedRevision) return { status: 409, code: 'conflict' };
        const revision = (expectedRevision ?? 0) + 1;
        answers.set(pair, { units, revision });
        const saved = { status: 200, revision };
        receipts.set(key, saved);
        return saved;
      },
    },
  ];
}
