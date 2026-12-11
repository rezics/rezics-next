import { expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { KernelClient } from '@rezics/client';
import { loadMyRealms } from '../src/community/realm-page-model';
import memberships from '../src/kernel/recorded/my-realms.json';
import { ExistingReviewNotice, SignInPrompt } from '../src/threads/write-prompts';
import { subjectPublicationHref } from '../src/features/pages/subject-community-navigation';
import { canSubmitThread, selectedReviewSubject } from '../src/threads/review-policy';
import { loadCurrentReviewVote, selectedVoteCitation, STANDARD_QUESTION_ID } from '../src/threads/review-vote';
import { startThreadRequest } from '../src/threads/post-writes';
import { ReplyIntent, type ReplyCommand } from '../src/threads/reply-context-intent';
import { ViewHeadingActions } from '../src/features/pages/view-heading';

const app = join(import.meta.dir, '..');
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;

function snapshot(text: string) {
  return {
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { id: 'paragraph' }, content: [{ type: 'text', text }] }],
    },
  } as const;
}

test.each(['ordinary', 'exact'] as const)('%s publications preserve an exact review vote citation', async (mode) => {
  const sent: unknown[] = [];
  const fakeClient = {
    threads: Object.assign(() => ({}), {
      post: async (body: unknown) => {
        sent.push(body);
        return { data: { thread: { id: id(4) } } };
      },
    }),
  } as unknown as KernelClient;
  const request = new Request('https://rezics.test/', { headers: { authorization: 'Bearer viewer' } });
  const body = snapshot('A careful review');
  const refusal = () => ({ ok: false as const, reason: 'unavailable' as const });
  const common = {
    placeId: id(1),
    subjectId: id(3),
    ...(mode === 'exact' ? { audienceId: id(6) } : {}),
    title: 'Review title',
    body,
    idempotencyKey: id(2),
  };

  await startThreadRequest(
    {
      ...common,
      kind: 'review',
      voteCitation: { questionId: id(5), units: 14, revision: 8 },
    },
    request,
    {},
    fakeClient,
    refusal,
  );
  await startThreadRequest(common, request, {}, fakeClient, refusal);

  expect(sent[0]).toMatchObject({
    kind: 'review',
    placeId: id(1),
    subjectId: id(3),
    voteCitation: { questionId: id(5), units: 14, revision: 8 },
  });
  expect(sent[0]).not.toHaveProperty('boardId');
  expect(sent[0]).not.toHaveProperty('subjectIds');
  expect(sent[1]).toMatchObject({ placeId: id(1), subjectId: id(3), visibility: 'published' });
  expect(sent[1]).not.toHaveProperty('boardId');
  if (common.audienceId) {
    expect(sent[0]).toHaveProperty('audienceId', common.audienceId);
    expect(sent[1]).toMatchObject({ audienceId: common.audienceId, kind: 'discussion' });
  } else {
    expect(sent[0]).not.toHaveProperty('audienceId');
    expect(sent[1]).not.toHaveProperty('audienceId');
    expect(sent[1]).not.toHaveProperty('kind');
  }
  expect(sent[1]).not.toHaveProperty('voteCitation');
});

test('a reviews board requires one picked or preset subject and publishes a review thread', () => {
  const choices = [{ id: id(3) }, { id: id(4) }];

  expect(canSubmitThread('reviews', null)).toBe(false);
  expect(canSubmitThread('reviews', id(3))).toBe(true);
  expect(canSubmitThread('discussion', null)).toBe(true);
  expect(selectedReviewSubject(choices)).toBe(id(3));
  expect(selectedReviewSubject([])).toBeNull();
});

test("a review can cite the author's current vote and sends its question, units and revision", () => {
  const vote = { questionId: STANDARD_QUESTION_ID, units: 14, revision: 8 };

  expect(selectedVoteCitation(vote, true)).toEqual(vote);
  expect(selectedVoteCitation(vote, false)).toBeUndefined();
  expect(selectedVoteCitation(null, true)).toBeUndefined();
});

test('an unavailable private vote cannot manufacture a review citation', async () => {
  const requested: string[] = [];
  const client = {
    subjects: ({ id: subjectId }: { id: string }) => ({
      ratings: ({ questionId }: { questionId: string }) => ({
        vote: {
          get: async () => {
            requested.push(`${subjectId}:${questionId}`);
            return { status: 503, error: { value: { code: 'unavailable' } } };
          },
        },
      }),
    }),
  } as unknown as KernelClient;
  const current = await loadCurrentReviewVote(client, id(14), 'Bearer viewer');

  expect(requested).toEqual([`${id(14)}:${STANDARD_QUESTION_ID}`]);
  expect(current).toEqual({ kind: 'unavailable' });
  expect(current && 'kind' in current ? undefined : selectedVoteCitation(current, true)).toBeUndefined();
});

