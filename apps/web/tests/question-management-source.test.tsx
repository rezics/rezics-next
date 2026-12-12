import { expect, test } from 'bun:test';
import {
  createQuestionManagementClient,
  readQuestionManagementSource,
} from '../src/ratings/question-management/native';
import { captureQuestionManagementIntent } from '../src/ratings/question-management/intent';
import type {
  QuestionManagementIntent,
  QuestionManagementRead,
  QuestionManagementVisit,
} from '../src/ratings/question-management/types';

const realmId = '019a1b2c-3d4e-7f00-8a00-5ab1ec702001';
const activeId = '019a1b2c-3d4e-7f00-8a00-5ab1ec702101';
const retiredId = '019a1b2c-3d4e-7f00-8a00-5ab1ec702102';
const question = {
  id: retiredId,
  realmId,
  meaning: 'Judge translation accuracy independently of the original work’s enjoyment.',
  canonicalLabel: 'Translation accuracy',
  label: 'Translation clarity',
  labelRevision: 2,
  revision: 1,
  grain: 'release' as const,
  scale: { min: 0, max: 20, displayStep: 2 },
  lifecycle: { state: 'retired' as const, revision: 4 },
};
const page = {
  viewer: { accountId: '019a1b2c-3d4e-7f00-8a00-5ab1ec702002' },
  realmId,
  directory: {
    ratingQuestions: [
      {
        ...question,
        id: activeId,
        label: 'Translation accuracy',
        labelRevision: 1,
        lifecycle: { state: 'active' as const, revision: 1 },
      },
    ],
    next: null,
  },
  actions: { create: { method: 'POST' as const, href: `/v1/realms/${realmId}/rating-questions` } },
  selected: {
    question,
    readback: `/v1/rating-questions/${retiredId}`,
    history: `/v1/rating-questions/${retiredId}/labels`,
    actions: {
      caption: { method: 'PUT' as const, href: `/v1/rating-questions/${retiredId}/label`, expectedLabelRevision: 2 },
      lifecycle: {
        method: 'POST' as const,
        href: `/v1/rating-questions/${retiredId}:restore`,
        expectedLifecycleRevision: 4,
      },
    },
  },
};

test('a paired directory cursor admits an exact retired selection outside the active page', async () => {
  let requestUrl: URL | undefined;
  let requestHeaders: Headers | undefined;
  const result = await readQuestionManagementSource({
    origin: 'https://kernel.test',
    authorization: 'Bearer server-held',
    address: { realmId, selectedQuestionId: retiredId, cursor: 'frontier-token' },
    locale: 'fr',
    fetcher: (async (input, init) => {
      requestUrl = new URL(String(input));
      requestHeaders = new Headers(init?.headers);
      return Response.json(page, { headers: { 'cache-control': 'private, no-store' } });
    }) as typeof fetch,
  });

  expect(result).toEqual({ state: 'ready', page });
  expect(requestUrl?.pathname).toBe(`/v1/realms/${realmId}/rating-questions/management`);
  expect(requestUrl?.searchParams.get('selectedQuestionId')).toBe(retiredId);
  expect(requestUrl?.searchParams.get('cursor')).toBe('frontier-token');
  expect(requestHeaders?.get('authorization')).toBe('Bearer server-held');
  expect(requestHeaders?.get('accept-language')).toContain('fr');
});

test('rejects unknown fields, mismatched selections, inconsistent lifecycle advice and oversized reads', async () => {
  const read = (body: unknown) =>
    readQuestionManagementSource({
      origin: 'https://kernel.test',
      authorization: 'Bearer server-held',
      address: { realmId, selectedQuestionId: retiredId, cursor: null },
      locale: 'en',
      fetcher: (async () => Response.json(body)) as typeof fetch,
    });

  expect(await read({ ...page, privateRows: [] })).toEqual({ state: 'unavailable' });
  expect(await read({ ...page, selected: { ...page.selected, question: { ...question, id: activeId } } })).toEqual({
    state: 'unavailable',
  });
  for (const mismatch of [
    { href: `/v1/rating-questions/${activeId}:restore` },
    { href: `/v1/rating-questions/${retiredId}:retire` },
    { expectedLifecycleRevision: 1 },
  ]) {
    const lifecycle = { ...page.selected.actions.lifecycle, ...mismatch };
    const selected = { ...page.selected, actions: { ...page.selected.actions, lifecycle } };
    expect(await read({ ...page, selected })).toEqual({ state: 'unavailable' });
  }
  expect(
    await readQuestionManagementSource({
      origin: 'https://kernel.test',
      authorization: 'Bearer server-held',
      address: { realmId, selectedQuestionId: retiredId, cursor: null },
      locale: 'en',
      fetcher: (async () => new Response('x'.repeat(1_048_577))) as typeof fetch,
    }),
  ).toEqual({ state: 'unavailable' });
});

