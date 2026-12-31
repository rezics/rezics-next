import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { readFeaturedWorkRatings } from '../src/features/pages/work-rating-sources-read';
import type { WorkQuestionRequest } from '../src/features/pages/work-question-vote';
import { resolveWorkQuestionVote } from '../src/ratings/own-votes/work-question';
import { preparedRatingReader } from '../src/features/pages/subject-ratings';
import { QUESTION } from '../src/ratings/question-ids';

const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const work = id(1);
const media = id(2);
const literature = id(3);
const literaryQuestion = id(4);
const other = id(5);
const hidden = id(6);

function kernel({
  retired = false,
  questionRealm = literature,
  noVotes = false,
  grain = 'work',
  target = work,
  type = 'schema:Book',
  types = [type],
  denied = false,
} = {}) {
  const calls: Request[] = [];
  const native = createKernelClient('https://kernel.test', {
    fetch: async (raw, init) => {
      const req = new Request(raw, init);
      calls.push(req);
      const url = new URL(req.url);
      if (req.method === 'DELETE' && url.pathname.endsWith('/vote'))
        return Response.json({ code: 'conflict' }, { status: 409 });
      if (url.pathname === '/v1/follows') {
        const edges = [hidden, media, other, literature].map((realm) => ({
          state: 'following',
          targetId: realm,
          targetType: 'realm',
          target: { id: realm },
          destination: { kind: 'realm', realmId: realm },
        }));
        return Response.json({ follows: edges, next: null });
      }
      if (url.pathname === '/v1/rating-questions') {
        const realmId = url.searchParams.get('realm');
        const ratingQuestions = [literaryQuestion, id(10)].map((question, index) => ({
          id: question,
          revision: 1,
          label: index === 0 ? 'Literature' : 'Pacing',
          realmId,
          lifecycle: { state: 'active', revision: 1 },
          grain: 'work',
          scale: { min: 0, max: 5, displayStep: 1 },
        }));
        return Response.json({ ratingQuestions, next: 'more' });
      }
      if (url.pathname.startsWith('/v1/rating-questions/')) {
        const question = url.pathname.split('/').pop();
        if (denied && question !== QUESTION) return new Response(null, { status: 404 });
        return Response.json({
          id: question,
          revision: 1,
          label: question === QUESTION ? 'Overall' : 'Literature',
          ...(question !== QUESTION && grain === 'release' ? { meaning: 'Literature' } : {}),
          grain: question === QUESTION ? 'work' : grain,
          scale: { min: 0, max: question === QUESTION ? 20 : 5, displayStep: 1 },
          ...(question !== QUESTION
            ? { realmId: questionRealm, lifecycle: { state: retired ? 'retired' : 'active', revision: 1 } }
            : {}),
        });
      }
      if (url.pathname === `/v1/subjects/${work}`)
        return Response.json({
          subject: { id: target, type },
          summary: { id: target, type, types, creativeWork: type !== 'rezics:SoftwareRelease' },
        });
      if (url.pathname.startsWith('/v1/realms/')) {
        const realm = url.pathname.split('/').pop();
        return realm === hidden
          ? new Response(null, { status: 404 })
          : Response.json({ realm: { realmId: realm, title: realm === media ? 'Critics' : 'Readers' } });
      }
      if (url.pathname === `/v1/subjects/${work}/ratings`) {
        const populations = url.searchParams.getAll('population');
        return Response.json({
          subject: work,
          question: url.searchParams.get('question'),
          figures: populations.map((population) =>
            noVotes
              ? {
                  population,
                  count: 0,
                  freshness: { asOf: null, updating: false },
                }
              : {
                  population,
                  count: 5,
                  mean: 2,
                  histogram: [0, 0, 5, ...Array(url.searchParams.get('question') === QUESTION ? 18 : 3).fill(0)],
                  freshness: { asOf: null, updating: false },
                },
          ),
        });
      }
      return new Response(null, { status: 404 });
    },
  });
  return { native, calls };
}
const visit = { draw: 0, subjectId: work, domain: 'book' as const, locale: 'en', expectedReader: null };
const env = {
  WORK_RATING_SOURCES: JSON.stringify({ press: { book: media }, questions: { [literature]: literaryQuestion } }),
};

