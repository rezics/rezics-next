import { expect, mock, test } from 'bun:test';
import * as start from '../.storybook/react-start';
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderedDocument } from './support/rendered-document';
import type { RatingQuestion, RatingSources, SubjectOwnRating } from '../src/features/pages/subject-ratings';
import type { SubjectPersonalLease, SubjectRatingWriteOperation } from '../src/features/pages/subject-personal-reader';
import type { RatingControlState } from '../src/features/pages/rating-control';

const { GLOBAL, QUESTION, preparedRatingReader, readOwnRating } = await import('../src/features/pages/subject-ratings');
const { applyOptimisticRatingChange, RatingControlView } = await import('../src/features/pages/rating-control');
const { RatingRecoveryView } = await import('../src/ratings/answer-recovery');
const { RatingsSection, RatingsContext } = await import('../src/features/pages/subject-ratings-view');
const { RatingControlContext } = await import('../src/features/pages/rating-control-context');
const { WorkRatings } = await import('../src/features/pages/work-ratings');
const { subjectOwnRatingQuery, subjectRatingQuery } = await import('../src/features/pages/subject-queries');
const { m } = await import('../src/paraglide/messages.js');

const subjectId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const returnTo = `/en/subjects/${subjectId}/kokoro`;
const ratingQuestion: RatingQuestion = {
  id: QUESTION,
  revision: 1,
  label: 'Your rating',
  grain: 'work',
  scale: { min: 0, max: 20, displayStep: 1 },
};

function personalLease(): SubjectPersonalLease {
  const locale = 'en';
  let sequence = 0;
  let owner = 0;
  let committed: SubjectOwnRating | undefined;
  let current = true;
  const reader = 'reader-a';
  const scope = { reader, admission: 1, view: 'overview', cacheEpoch: 0 } as const;
  return {
    key: JSON.stringify([subjectId, locale, reader, 1, 'overview', 0]),
    reader,
    subjectId,
    locale,
    view: 'overview',
    scope,
    isCurrent: () => current,
    retire: () => {
      current = false;
    },
    beginRatingWrite: (before) => {
      if (!current) return null;
      if (committed === undefined) committed = before;
      const id = ++sequence;
      owner = id;
      const operation: SubjectRatingWriteOperation = {
        id,
        sequence: id,
        ownsCache: () => owner === id,
        commit: (value) => {
          committed = value;
          if (owner === id) owner = 0;
        },
        rollback: (fallback) => {
          if (owner !== id) return null;
          owner = 0;
          return committed ?? fallback;
        },
        preserveUncertainty: (value) => {
          committed = value;
          if (owner === id) owner = 0;
        },
      };
      return operation;
    },
  };
}

const document = renderedDocument('');

function fragment(markup: string) {
  const root = document.createElement('div');
  root.innerHTML = markup;
  return root;
}

function view(
  state: RatingControlState,
  { question = ratingQuestion, pending = false, locale = 'en', discrete = false } = {},
) {
  const html = renderToStaticMarkup(
    createElement(RatingControlView, {
      question,
      subjectId,
      locale,
      returnTo,
      state,
      pending,
      discrete,
      failure: null,
      onSet: () => {},
      onClear: () => {},
    }),
  );
  // Parse the script-free form as active markup independently of the enhanced control.
  const [interactive, fallback] = html.split('<noscript>');
  return {
    control: fragment(interactive!),
    fallback: fallback ? fragment(fallback.split('</noscript>')[0]!) : undefined,
  };
}