const viewer = page.viewer.accountId;
const csrfToken = 'csrf-original';
const credentialEpisode = 'ab'.repeat(32);
const csrfEpisode = 'cd'.repeat(32);
const visit: QuestionManagementVisit = {
  realmId,
  selectedQuestionId: retiredId,
  cursor: null,
  locale: 'en',
  viewer,
  credentialEpisode,
  csrfEpisode,
  state: 'preparing',
};
const selectedRead: Extract<QuestionManagementRead, { state: 'ready' }> = {
  ...visit,
  state: 'ready',
  page,
};

function clientHarness(reply: (call: number) => Response, episode = credentialEpisode) {
  const requests: Request[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    requests.push(request);
    return reply(requests.length);
  }) as typeof fetch;
  return {
    requests,
    client: createQuestionManagementClient({
      origin: 'https://kernel.test',
      authorization: 'Bearer server-held',
      accountId: viewer,
      csrfToken,
      credentialEpisode: episode,
      csrfEpisode,
      locale: 'en',
      fetcher,
    }),
  };
}

async function expectSent(request: Request, intent: QuestionManagementIntent) {
  expect(request.method).toBe(intent.action === 'caption' ? 'PUT' : 'POST');
  expect(request.url).toBe(`https://kernel.test${intent.href}`);
  expect(request.headers.get('authorization')).toBe('Bearer server-held');
  expect(request.headers.get('x-csrf-token')).toBe(csrfToken);
  expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(intent.key));
  expect(await request.text()).toBe(intent.serializedBody);
}

test('history keeps the selected definition, bounded continuation and deleted author with null time', async () => {
  const history = {
    labels: [
      {
        questionId: retiredId,
        labelRevision: 1,
        label: 'Translation accuracy',
        at: null,
        author: { id: viewer, kind: 'actor', state: 'deleted' },
      },
    ],
    next: 'next cursor',
  };
  const harness = clientHarness(() => Response.json(history));
  const client = await harness.client;
  const cursor = 'original opaque cursor';
  expect(await client.history(retiredId, cursor)).toEqual({
    state: 'ready',
    questionId: retiredId,
    cursor,
    page: history,
  });
  expect(await client.history(retiredId, 'x'.repeat(4097))).toMatchObject({ state: 'stale-cursor' });
  expect(harness.requests).toHaveLength(1);
  const request = harness.requests[0]!;
  const url = new URL(request.url);
  expect(request.method).toBe('GET');
  expect(url.pathname).toBe(page.selected.history);
  expect(url.searchParams.get('limit')).toBe('20');
  expect(url.searchParams.get('cursor')).toBe(cursor);
});