test('a domain invitation samples one work question before reading any population', async () => {
  const { native, calls } = kernel();
  const request = new Request('https://test.example');
  const data = await readFeaturedWorkRatings(native, request, env, { ...visit, draw: 0.75 });
  expect(data?.prompt).toMatchObject({
    id: media,
    name: 'Critics',
    question: { id: id(10), label: 'Pacing' },
    figure: { count: 5, mean: 2 },
  });
  expect(data?.prompt?.assigned).toBeUndefined();
  expect(calls.some(({ url }) => url.includes('/follows'))).toBe(false);
  const directory = new URL(calls.find(({ url }) => url.includes('/rating-questions?'))!.url);
  expect(directory.searchParams.get('realm')).toBe(media);
  expect(directory.searchParams.get('grain')).toBe('work');
  expect(directory.searchParams.has('cursor')).toBe(false);
  expect(calls.filter(({url}) => url.includes('/ratings?'))).toHaveLength(1);
  expect(await readFeaturedWorkRatings(native, request, env, { ...visit, domain: 'game' })).toEqual({subjectId: work});
});

test('subscription sampling only hydrates one candidate and does not walk the rest on a refusal', async () => {
  for (const [draw, expected] of [[0, undefined], [0.5, other], [0.99, literature]] as const) {
    const { native, calls } = kernel();
    const request = new Request('https://test.example', { headers: { authorization: 'Bearer viewer' } });
    const expectedReader = await preparedRatingReader(request, 'Bearer viewer');
    const data = await readFeaturedWorkRatings(native, request, env, { ...visit, draw, expectedReader });
    expect(data?.prompt?.id).toBe(expected);
    expect(data?.contextual).toBeUndefined();
    const follows = calls.filter((r) => new URL(r.url).pathname === '/v1/follows');
    expect(follows).toHaveLength(1);
    expect(new URL(follows[0]!.url).searchParams.get('targetType')).toBe('realm');
    expect(calls.filter(({url}) => url.includes('/realms/'))).toHaveLength(1);
    expect(calls.every((r) => r.headers.get('authorization') === 'Bearer viewer')).toBe(true);
  }
});

test('a Realm visit keeps its overall and its separately configured invitation without reading subscriptions', async () => {
  const { native, calls } = kernel();
  const request = new Request('https://test.example', { headers: { authorization: 'Bearer viewer' } });
  const expectedReader = await preparedRatingReader(request, 'Bearer viewer');
  const data = await readFeaturedWorkRatings(native, request, env, { ...visit, realm: literature, expectedReader });
  expect(data?.contextual).toMatchObject({ id: literature, question: { id: QUESTION } });
  expect(data?.prompt).toMatchObject({
    id: literature,
    question: { id: literaryQuestion, label: 'Literature', scale: { max: 5 } },
    assigned: true,
  });
  expect(calls.some(({ url }) => url.includes('/follows'))).toBe(false);
  expect(calls.every((r) => r.headers.get('authorization') === 'Bearer viewer')).toBe(true);
});

test('retired, release and foreign questions cannot label a work, and a changed viewer receives no earlier data', async () => {
  const request = new Request('https://test.example');
  for (const flags of [{ retired: true }, { questionRealm: other }, { grain: 'release' }]) {
    const { native } = kernel(flags);
    const data = await readFeaturedWorkRatings(native, request, env, { ...visit, realm: literature });
    expect(data?.contextual?.question.id).toBe(QUESTION);
    expect(data?.prompt).toBeUndefined();
  }
  const { native, calls } = kernel();
  expect(
    await readFeaturedWorkRatings(native, request, env, { ...visit, expectedReader: 'another-reader' }),
  ).toBeNull();
  expect(calls).toHaveLength(0);
});

test('only a separately readable Realm can offer reviews when its population supplies no votes', async () => {
  const { native } = kernel({ noVotes: true });
  const request = new Request('https://test.example');
  const data = await readFeaturedWorkRatings(native, request, {}, { ...visit, realm: literature });
  expect(data?.contextual).toBeUndefined();
  expect(data?.place).toEqual({ id: literature, name: 'Readers' });
  const refused = await readFeaturedWorkRatings(native, request, {}, { ...visit, realm: hidden });
  expect(refused?.place).toBeUndefined();
});

test('the first answer needs both a disclosed question and a readable population, even at zero', async () => {
  for (const realm of [literature, hidden]) {
    const { native, calls } = kernel({ noVotes: true, questionRealm: realm });
    const data = await readFeaturedWorkRatings(
      native,
      new Request('https://test.example'),
      { WORK_RATING_SOURCES: JSON.stringify({ questions: { [realm]: literaryQuestion } }) },
      { ...visit, realm },
    );
    if (realm === hidden) expect(data?.prompt).toBeUndefined();
    else expect(data?.prompt).toMatchObject({
      id: realm, question: { id: literaryQuestion }, figure: {count: 0}, answerTarget: work,
    });
    expect(calls.some(({ url }) => url.endsWith('/vote'))).toBe(false);
  }
});