test.each([
  { units: 15, rangeValue: 15, text: '7.5 / 10', pending: false, locale: 'en' },
  { units: null, rangeValue: 10, text: null, pending: false, locale: 'en' },
  { units: 0, rangeValue: 0, text: '0 / 10', pending: false, locale: 'en' },
  { units: 20, rangeValue: 20, text: '10 / 10', pending: true, locale: 'en' },
  { units: 15, rangeValue: 15, text: '7.5 / 10', pending: false, locale: 'zh-Hans' },
  { units: 15, rangeValue: 15, text: '7,5 / 10', pending: false, locale: 'de' },
  { units: null, rangeValue: 10, text: null, pending: true, locale: 'zh-Hans' },
  { units: 15, rangeValue: 15, text: '7,5 / 10', pending: true, locale: 'fr' },
] as const)(
  'the native rating input owns its label and current value text: %j',
  ({ units, rangeValue, text, pending, locale }) => {
    const options = { locale };
    const value = text ?? m.subject_rating_control_unrated({}, options);
    const { control, fallback } = view({ kind: 'ready', units }, { pending, locale });
    const range = control.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(control.querySelectorAll('input[type="range"], [role="slider"]')).toHaveLength(1);
    expect(range.getAttribute('aria-label')).toBe(ratingQuestion.label);
    expect(range.getAttribute('aria-valuetext')).toBe(value);
    expect(range.getAttribute('aria-valuenow')).toBe(String(units ?? 0));
    expect(range.disabled).toBe(pending);
    expect(range.getAttribute('tabindex')).not.toBe('-1');
    const score = control.querySelector<HTMLButtonElement>('[data-slot=rating-control-value]')!;
    expect(score.textContent).toBe(value.replace(' / ', '/'));
    expect(score.disabled).toBe(pending);
    expect(control.querySelectorAll('[aria-valuetext]')).toHaveLength(1);
    expect(control.querySelector('[role="group"][aria-label], [role="group"][aria-labelledby]')).toBeNull();
    expect(range.closest('[aria-busy]')?.getAttribute('aria-busy')).toBe(String(pending));

    const actions = [...control.querySelectorAll('button')];
    const save = m.subject_rating_control_save({}, options);
    const clear = m.subject_rating_control_clear({}, options);
    expect(actions.find((button) => button.textContent === save)?.disabled).toBe(true);
    expect(actions.find((button) => button.textContent === clear)?.disabled).toBe(pending || units === null);
    for (const action of actions) expect(action.type).toBe('button');

    const native = fallback!.querySelector('form')!;
    expect(native.method).toBe('post');
    expect(native.getAttribute('action')).toBe(returnTo);
    for (const input of [range, native.querySelector<HTMLInputElement>('input[type="range"]')!]) {
      expect(input.name).toBe('units');
      expect([input.min, input.max, input.step, input.value]).toEqual([
        '0',
        '20',
        '1',
        String(input === range ? (units ?? 0) : rangeValue),
      ]);
    }
    const intents = [...native.querySelectorAll('button')];
    expect(intents).toHaveLength(units === null ? 1 : 2);
    expect(intents.find((button) => button.value === 'save')?.textContent).toBe(save);
    if (units !== null) expect(intents.find((button) => button.value === 'clear')?.textContent).toBe(clear);
    for (const action of intents) {
      expect(action.name).toBe('intent');
      expect(action.type).toBe('submit');
      expect(action.disabled).toBe(false);
    }
  },
);

