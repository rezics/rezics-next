import { expect, test } from 'bun:test';
import { createVisualNovelSubjects } from '../src/plugins/visual-novel-subjects.ts';

const website = new URL('https://rezics.example.invalid');

test('finds localized VN titles through the public Subject client without sending local metadata', async () => {
  const requests: { url: string; method?: string | undefined; body: unknown }[] = [];
  const fetcher = (async (input: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { languages: string[] };
    requests.push({
      url: input.toString(),
      method: init?.method,
      body,
    });
    const labels: Record<string, string> = { en: 'Fixture', 'zh-Hant': '測試作品' };
    const language = body.languages.find((tag) => Object.hasOwn(labels, tag)) ?? 'en';
    return Response.json({
      subjects: [
        {
          id: '018943aa-abcd-4abc-9abc-0123456789ab',
          type: 'schema:VideoGame',
          labels: { [language]: labels[language] },
        },
        { id: '018943aa-abcd-4abc-9abc-0123456789ac', type: 'schema:Book', labels: { 'zh-Hans': '测试作品' } },
        { id: '018943aa-abcd-4abc-9abc-0123456789ad', type: 'schema:VideoGame', labels: {} },
      ],
      next: null,
      as_of: '2026-11-21T10:00:00Z',
    });
  }) as typeof fetch;
  const { search } = createVisualNovelSubjects('https://catalog.example.invalid/v1/', website, 'zh-CN', fetcher);

  expect(await search(' 测试作品 ')).toEqual({
    matches: [{ id: '018943aa-abcd-4abc-9abc-0123456789ab', type: 'schema:VideoGame', title: '測試作品' }],
    next: null,
  });
  expect(requests).toEqual([
    {
      url: 'https://catalog.example.invalid/v1/subjects:search',
      method: 'POST',
      body: {
        text: '测试作品',
        filter: { saved: 'visual-novel/all' },
        languages: ['zh-CN', 'zh', 'zh-Hans', 'zh-Hant', 'en', 'ja'],
        descriptions: true,
        limit: 8,
      },
    },
  ]);
  await expect(search(' '.repeat(200))).rejects.toThrow('search title');
  expect(requests).toHaveLength(1);
});

test('a game link remains readable without a genre and distinguishes missing titles from service failure', async () => {
  const id = '018943aa-abcd-4abc-9abc-0123456789ab';
  const game = { id, type: 'schema:VideoGame', labels: { en: 'An English title', ja: '作品名' } };
  const replies = [
    Response.json({ subject: game }),
    Response.json({ subject: { ...game, type: 'schema:Book' } }),
    Response.json({ subject: { ...game, id: 'another-subject' } }),
    Response.json({}, { status: 404 }),
    Response.json({}, { status: 503 }),
  ];
  const fetcher = (async (input: string | URL, init?: RequestInit) => {
    expect(input.toString()).toBe(`https://catalog.example.invalid/v1/subjects/${id}`);
    expect(init?.method).toBe('GET');
    expect(init?.body).toBeUndefined();
    expect(init?.redirect).toBe('error');
    return replies.shift()!;
  }) as typeof fetch;
  const { read } = createVisualNovelSubjects('https://catalog.example.invalid/v1', website, 'ja-JP', fetcher);

  expect(await read(id.toUpperCase())).toEqual({ id, type: game.type, title: '作品名' });
  expect(await read(id)).toBeNull();
  expect(await read(id)).toBeNull();
  expect(await read(id)).toBeNull();
  await expect(read(id)).rejects.toThrow('Could not read the linked REZICS title.');
});

test('cancels only the abandoned title search and passes cancellation to the Subject request', async () => {
  const calls: { signal: AbortSignal; reply: (response: Response) => void }[] = [];
  const entered = Promise.withResolvers<void>();
  const fetcher = ((_input: string | URL, init: RequestInit) => {
    if (!init.signal) throw new Error('Expected a request signal.');
    const { promise, resolve, reject } = Promise.withResolvers<Response>();
    const signal = init.signal;
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    calls.push({ signal, reply: resolve });
    if (calls.length === 2) entered.resolve();
    return promise;
  }) as typeof fetch;
  const { search } = createVisualNovelSubjects('https://catalog.example.invalid', website, 'en', fetcher);
  const abandoned = new AbortController();
  const first = search('First title', abandoned.signal);
  const second = search('Second title');
  await entered.promise;
  const [firstCall, secondCall] = calls;
  if (!firstCall || !secondCall) throw new Error('Both title searches should be in flight.');
  expect(firstCall.signal.aborted).toBe(false);
  abandoned.abort();
  await expect(first).rejects.toMatchObject({ name: 'AbortError' });
  expect(firstCall.signal.aborted).toBe(true);
  expect(secondCall.signal.aborted).toBe(false);
  secondCall.reply(
    Response.json({
      next: null,
      subjects: [
        { id: '018943aa-abcd-4abc-9abc-0123456789ac', type: 'schema:VideoGame', labels: { en: 'Second title' } },
      ],
    }),
  );
  expect(await second).toEqual({
    matches: [{ id: '018943aa-abcd-4abc-9abc-0123456789ac', title: 'Second title', type: 'schema:VideoGame' }],
    next: null,
  });
  await expect(search('Late title', abandoned.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(calls).toHaveLength(2);
});

test('resolves a pasted REZICS link or ID through the exact public read', async () => {
  const id = '018943aa-abcd-4abc-9abc-0123456789ab';
  const reply = { id, type: 'schema:VideoGame', labels: { en: 'The Question' } };
  const requests: string[] = [];
  const fetcher = (async (input: string | URL, init?: RequestInit) => {
    expect(init?.method).toBe('GET');
    expect(init?.body).toBeUndefined();
    requests.push(input.toString());
    return Response.json({ subject: reply });
  }) as typeof fetch;
  const { search } = createVisualNovelSubjects('https://catalog.example.invalid', website, 'en', fetcher);
  const title = { matches: [{ id, type: reply.type, title: 'The Question' }], next: null };

  expect(await search(`${website.origin}/en/subjects/${id}/the-question/details?from=library#summary`)).toEqual(title);
  expect(await search(id.toUpperCase())).toEqual(title);
  expect(await search('/en/subjects/' + id)).toEqual(title);
  expect(await search('/id/' + id)).toEqual(title);
  await expect(search(id, undefined, 'later')).rejects.toThrow('exact');
  expect(await search(`https://elsewhere.invalid/subjects/${id}`)).toEqual({ matches: [], next: null });
  expect(await search(`${website.origin}/books/${id}`)).toEqual({ matches: [], next: null });
  expect(await search(`https://user@${website.host}/subjects/${id}`)).toEqual({ matches: [], next: null });
  expect(requests).toEqual(Array(4).fill(`https://catalog.example.invalid/v1/subjects/${id}`));
});