const input: WorkQuestionRequest = {
  expectedReader: id(7),
  expectedCredential: 'test',
  subjectId: work,
  realmId: literature,
  questionId: literaryQuestion,
  meaning: 'Literature',
  revision: 1,
  lifecycleRevision: 1,
  scale: { min: 0, max: 5, displayStep: 1 },
  change: { key: id(8), units: 4, audience: 'private', expectedRevision: null },
};

test('a directory choice need not be featured but an invitation becomes stale on reassignment', async () => {
  const { native, calls } = kernel();
  const { change: _change, ...address } = input;
  const signal = new AbortController().signal;
  const changed = JSON.stringify({questions: {[literature]: id(10)}});
  expect(await resolveWorkQuestionVote(native, 'Bearer viewer', changed, {...address, assigned:true}, signal)).toEqual({kind:'stale'});
  expect(calls).toHaveLength(0);
  expect(await resolveWorkQuestionVote(native, 'Bearer viewer', changed, address, signal)).toEqual({
    kind:'read', answer:{kind:'missing'},
  });
  expect(calls.filter(({url}) => url.endsWith('/vote'))).toHaveLength(1);
});

test('a community clear sends the observed vote revision on its exact pair and stops at a conflict', async () => {
  for (const releaseType of [undefined, 'bf:Instance', 'rezics:SoftwareRelease', 'wd:Q20631656', 'rezics:GameEdition'] as const) {
    const { native, calls } = kernel(releaseType ? { type: releaseType, grain: 'release' } : {});
    const change = { key: id(9), units: null, expectedRevision: 17 } as const;
    const result = await resolveWorkQuestionVote(
      native,
      'Bearer viewer',
      env.WORK_RATING_SOURCES,
      { ...input, ...(releaseType ? { releaseType } : {}), change },
      new AbortController().signal,
    );
    expect(result.kind).toBe('stale');
    const votes = calls.filter((request) => new URL(request.url).pathname.endsWith('/vote'));
    expect(votes).toHaveLength(1);
    const request = votes[0]!;
    expect(request.method).toBe('DELETE');
    expect(request.url).toBe(
      `https://kernel.test/v1/subjects/${work}/ratings/${literaryQuestion}/vote?expectedRevision=17`,
    );
    expect(request.body).toBeNull();
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(change.key));
    expect(request.headers.has('x-rating-observation')).toBe(false);
  }
});

test('withdrawal, stale definitions, releases and redirects stop the custom command before vote access', async () => {
  for (const flags of [
    { denied: true },
    { retired: true },
    { grain: 'release' },
    { target: other },
    { type: 'bf:Instance' },
    { type: 'schema:Episode' },
    { type: 'schema:PublicationVolume', types: ['schema:PublicationVolume', 'schema:Book'] },
    { questionRealm: other },
  ]) {
    const { native, calls } = kernel(flags);
    const result = await resolveWorkQuestionVote(
      native,
      'Bearer viewer',
      env.WORK_RATING_SOURCES,
      input,
      new AbortController().signal,
    );
    expect(result.kind).toBe(flags.denied ? 'unavailable' : 'stale');
    expect(calls.some(({ url }) => url.endsWith('/vote'))).toBe(false);
  }
});

test('a release selection never falls back to a configured Work question or a sibling target', async () => {
  for (const flags of [
    { grain: 'work' },
    { type: 'schema:Book' },
    { type: 'rezics:SoftwareRelease' },
    { target: other },
    { questionRealm: other },
    { retired: true },
  ]) {
    const { native, calls } = kernel({ type: 'bf:Instance', grain: 'release', ...flags });
    const result = await resolveWorkQuestionVote(
      native,
      'Bearer viewer',
      env.WORK_RATING_SOURCES,
      { ...input, releaseType: 'bf:Instance' },
      new AbortController().signal,
    );
    expect(result.kind).toBe('stale');
    expect(calls.some(({ url }) => url.endsWith('/vote'))).toBe(false);
  }
});

test('each exact release type opens its own native pair without Work configuration', async () => {
  const { change: _change, ...address } = input;
  for (const releaseType of ['bf:Instance', 'rezics:SoftwareRelease', 'wd:Q20631656', 'rezics:GameEdition'] as const) {
    const { native, calls } = kernel({ type: releaseType, grain: 'release' });
    const result = await resolveWorkQuestionVote(
      native,
      'Bearer viewer',
      undefined,
      { ...address, releaseType },
      new AbortController().signal,
    );
    expect(result).toEqual({ kind: 'read', answer: { kind: 'missing' } });
    expect(
      calls.filter(({ url }) => url.endsWith('/vote')).map((req) => [req.method, new URL(req.url).pathname]),
    ).toEqual([['GET', `/v1/subjects/${work}/ratings/${literaryQuestion}/vote`]]);
  }
});