test('creation acknowledgment selects the exact created id and a lost acknowledgment retries the original input', async () => {
  const newId = '019a1b2c-3d4e-7f00-8a00-5ab1ec702103';
  const body = {
    meaning: 'Judge adaptation fidelity independently of the original work.',
    label: 'Adaptation fidelity',
    grain: 'work' as const,
    scale: { min: 0, max: 20, displayStep: 2 },
  };
  const createRead: Extract<QuestionManagementRead, { state: 'ready' }> = {
    ...selectedRead,
    selectedQuestionId: null,
    page: { ...page, selected: null },
  };
  const createVisit = { ...visit, selectedQuestionId: null };
  const intent = await captureQuestionManagementIntent({
    action: 'create',
    read: createRead,
    visit: createVisit,
    locale: 'en',
    csrfToken,
    body,
  });
  const harness = clientHarness((call) => {
    if (call === 1) throw new Error('acknowledgment lost');
    return Response.json(
      {
        id: newId,
        realmId,
        meaning: body.meaning,
        canonicalLabel: body.label,
        label: body.label,
        labelRevision: 1,
        revision: 1,
        grain: body.grain,
        scale: call === 2 ? { displayStep: 2, max: 20, min: 0 } : { ...body.scale, min: 1 },
        lifecycle: { state: 'active', revision: 1 },
      },
      { status: 201 },
    );
  });
  const client = await harness.client;
  expect(await client.execute(intent)).toEqual({ kind: 'uncertain' });
  expect(await client.execute(intent)).toEqual({ kind: 'acknowledged', questionId: newId });
  expect(harness.requests).toHaveLength(2);
  for (const request of harness.requests) await expectSent(request, intent);
  expect([...harness.requests[0]!.headers]).toEqual([...harness.requests[1]!.headers]);
  expect(await client.execute(intent)).toEqual({ kind: 'uncertain' });
  expect(harness.requests).toHaveLength(3);
});

test('caption and restore use separate revision heads and retry only the exact uncertain restoration', async () => {
  const input = { read: selectedRead, visit, locale: 'en', csrfToken };
  const caption = await captureQuestionManagementIntent({
    ...input,
    action: 'caption',
    body: { expectedLabelRevision: 2, label: 'Translation precision' },
  });
  const restore = await captureQuestionManagementIntent({
    ...input,
    action: 'restore',
    body: { expectedLifecycleRevision: 4 },
  });
  const harness = clientHarness((call) => {
    if (call === 1) return Response.json({ questionId: retiredId, labelRevision: 3, label: 'Translation precision' });
    return Response.json({ questionId: retiredId, lifecycle: { state: 'active', revision: call === 2 ? 4 : 5 } });
  });
  const client = await harness.client;
  expect(await client.execute(caption)).toEqual({ kind: 'acknowledged', questionId: retiredId });
  expect(await client.execute(restore)).toEqual({ kind: 'uncertain' });
  expect(await client.execute(restore)).toEqual({ kind: 'acknowledged', questionId: retiredId });
  expect(harness.requests).toHaveLength(3);
  await expectSent(harness.requests[0]!, caption);
  await expectSent(harness.requests[1]!, restore);
  await expectSent(harness.requests[2]!, restore);
});

test('retirement rejects a changed target or credential before dispatch and preserves a native refusal', async () => {
  const point = `/v1/rating-questions/${activeId}`;
  const selected = {
    question: page.directory.ratingQuestions[0]!,
    readback: point,
    history: `${point}/labels`,
    actions: {
      caption: { method: 'PUT' as const, href: `${point}/label`, expectedLabelRevision: 1 },
      lifecycle: { method: 'POST' as const, href: `${point}:retire`, expectedLifecycleRevision: 1 },
    },
  };
  const retire = await captureQuestionManagementIntent({
    action: 'retire',
    read: { ...selectedRead, selectedQuestionId: activeId, page: { ...page, selected } },
    visit: { ...visit, selectedQuestionId: activeId },
    locale: 'en',
    csrfToken,
    body: { expectedLifecycleRevision: 1 },
  });
  const denied = () => Response.json({ code: 'forbidden', effect_status: 'not_applied' }, { status: 403 });
  const replacement = clientHarness(denied, 'ef'.repeat(32));
  const replacementClient = await replacement.client;
  expect(await replacementClient.execute(retire)).toEqual({ kind: 'stale' });
  expect(replacement.requests).toHaveLength(0);

  const harness = clientHarness(denied);
  const client = await harness.client;
  expect(await client.execute({ ...retire, href: `${point}:restore` })).toEqual({ kind: 'invalid' });
  expect(await client.execute({ ...retire, questionId: retiredId })).toEqual({ kind: 'invalid' });
  expect(harness.requests).toHaveLength(0);
  expect(await client.execute(retire)).toEqual({ kind: 'denied' });
  expect(harness.requests).toHaveLength(1);
  await expectSent(harness.requests[0]!, retire);
});