test('a private vote 404 represents no current vote', async () => {
  const client = {
    subjects: () => ({
      ratings: () => ({
        vote: { get: async () => ({ status: 404, error: { value: { code: 'not_found' } } }) },
      }),
    }),
  } as unknown as KernelClient;

  const current = await loadCurrentReviewVote(client, id(14), 'Bearer viewer');

  expect(current).toBeNull();
  expect(selectedVoteCitation(current, true)).toBeUndefined();
});

test('a duplicate live review links to the existing review', () => {
  const markup = renderToStaticMarkup(createElement(ExistingReviewNotice, { reviewId: id(9) }));

  expect(markup).toContain(`href="/en/threads/${id(9)}"`);
  expect(markup).toContain('You already have a published review for this subject in this publication place.');
  expect(markup).toContain('Open your existing review');
});

test('a review conflict uses the optional native id without reading the subject index', async () => {
  const existingReviewId = id(9);
  const calls: string[] = [];
  let problem: { code: string; existingThreadId?: string } = { code: 'conflict', existingThreadId: existingReviewId };
  const fakeClient = {
    threads: Object.assign(() => ({}), {
      post: async () => {
        calls.push('POST /v1/threads');
        return { status: 409, headers: new Headers(), error: { value: problem } };
      },
    }),
    boards: () => {
      calls.push('unexpected board lookup');
      throw new Error('Review conflicts must not look up a board');
    },
    subjects: () => {
      calls.push('unexpected subject index lookup');
      throw new Error('Review conflicts must not scan a subject index');
    },
  } as unknown as KernelClient;
  const sessionEnv = {
    AUTH_ISSUER: 'https://auth.example.test',
    API_RESOURCE: 'https://api.example.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'website',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: (name: string) => name,
      get: () => ({ credential: async () => ({ status: 'active', accessToken: 'token', subject: 'reader' }) }),
    },
  } as never;
  const request = new Request('https://rezics.test/', {
    headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
  });
  const body = snapshot('A second review');
  const result = await startThreadRequest(
    { boardId: id(1), title: 'Review title', body, idempotencyKey: id(2), kind: 'review', subjectId: id(3) },
    request,
    sessionEnv,
    fakeClient,
    () => ({ ok: false, reason: 'conflict' }),
  );

  expect(result).toMatchObject({ ok: false, reason: 'conflict', existingReviewId });
  problem = { code: 'conflict' };
  const noExtension = await startThreadRequest(
    { boardId: id(1), title: 'Review title', body, idempotencyKey: id(4), kind: 'review', subjectId: id(3) },
    request,
    sessionEnv,
    fakeClient,
    () => ({ ok: false, reason: 'conflict' }),
  );
  expect(noExtension).toEqual({ ok: false, reason: 'conflict' });
  expect(calls).toEqual(['POST /v1/threads', 'POST /v1/threads']);
});

test('the scoped review composer has a return-to sign-in address', () => {
  const realmId = id(6);
  const subjectId = id(3);
  const returnTo = `/en/subjects/${subjectId}/book/reviews#subject-community-reviews`;
  const composer = subjectPublicationHref({ locale: 'en', placeId: realmId, subjectId, kind: 'review', returnTo });
  const destination = new URL(composer, 'https://rezics.test');
  expect(destination.pathname).toBe(`/en/subjects/${subjectId}/publish/${realmId}/review`);
  expect(destination.searchParams.get('returnTo')).toBe(returnTo);
  const signIn = renderToStaticMarkup(
    createElement(SignInPrompt, { returnTo: composer, label: 'Sign in to write a review', compact: true }),
  );
  expect(signIn).toContain(`href="/auth/sign-in?return_to=${encodeURIComponent(composer)}"`);
});

test('the subject Reviews view renders its write action beside the view heading', () => {
  const markup = renderToStaticMarkup(
    createElement(ViewHeadingActions, {
      label: 'Reviews',
      actions: createElement('button', { type: 'button' }, 'Write a review'),
    }),
  );
  const heading = markup.indexOf('Reviews');
  const action = markup.indexOf('Write a review');
  expect(heading).toBeGreaterThanOrEqual(0);
  expect(action).toBeGreaterThan(heading);
});

test('review writing adds one current vote read and one paged My Realms read', async () => {
  const calls: string[] = [];
  const subjectId = id(3);
  const client = {
    subjects: ({ id: requestedSubject }: { id: string }) => ({
      ratings: ({ questionId }: { questionId: string }) => ({
        vote: {
          get: async (options?: { headers?: { authorization?: string } }) => {
            calls.push(
              `GET /v1/subjects/${requestedSubject}/ratings/${questionId}/vote ${options?.headers?.authorization}`,
            );
            return { data: { units: 14, revision: 8 } };
          },
        },
      }),
    }),
    me: {
      realms: {
        get: async (options?: { query?: { cursor?: string } }) => {
          calls.push(`GET /v1/me/realms${options?.query?.cursor ? `?cursor=${options.query.cursor}` : ''}`);
          return { status: 200, data: memberships };
        },
      },
    },
  } as unknown as KernelClient;
  const vote = await loadCurrentReviewVote(client, subjectId, 'Bearer reader');
  const request = new Request(`https://rezics.test/en/subjects/${subjectId}/reviews`, {
    headers: { authorization: 'Bearer reader' },
  });
  const realms = await loadMyRealms(client, request, {}, {});

  expect(vote).toEqual({ questionId: STANDARD_QUESTION_ID, units: 14, revision: 8 });
  expect(realms).toEqual({
    signedIn: true,
    realms: memberships.items.map(({ realmId, name, current }) => ({ realmId, name, current })),
    next: null,
    readerOrigin: { kind: 'unavailable' },
  });
  expect(calls).toEqual([
    `GET /v1/subjects/${subjectId}/ratings/${STANDARD_QUESTION_ID}/vote Bearer reader`,
    'GET /v1/me/realms',
  ]);
});