test('a shared Work question with the standard bounds still displays a literal 17 out of 20', () => {
  const question = { ...ratingQuestion, id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02' };
  const { control } = view({ kind: 'ready', units: 17 }, { question, discrete: true });
  const slider = control.querySelector<HTMLInputElement>('input[type="range"]')!;
  expect(slider.value).toBe('17');
  expect(slider.getAttribute('aria-valuetext')).toBe('17 / 20');
  expect(control.querySelector('[data-slot=rating-control-value]')?.textContent).toBe('17/20');
});

test('a custom question names its range and keeps its shifted scale in stored units', () => {
  const question = {
    ...ratingQuestion,
    id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02',
    label: 'How much did you like this work?',
    scale: { min: 4, max: 44, displayStep: 4 },
  };
  for (const units of [null, 4]) {
    const { control } = view({ kind: 'ready', units }, { question });
    const input = control.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(input.getAttribute('aria-label')).toBe(question.label);
    expect([input.min, input.max, input.step, input.value]).toEqual(['4', '44', '4', String(units ?? 24)]);
    expect(input.getAttribute('aria-valuetext')).toBe(
      units === null ? m.subject_rating_control_unrated({}, { locale: 'en' }) : '4 / 44',
    );
    expect(control.textContent).toContain(m.rating_native_scale({ min: '4', max: '44', step: '4' }, { locale: 'en' }));
  }
});

test('personal availability distinguishes preparation, a guest action and unavailable answers in every launch locale', () => {
  for (const locale of ['en', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'de', 'es', 'fr'] as const) {
    const options = { locale };
    for (const kind of ['unknown', 'signed-out', 'unavailable'] as const) {
      const { control, fallback } = view({ kind }, { locale });
      const status = control.querySelector('[role="status"]');
      if (kind === 'signed-out') expect(status).toBeNull();
      else
        expect(status?.textContent).toBe(
          kind === 'unknown'
            ? m.subject_rating_control_preparing({}, options)
            : m.subject_rating_control_unavailable({}, options),
        );
      expect(!!control.querySelector('[aria-busy="true"]')).toBe(kind === 'unknown');
      expect(control.querySelector('form, button, input[type="range"], output')).toBeNull();
      expect(control.textContent).not.toContain(m.subject_rating_control_unrated({}, options));
      const signIn = control.querySelector('a');
      if (kind === 'signed-out') {
        expect(signIn?.textContent).toBe(m.work_rating_rate({}, options));
        expect(signIn?.getAttribute('href')).toBe(`/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`);
        expect(fallback).toBeUndefined();
      } else expect(signIn).toBeNull();
      if (kind === 'unavailable') expect(fallback).toBeUndefined();
    }
  }
});

test('both personal rating consumers keep their public figure and question when the session or own answer is unavailable', () => {
  const client = new QueryClient();
  const sources: RatingSources = {
    question: { kind: 'ready', value: ratingQuestion },
    figure: {
      kind: 'ready',
      value: {
        questionId: QUESTION,
        populationId: GLOBAL,
        scale: ratingQuestion.scale,
        count: 1234,
        state: 'ready',
        mean: 8.4,
        score: 7.9,
      },
    },
    global: { kind: 'absent' },
    statistics: { kind: 'absent' },
  };
  const binding = personalLease();
  for (const session of ['unavailable', 'signed-in'] as const)
    for (const consumer of [
      createElement(WorkRatings, { subjectId, locale: 'en', domain: 'book' }),
      createElement(RatingsSection, { id: 'ratings', subject: subjectId, locale: 'en' }),
    ]) {
      const own = { reader: binding.reader, kind: 'unavailable' } as const;
      const control = { subjectId, locale: 'en', returnTo, session, own, binding };
      const personal = createElement(RatingControlContext.Provider, { value: control }, consumer);
      const ratings = createElement(RatingsContext.Provider, { value: sources }, personal);
      const root = fragment(renderToStaticMarkup(createElement(QueryClientProvider, { client }, ratings)));
      expect(root.textContent).toContain(m.subject_rating_control_unavailable({}, { locale: 'en' }));
      expect(root.textContent).toContain(ratingQuestion.label);
      expect(root.textContent).toContain('8.4');
      expect(root.textContent).toContain('1,234');
      expect(root.querySelector('input[type="range"], output, form, a[href*="/auth/sign-in"]')).toBeNull();
    }
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  client.clear();
});

test('a missing own vote is unrated while denied own-vote reads hide the control', async () => {
  const request = new Request('https://site.example/en/subjects/example', {
    headers: { authorization: 'Bearer reader' },
  });
  const reader = await preparedRatingReader(request, 'Bearer reader');
  const read = async (status: number, units?: number) => {
    const client = {
      subjects: () => ({
        ratings: () => ({
          vote: { get: async () => ({ status, ...(units === undefined ? {} : { data: { units } }) }) },
        }),
      }),
    } as never;
    return readOwnRating(client, request, {}, subjectId);
  };

  await expect(read(200, 15)).resolves.toEqual({ reader, kind: 'ready', units: 15 });
  await expect(read(404)).resolves.toEqual({ reader, kind: 'ready', units: null });
  await expect(read(401)).resolves.toEqual({ reader, kind: 'unavailable' });
  await expect(read(403)).resolves.toEqual({ reader, kind: 'unavailable' });
});

test('writes update the personal query optimistically, carry idempotency keys and restore failed values', async () => {
  const client = new QueryClient();
  const binding = personalLease();
  const queryKey = subjectOwnRatingQuery(subjectId, 'en', binding.scope).queryKey;
  client.setQueryData(queryKey, { reader: binding.reader, kind: 'ready', units: 8 } as const);

  let finish!: (ok: boolean) => void;
  let written: { units: number | null; idempotencyKey: string; expectedReader: string } | undefined;
  let failures = 0;
  const write = (input: { units: number | null; idempotencyKey: string; expectedReader: string }) => {
    written = input;
    return new Promise<boolean>((resolve) => {
      finish = resolve;
    });
  };
  const operation = applyOptimisticRatingChange({
    queryClient: client,
    subjectId,
    locale: 'en',
    binding,
    units: 15,
    write,
    onFailure: () => failures++,
  });

  expect(client.getQueryData(queryKey)).toEqual({ reader: binding.reader, kind: 'ready', units: 15 });
  finish(false);
  await expect(operation).resolves.toBe(false);
  expect(written).toMatchObject({ units: 15, expectedReader: binding.reader });
  expect(written?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
  expect(client.getQueryData(queryKey)).toEqual({ reader: binding.reader, kind: 'ready', units: 8 });
  expect(failures).toBe(1);

  await client.cancelQueries();
});

test('a current write with an uncertain response keeps its optimistic value and reports uncertainty', async () => {
  const client = new QueryClient();
  const binding = personalLease();
  const queryKey = subjectOwnRatingQuery(subjectId, 'en', binding.scope).queryKey;
  client.setQueryData(queryKey, { reader: binding.reader, kind: 'ready', units: 8 } as const);
  const failures: { uncertain: boolean }[] = [];

  await expect(
    applyOptimisticRatingChange({
      queryClient: client,
      subjectId,
      locale: 'en',
      binding,
      units: 15,
      write: async () => {
        throw new Error('The response was lost after dispatch');
      },
      onFailure: (failure) => failures.push(failure),
    }),
  ).resolves.toBe(false);

  expect(client.getQueryData(queryKey)).toEqual({ reader: binding.reader, kind: 'ready', units: 15 });
  expect(failures).toEqual([{ uncertain: true }]);
  await client.cancelQueries();
});

test('an uncertain write result keeps the optimistic value for the same command', async () => {
  const client = new QueryClient();
  const binding = personalLease();
  const queryKey = subjectOwnRatingQuery(subjectId, 'en', binding.scope).queryKey;
  client.setQueryData(queryKey, { reader: binding.reader, kind: 'ready', units: 0 } as const);
  const key = '11111111-1111-4111-8111-111111111111';
  const writes: string[] = [];
  const failures: { uncertain: boolean; stale?: boolean }[] = [];

  await expect(
    applyOptimisticRatingChange({
      queryClient: client,
      subjectId,
      locale: 'en',
      binding,
      units: 15,
      pendingCommand: { units: 15, key },
      write: async (input) => {
        writes.push(input.idempotencyKey);
        return 'uncertain';
      },
      onFailure: (failure) => failures.push(failure),
    }),
  ).resolves.toBe(false);

  expect(writes).toEqual([key]);
  expect(client.getQueryData(queryKey)).toEqual({ reader: binding.reader, kind: 'ready', units: 15 });
  expect(failures).toEqual([{ uncertain: true }]);
  await client.cancelQueries();
});

test('a stale review restores the previous value and does not reuse that command', async () => {
  const client = new QueryClient();
  const binding = personalLease();
  const queryKey = subjectOwnRatingQuery(subjectId, 'en', binding.scope).queryKey;
  client.setQueryData(queryKey, { reader: binding.reader, kind: 'ready', units: 8 } as const);
  const failures: { uncertain: boolean; stale?: boolean }[] = [];

  await expect(
    applyOptimisticRatingChange({
      queryClient: client,
      subjectId,
      locale: 'en',
      binding,
      units: 15,
      write: async () => 'stale',
      onFailure: (failure) => failures.push(failure),
    }),
  ).resolves.toBe(false);

  expect(client.getQueryData(queryKey)).toEqual({ reader: binding.reader, kind: 'ready', units: 8 });
  expect(failures).toEqual([{ uncertain: false, stale: true }]);
  await client.cancelQueries();
});

test('matching current readback keeps original-command recovery separate from ordinary Save', () => {
  const html = renderToStaticMarkup(
    createElement(RatingRecoveryView, {
      original: { units: 15, question: { ...ratingQuestion, meaning: ratingQuestion.label } },
      currentScale: ratingQuestion.scale,
      locale: 'en',
      pending: false,
      reading: { kind: 'ready', units: 15 },
      onRetry: () => {},
      onRead: () => {},
    }),
  );
  const actions = [...fragment(html).querySelectorAll('button')];
  expect(actions).toHaveLength(2);
  expect(actions.map((button) => button.textContent)).toEqual([
    m.subject_rating_control_read_current({}, { locale: 'en' }),
    m.subject_rating_control_retry_save({}, { locale: 'en' }),
  ]);
  expect(html).toContain(m.subject_rating_control_uncertain({}, { locale: 'en' }));
  expect(html).toContain(m.subject_rating_control_read_separate({}, { locale: 'en' }));
});

test('setting, changing and clearing each issue one bounded write', async () => {
  const client = new QueryClient();
  const binding = personalLease();
  const queryKey = subjectOwnRatingQuery(subjectId, 'en', binding.scope).queryKey;
  client.setQueryData(queryKey, { reader: binding.reader, kind: 'ready', units: null } as const);
  const writes: { units: number | null; idempotencyKey: string; expectedReader: string }[] = [];
  const write = async (input: { units: number | null; idempotencyKey: string; expectedReader: string }) => {
    writes.push(input);
    return true;
  };

  for (const units of [15, 18, null])
    await applyOptimisticRatingChange({
      queryClient: client,
      subjectId,
      locale: 'en',
      binding,
      units,
      write,
      onFailure: () => {},
    });

  expect(writes.map(({ units }) => units)).toEqual([15, 18, null]);
  expect(new Set(writes.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(3);
  expect(writes.every(({ idempotencyKey }) => /^[0-9a-f-]{36}$/i.test(idempotencyKey))).toBe(true);
  expect(client.getQueryData(queryKey)).toEqual({ reader: binding.reader, kind: 'ready', units: null });
  await client.cancelQueries();
});

test.each(['successful', 'rejected', 'uncertain', 'retired'] as const)(
  'dependent rating views refresh only after a current acknowledgement: %s',
  async (outcome) => {
    const client = new QueryClient();
    const binding = personalLease();
    const consumers = [
      ['personal-library-current', 'reader-a', 'score-order'],
      ['own-votes', 'reader-a', 'current-page'],
      ['collection-page', 'collection', 'score-order'],
      subjectRatingQuery(subjectId, 'en').queryKey,
    ];
    const unrelated = subjectRatingQuery('another-subject', 'en').queryKey;
    for (const key of [...consumers, unrelated]) client.setQueryData(key, 'independent readback');
    let finish!: (value: 'successful' | 'rejected' | 'uncertain') => void;
    const pending = applyOptimisticRatingChange({
      queryClient: client,
      subjectId,
      locale: 'en',
      binding,
      units: 0,
      write: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
      onFailure: () => {},
    });
    for (const key of consumers) expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    if (outcome === 'retired') binding.retire();
    finish(outcome === 'retired' ? 'successful' : outcome);
    expect(await pending).toBe(outcome === 'successful');
    for (const key of consumers) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(outcome === 'successful');
      expect(client.getQueryData(key)).toBe('independent readback');
    }
    expect(client.getQueryState(unrelated)?.isInvalidated).toBe(false);
    client.clear();
  },
);
