import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { readFeaturedWorkRatings } from '../src/features/pages/work-rating-sources-read';
import { preparedRatingReader } from '../src/features/pages/subject-ratings';
import { QUESTION } from '../src/ratings/question-ids';

const id = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const work = id(1);
const media = id(2);
const literature = id(3);
const literaryQuestion = id(4);
const other = id(5);
const hidden = id(6);

function kernel({ retired = false, questionRealm = literature, noVotes = false } = {}) {
  const calls: Request[] = [];
  const native = createKernelClient('https://kernel.test', {
    fetch: async (raw, init) => {
      const req = new Request(raw, init);
      calls.push(req);
      const url = new URL(req.url);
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
      if (url.pathname.startsWith('/v1/rating-questions/')) {
        const question = url.pathname.split('/').pop();
        return Response.json({
          id: question,
          revision: 1,
          label: question === QUESTION ? 'Overall' : 'Literature',
          grain: 'work',
          scale: { min: 0, max: question === QUESTION ? 20 : 5, displayStep: 1 },
          ...(question !== QUESTION
            ? { realmId: questionRealm, lifecycle: { state: retired ? 'retired' : 'active', revision: 1 } }
            : {}),
        });
      }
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
const visit = { subjectId: work, domain: 'book' as const, locale: 'en', expectedReader: null };
const env = {
  WORK_RATING_SOURCES: JSON.stringify({ press: { book: media }, questions: { [literature]: literaryQuestion } }),
};

test('the public press score is the configured Realm aggregate for this work domain', async () => {
  const { native, calls } = kernel();
  const request = new Request('https://test.example');
  const data = await readFeaturedWorkRatings(native, request, env, visit);
  expect(data?.press).toMatchObject({
    id: media,
    name: 'Critics',
    question: { id: QUESTION },
    figure: { count: 5, mean: 2 },
  });
  expect(data?.realms).toEqual([]);
  expect(calls.some(({ url }) => url.includes('/follows'))).toBe(false);
  const game = await readFeaturedWorkRatings(native, request, env, { ...visit, domain: 'game' });
  expect(game?.press).toBeNull();
});

test('the current Realm comes first, subscriptions cannot duplicate media or disclose a refused Realm', async () => {
  const { native, calls } = kernel();
  const request = new Request('https://test.example', { headers: { authorization: 'Bearer viewer' } });
  const expectedReader = await preparedRatingReader(request, 'Bearer viewer');
  const data = await readFeaturedWorkRatings(native, request, env, { ...visit, realm: literature, expectedReader });
  expect(data?.realms.map((r) => r.id)).toEqual([literature, other]);
  expect(data?.realms[0]?.question.id).toBe(QUESTION);
  expect(data?.questions?.[0]).toMatchObject({
    id: literature,
    question: { id: literaryQuestion, label: 'Literature', scale: { max: 5 } },
  });
  const follows = calls.filter((r) => new URL(r.url).pathname === '/v1/follows');
  expect(follows).toHaveLength(1);
  expect(new URL(follows[0]!.url).searchParams.get('targetType')).toBe('realm');
  expect(calls.every((r) => r.headers.get('authorization') === 'Bearer viewer')).toBe(true);
});

test('retired and foreign questions cannot label a Realm, and a changed viewer receives no earlier data', async () => {
  const request = new Request('https://test.example');
  for (const flags of [{ retired: true }, { questionRealm: other }]) {
    const { native } = kernel(flags);
    const data = await readFeaturedWorkRatings(native, request, env, { ...visit, realm: literature });
    expect(data?.realms[0]?.question.id).toBe(QUESTION);
    expect(data?.questions).toEqual([]);
    expect(data?.press?.id).toBe(media);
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
  expect(data?.realms).toEqual([]);
  expect(data?.places).toEqual([{ id: literature, name: 'Readers' }]);
  const refused = await readFeaturedWorkRatings(native, request, {}, { ...visit, realm: hidden });
  expect(refused?.places).toEqual([]);
});