test('review interface copy is present in all eight locales', () => {
  const locales = ['de', 'en', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant'];
  const files = new Set(readdirSync(join(app, 'messages')));
  for (const locale of locales) {
    expect(files.has(`${locale}.json`)).toBe(true);
    const messages = JSON.parse(readFileSync(join(app, 'messages', `${locale}.json`), 'utf8')) as Record<
      string,
      string
    >;
    expect(messages.thread_review_subject, locale).toBeTruthy();
    expect(messages.thread_review_cite_vote, locale).toBeTruthy();
    expect(messages.thread_review_vote_none, locale).toBeTruthy();
    expect(messages.thread_review_vote_read_failed, locale).toBeTruthy();
    expect(messages.thread_review_vote_retry, locale).toBeTruthy();
    expect(messages.thread_review_write, locale).toBeTruthy();
    expect(messages.thread_review_duplicate, locale).toBeTruthy();
  }
});

test('a pending review with a lost response retries only its original subject, exact citation and key', async () => {
  const originalContext = {
    kind: 'review' as const,
    subjectId: id(3),
    voteCitation: { questionId: id(5), units: 14, revision: 8 },
  };
  type Context = { kind: 'review'; subjectId: string; voteCitation?: typeof originalContext.voteCitation };
  const intent = new ReplyIntent<Context>(id(2));
  const draft = { title: 'Review title', body: snapshot('A careful review'), mediaIds: [id(6)] };
  const scope = JSON.stringify([null, id(1), 'viewer', 'csrf']);
  const calls: { payload: unknown; key: string }[] = [];
  let loseResponse!: () => void;
  let entered!: () => void;
  const pending = new Promise<void>((resolve) => (entered = resolve));
  const client = {
    threads: Object.assign(() => ({}), {
      post: async (payload: unknown, options: { headers: { 'idempotency-key': string } }) => {
        calls.push({ payload: structuredClone(payload), key: options.headers['idempotency-key'] });
        if (calls.length === 1) {
          entered();
          await new Promise<void>((_resolve, reject) => {
            loseResponse = () => reject(new Error('Response lost after commit'));
          });
        }
        return { data: { thread: { id: id(4) } } };
      },
    }),
  } as unknown as KernelClient;
  const request = new Request('https://rezics.test/', { headers: { authorization: 'Bearer viewer' } });
  let currentContext: Context = structuredClone(originalContext);
  const send = async (command: ReplyCommand<Context>) => {
    const result = await startThreadRequest(
      { boardId: id(1), ...command, ...command.submissionContext! },
      request,
      {},
      client,
      () => ({ ok: false, reason: 'unavailable' }),
    );
    intent.settle(result.ok || result.reason !== 'unavailable');
    return result;
  };
  const original = intent.prepare({ ...draft, submissionContext: currentContext }, null, scope);
  intent.settle(false);
  const first = send(original);
  await pending;
  currentContext.subjectId = id(7);
  currentContext.voteCitation!.units = 0;
  currentContext.voteCitation!.revision = 9;
  expect(intent.canPrepare({ ...draft, submissionContext: currentContext }, null, scope)).toBe(false);
  expect(calls).toHaveLength(1);
  loseResponse();
  expect(await first).toEqual({ ok: false, reason: 'unavailable' });

  // An unavailable current-vote read cannot turn this submitted citation into an uncited retry.
  currentContext = { kind: 'review', subjectId: originalContext.subjectId };
  expect(intent.canPrepare({ ...draft, submissionContext: currentContext }, null, scope)).toBe(false);
  expect(calls).toHaveLength(1);
  const retry = intent.prepare({ ...draft, submissionContext: originalContext }, null, scope);
  expect(retry).toBe(original);
  expect(await send(retry)).toMatchObject({ ok: true, thread: { id: id(4) } });
  expect(calls).toHaveLength(2);
  expect(calls[1]).toEqual(calls[0]);
  expect(calls[0]).toEqual({
    key: JSON.stringify(id(2)),
    payload: {
      boardId: id(1),
      title: draft.title,
      body: draft.body,
      licence: 'LicenseRef-rezics-terms',
      kind: 'review',
      subjectIds: [originalContext.subjectId],
      voteCitation: originalContext.voteCitation,
      visibility: 'published',
      mediaIds: draft.mediaIds,
    },
  });
});
