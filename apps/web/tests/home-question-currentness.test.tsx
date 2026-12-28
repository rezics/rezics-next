import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import {
  createHomeQuestionChoices,
  readHomeQuestion,
  readHomeQuestionPage,
  readQuestionDirectory,
  type HomeQuestion,
  type QuestionPageResult,
  type QuestionPointResult,
} from '../src/features/pages/home-feed-questions';

const questionId = '00000000-0000-7000-8000-000000000001';
const globalQuestion = {
  id: questionId,
  revision: 1,
  label: 'Overall impression',
  grain: 'work' as const,
  scale: { min: 0, max: 100, displayStep: 5 },
};

function clientFor(body: unknown) {
  const requests: Request[] = [];
  return {
    requests,
    client: createKernelClient('https://kernel.example', {
      fetch: async (input, init) => {
        requests.push(new Request(input, init));
        return Response.json(body);
      },
    }),
  };
}

test('Global question directory accepts one generated bounded page with its real continuation', async () => {
  const { client, requests } = clientFor({ ratingQuestions: [globalQuestion], next: 'next-native-page' });

  expect(await readHomeQuestionPage(client)).toEqual({
    status: 'ready',
    page: { ratingQuestions: [globalQuestion], next: 'next-native-page' },
  });
  expect(new URL(requests[0]!.url).searchParams.get('limit')).toBe('20');
  expect(new URL(requests[0]!.url).searchParams.has('realm')).toBe(false);
  expect(new URL(requests[0]!.url).searchParams.has('grain')).toBe(false);
  expect(new URL(requests[0]!.url).searchParams.has('prefix')).toBe(false);
});

test('a Release lookup carries the literal prefix and cursor and admits a 200-code-point caption', async () => {
  const realmId = '00000000-0000-7000-8000-000000000002';
  const prefix = ' %_+';
  const label = prefix + '𠮷'.repeat(196);
  const row = {
    ...globalQuestion,
    realmId,
    label,
    grain: 'release' as const,
    meaning: 'Can I distinguish the voices in this recording?',
    scale: { min: 0, max: 4, displayStep: 1 },
    lifecycle: { state: 'active' as const, revision: 1 },
  };
  const page = { ratingQuestions: [row], next: null };
  const scope = { grain: 'release' as const, prefix };
  const read = (client: ReturnType<typeof clientFor>['client']) =>
    readQuestionDirectory(client, 'page+/=', undefined, undefined, realmId, scope);
  const { client, requests } = clientFor(page);
  expect(await read(client)).toEqual({ status: 'ready', page });
  expect(Object.fromEntries(new URL(requests[0]!.url).searchParams)).toEqual({
    realm: realmId,
    grain: 'release',
    prefix,
    cursor: 'page+/=',
    limit: '20',
  });
  for (const invalid of [
    { ...row, grain: 'work' },
    { ...row, label: label + 'x' },
  ]) {
    expect(await read(clientFor({ ...page, ratingQuestions: [invalid] }).client)).toEqual({
      status: 'unavailable',
      code: 'invalid_question_response',
    });
  }
});

test('generated Realm lifecycle fields remain validated and cannot become a Global selection', async () => {
  const retiredRealmQuestion = {
    ...globalQuestion,
    realmId: '00000000-0000-7000-8000-000000000002',
    canonicalLabel: 'Canonical label',
    labelRevision: 2,
    meaning: 'A Realm-specific meaning',
    lifecycle: { state: 'retired' as const, revision: 3 },
  };
  const page = clientFor({ ratingQuestions: [retiredRealmQuestion], next: null });
  const point = clientFor(retiredRealmQuestion);

  expect(await readHomeQuestionPage(page.client)).toEqual({
    status: 'unavailable',
    code: 'invalid_question_response',
  });
  expect(
    await readHomeQuestionPage(
      clientFor({ ratingQuestions: [{ ...globalQuestion, lifecycle: { state: 'retired', revision: 3 } }], next: null })
        .client,
    ),
  ).toEqual({ status: 'unavailable', code: 'invalid_question_response' });
  expect(await readHomeQuestion(point.client, questionId)).toEqual({ status: 'lost', code: 'question_retired' });
  expect(await readHomeQuestionPage(clientFor({ ratingQuestions: [], next: 'more' }).client)).toEqual({
    status: 'ready',
    page: { ratingQuestions: [], next: 'more' },
  });
});

test('an active exact Realm point stays refused by Global Home', async () => {
  const { client } = clientFor({
    ...globalQuestion,
    realmId: '00000000-0000-7000-8000-000000000002',
    canonicalLabel: 'Canonical label',
    labelRevision: 2,
    meaning: 'A Realm-specific meaning',
    lifecycle: { state: 'active', revision: 1 },
  });

  expect(await readHomeQuestion(client, questionId)).toEqual({ status: 'denied', code: 'question_not_global' });
});

test('operational retry keeps its exact directory cursor while stale traversal needs a cursorless restart', async () => {
  const attempts: (string | undefined)[] = [];
  let cursorReads = 0;
  const selected: HomeQuestion = globalQuestion;
  const choices = createHomeQuestionChoices(
    async (cursor) => {
      attempts.push(cursor);
      if (cursor === 'opaque-frontier' && ++cursorReads === 1)
        return { status: 'unavailable', code: 'dependency_unavailable' };
      if (cursor === 'invalidated-frontier') return { status: 'restart', code: 'stale_cursor' };
      return { status: 'ready', page: { ratingQuestions: [selected], next: cursor ? null : 'opaque-frontier' } };
    },
    async (id) => ({ status: 'ready', question: { ...selected, id } }),
    () => undefined,
  );

  await choices.select(selected);
  await choices.load();
  await choices.load('opaque-frontier');
  expect(choices.retryCursor()).toBe('opaque-frontier');
  await choices.load(choices.retryCursor());
  expect(attempts).toEqual([undefined, 'opaque-frontier', 'opaque-frontier']);
  expect(choices.snapshot().selected?.id).toBe(questionId);

  await choices.load('invalidated-frontier');
  expect(choices.retryCursor()).toBeUndefined();
  await choices.load(choices.retryCursor());
  expect(attempts.at(-1)).toBeUndefined();
  expect(choices.snapshot().selected?.id).toBe(questionId);
});

test('a delayed directory page cannot replace a newer selected point or restart its feed', async () => {
  const directory = Promise.withResolvers<QuestionPageResult>();
  const point = Promise.withResolvers<QuestionPointResult>();
  const settled: QuestionPointResult[] = [];
  const newer = { ...globalQuestion, revision: 2 };
  const choices = createHomeQuestionChoices(
    () => directory.promise,
    () => point.promise,
    (_, result) => {
      if (result) settled.push(result);
    },
  );

  const selection = choices.select(globalQuestion);
  const page = choices.load();
  point.resolve({ status: 'ready', question: newer });
  await selection;
  directory.resolve({ status: 'ready', page: { ratingQuestions: [globalQuestion], next: null } });
  await page;

  expect(choices.snapshot().page?.ratingQuestions).toEqual([globalQuestion]);
  expect(choices.snapshot().selected).toEqual(newer);
  expect(settled).toEqual([{ status: 'ready', question: newer }]);
});

test.each(['lost', 'denied'] as const)(
  'a directory page cannot interrupt an exact %s selection result',
  async (status) => {
    const point = Promise.withResolvers<QuestionPointResult>();
    const settled: QuestionPointResult[] = [];
    const choices = createHomeQuestionChoices(
      async () => ({ status: 'ready', page: { ratingQuestions: [{ ...globalQuestion, revision: 2 }], next: null } }),
      () => point.promise,
      (_, result) => {
        if (result) settled.push(result);
      },
    );

    const selection = choices.select(globalQuestion);
    await choices.load();
    const refusal = { status, code: status === 'lost' ? 'not_found' : 'permission_denied' };
    point.resolve(refusal);
    await selection;

    expect(choices.snapshot().selection).toBe(status);
    expect(settled).toEqual([refusal]);
  },
);

test('a newer directory revision revalidates the exact selected point before restarting its feed', async () => {
  const pointReads: string[] = [];
  const settled: QuestionPointResult[] = [];
  const newer = { ...globalQuestion, revision: 2 };
  const current = { ...newer, label: 'Current point label' };
  const choices = createHomeQuestionChoices(
    async () => ({ status: 'ready', page: { ratingQuestions: [newer], next: null } }),
    async (id) => {
      pointReads.push(id);
      return { status: 'ready', question: pointReads.length === 1 ? globalQuestion : current };
    },
    (_, result) => {
      if (result) settled.push(result);
    },
  );

  await choices.select(globalQuestion);
  await choices.load();

  expect(pointReads).toEqual([questionId, questionId]);
  expect(choices.snapshot().selected).toEqual(current);
  expect(settled).toEqual([
    { status: 'ready', question: globalQuestion },
    { status: 'ready', question: current },
  ]);
});
