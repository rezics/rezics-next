import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { act, type ComponentProps } from 'react';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import { changeReactionRequest, readReactionRequest, type ChangeReactionInput } from '../src/threads/reaction-request';
import { interfaceRealmHome } from '../src/kernel/fake/realm-home-interface';
import { boardOpeningReaction } from '../src/threads/board-opening';
import type { SessionEnv } from '../src/session/client';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/threads/one' });
const restoreDomGlobals = installLayoutGlobals(window, { HTMLButtonElement: window.HTMLButtonElement });
type Call = { data: ChangeReactionInput; headers: Headers; resolve(value: unknown): void; reject(error: Error): void };
const writes: Call[] = [],
  reads: Call[] = [];
const transport =
  (calls: Call[]) =>
  ({ data, headers }: { data: ChangeReactionInput; headers: HeadersInit }) =>
    new Promise((resolve, reject) => calls.push({ data, headers: new Headers(headers), resolve, reject }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('../src/threads/reactions', () => ({ changeReaction: transport(writes), readReaction: transport(reads) }));
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { ThreadReactions } = await import('../src/threads/thread-reactions');
const { m } = await import('../src/paraglide/messages.js');
const host = window.document.createElement('main') as unknown as HTMLElement;
window.document.body.append(host);
let root: ReturnType<typeof createRoot> | undefined;
let client: InstanceType<typeof QueryClient>;
const session = (subject = 'reader') => ({ state: 'signed-in', subject, csrfToken: 'csrf' });
async function paint(patch: Partial<ComponentProps<typeof ThreadReactions>> = {}) {
  if (!root) {
    client = new QueryClient();
    client.setQueryData(['session'], session());
    root = createRoot(host);
  }
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <ThreadReactions
          target={{ kind: 'post', id: 'one' }}
          counts={{ upvote: 2, downvote: 3 }}
          value="upvote"
          signedIn
          returnTo="/en/threads/one"
          {...patch}
        />
      </QueryClientProvider>,
    ),
  );
}
const button = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find((node) =>
    (node.getAttribute('aria-label') ?? node.textContent)?.startsWith(label),
  )!;
const click = (label: string) =>
  act(async () => {
    button(label).click();
  });
async function settle(call: Call, result: unknown = { ok: true }) {
  await act(async () => {
    if (result instanceof Error) call.reject(result);
    else call.resolve(result);
  });
}
function realmReaction(isCurrent: () => boolean = () => true) {
  const { discussions } = interfaceRealmHome(true);
  if (discussions.state !== 'current') throw new Error('Expected the signed-in Realm discussion preview');
  const { interaction, actions } = discussions.threads[0]!;
  return boardOpeningReaction(
    {
      actions,
      interaction: {
        ...interaction,
        counts: { state: 'as-of', values: { upvote: 3 }, source: { epoch: 2, position: '12' } },
        viewer: { state: 'current', reaction: null },
      },
    },
    true,
    { key: 'realm-visit', reader: 'reader', isCurrent },
  );
}
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  client?.clear();
  writes.length = reads.length = 0;
});
afterAll(async () => {
  await window.happyDOM.close();
  mock.restore();
  restoreDomGlobals();
});

test('a replaced Realm reader discards the late mutation before its current-target readback', async () => {
  let current = true;
  await paint(realmReaction(() => current));
  await click(m.reaction_upvote());
  current = false;
  await settle(writes[0]!);
  expect(writes[0]!.data).toMatchObject({ target: 'thread', kind: 'upvote', expectedReader: 'reader' });
  expect(reads).toHaveLength(0);
});

test('a failed Realm readback retries the exact target and reader without repeating the acknowledged write', async () => {
  await paint(realmReaction());
  await click(m.reaction_upvote());
  await settle(writes[0]!);
  expect(reads[0]!.data).toEqual(writes[0]!.data);
  await settle(reads[0]!, { ok: false, reason: 'unavailable' });
  await click(m.editorial_retry());
  expect(writes).toHaveLength(1);
  expect(reads[1]!.data).toEqual(writes[0]!.data);
  await settle(reads[1]!, {
    ok: true,
    counts: { upvote: 4 },
    value: 'upvote',
    reactionsAsOf: { epoch: 2, position: '13' },
  });
});

for (const clear of [false, true])
  test(`a current observation of the requested ${clear ? 'clear' : 'vote'} settles a lost response once`, async () => {
    const observed: unknown[] = [];
    await paint({
      onMutation: async (kind) => {
        observed.push(kind);
      },
    });
    await click(clear ? m.reaction_upvote() : m.reaction_downvote());
    await settle(writes[0]!, { ok: false, reason: 'unavailable' });
    const value = clear ? null : 'downvote';
    expect(reads[0]!.data).toEqual(writes[0]!.data);
    await settle(reads[0]!, { ok: true, counts: { upvote: 1, downvote: clear ? 3 : 4 }, value });
    expect(observed).toEqual([value]);
    expect(writes).toHaveLength(1);
    expect(reads).toHaveLength(1);
    expect(button(m.editorial_retry())).toBeUndefined();
    expect(button(m.reaction_downvote()).getAttribute('aria-pressed')).toBe(String(!clear));
  });

test('an aggregate refresh during an uncertain reaction raises the required watermark', async () => {
  const readAuthority = {};
  await paint({ readAuthority, sourceWatermark: { epoch: 1, position: '10' } });
  await click(m.reaction_downvote());
  await settle(writes[0]!, new Error('lost'));
  await paint({ readAuthority, sourceWatermark: { epoch: 1, position: '12' } });
  await settle(reads[0]!, {
    ok: true,
    counts: { downvote: 40 },
    value: 'downvote',
    reactionsAsOf: { epoch: 1, position: '11' },
  });
  expect(button(m.reaction_downvote()).disabled).toBe(true);
  await click(m.editorial_retry());
  expect(writes[1]!.headers.get('idempotency-key')).toBe(writes[0]!.headers.get('idempotency-key'));
});

test('a requested wait prevents the automatic observation', async () => {
  await paint();
  await click(m.reaction_downvote());
  await settle(writes[0]!, { ok: false, reason: 'unavailable', retryAfter: 30 });
  expect(reads).toHaveLength(0);
  expect(button(m.editorial_retry())).toBeDefined();
});

for (const clear of [false, true])
  test(`lost ${clear ? 'clear' : 'replace'} retries its exact intent and reads past an older receipt`, async () => {
    const refreshed: unknown[] = [];
    let finishRefresh!: () => void;
    const refresh = new Promise<void>((resolve) => {
      finishRefresh = resolve;
    });
    await paint({
      onMutation: async (kind) => {
        refreshed.push(kind);
        await refresh;
      },
    });
    await click(clear ? m.reaction_upvote() : m.reaction_downvote());
    await click(m.reaction_downvote()); // A queued choice cannot escape uncertainty.
    await settle(writes[0]!, new Error('Response lost'));
    expect(reads[0]!.data).toEqual(writes[0]!.data);
    await settle(reads[0]!, { ok: true, counts: { upvote: 2, downvote: 3 }, value: 'upvote' });
    expect(host.querySelector('[role="status"]')?.textContent).toBe(m.candidate_unavailable());
    expect(button(m.reaction_upvote()).disabled).toBe(true);
    await click(m.editorial_retry());
    await click(m.editorial_retry());
    expect(writes).toHaveLength(2);
    expect(writes[1]!.data).toEqual(writes[0]!.data);
    expect(writes[1]!.data.kind).toBe(clear ? null : 'downvote');
    expect(writes[1]!.headers.get('idempotency-key')).toBe(writes[0]!.headers.get('idempotency-key'));
    await settle(writes[1]!, clear ? { ok: false, reason: 'conflict' } : { ok: true });
    expect(reads[1]!.data).toEqual(writes[0]!.data);
    await settle(reads[1]!, { ok: false, reason: 'unavailable' });
    await click(m.editorial_retry());
    expect(writes).toHaveLength(2);
    await paint({ counts: { upvote: 50, downvote: 60 }, value: 'downvote' });
    await settle(reads[2]!, { ok: true, counts: { upvote: 7, downvote: 9 }, value: 'upvote' });
    expect(button(m.reaction_upvote()).getAttribute('aria-label')).toBe(`${m.reaction_upvote()} 7`);
    expect(button(m.reaction_upvote()).getAttribute('aria-pressed')).toBe('true');
    expect(button(m.reaction_downvote()).getAttribute('aria-label')).toBe(`${m.reaction_downvote()} 9`);
    expect(refreshed).toEqual(['upvote']);
    expect(button(m.reaction_upvote()).disabled).toBe(true);
    await act(async () => {
      finishRefresh();
    });
    expect(button(m.reaction_upvote()).disabled).toBe(false);
  });

for (const boundary of ['target', 'account', 'csrf'] as const)
  test(`${boundary} retires retry handlers and late reconciliation`, async () => {
    await paint();
    await click(m.reaction_downvote());
    await settle(writes[0]!, new Error('lost'));
    await settle(reads[0]!, { ok: false, reason: 'unavailable' });
    const retired = button(m.editorial_retry());
    await click(m.editorial_retry());
    await settle(writes[1]!);
    if (boundary !== 'target')
      await act(async () => {
        client.setQueryData(
          ['session'],
          boundary === 'account' ? session('other-reader') : { ...session(), csrfToken: 'replacement' },
        );
      });
    const target = {
      kind: boundary === 'target' ? ('thread' as const) : ('post' as const),
      id: boundary === 'target' ? 'two' : 'one',
    };
    await paint({ target, counts: { upvote: 20, downvote: 30 }, value: 'downvote' });
    await act(async () => retired.click());
    await settle(reads[1]!, { ok: true, counts: { upvote: 99 }, value: 'upvote' });
    expect(button(m.reaction_downvote()).getAttribute('aria-label')).toBe(`${m.reaction_downvote()} 30`);
    expect(button(m.reaction_downvote()).getAttribute('aria-pressed')).toBe('true');
    expect(writes).toHaveLength(2);
    expect(reads).toHaveLength(2);
    await click(m.reaction_upvote());
    expect(writes[2]!.data).toMatchObject({
      target: target.kind,
      id: target.id,
      expectedReader: boundary === 'account' ? 'other-reader' : 'reader',
    });
    expect(writes[2]!.headers.get('idempotency-key')).not.toBe(writes[0]!.headers.get('idempotency-key'));
    await settle(writes[2]!);
  });

test('the BFF forwards retry identity, fences another reader, and reads the current exact target', async () => {
  const calls: Request[] = [];
  const native = createKernelClient('https://kernel.test', {
    fetch: async (url, init) => {
      const request = new Request(url, init);
      calls.push(request);
      return request.method === 'GET'
        ? Response.json({ post: { id: 'one', reactions: { downvote: 4 }, viewerReaction: 'downvote' } })
        : new Response(null, { status: 204 });
    },
  });
  const csrf = 'A'.repeat(22),
    sessionId = 'a'.repeat(43),
    commandId = crypto.randomUUID();
  const env = {
    SITE_ORIGINS: 'https://site.test',
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://api.test',
    WEBSITE_SCOPES: 'reaction:set',
    WEBSITE_CLIENT_ID: 'rezics-website',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: () => sessionId,
      get: () => ({
        credential: async () => ({ status: 'active', subject: 'reader', accessToken: 'access', csrfToken: csrf }),
      }),
    },
  } as unknown as Partial<SessionEnv>;
  const request = () =>
    new Request('https://site.test/reaction', {
      method: 'POST',
      headers: {
        origin: 'https://site.test',
        cookie: `__Host-rezics_session=${sessionId}`,
        'x-csrf-token': csrf,
        'idempotency-key': commandId,
      },
    });
  const input: ChangeReactionInput = { target: 'post', id: 'one', kind: null, expectedReader: 'reader' };
  for (let i = 0; i < 2; i++) expect(await changeReactionRequest(input, request(), env, native)).toEqual({ ok: true });
  expect(calls.map((call) => call.headers.get('idempotency-key'))).toEqual([
    JSON.stringify(commandId),
    JSON.stringify(commandId),
  ]);
  expect(await readReactionRequest(input, request(), env, native)).toEqual({
    ok: true,
    counts: { downvote: 4 },
    value: 'downvote',
  });
  expect(calls[2]!.url).toBe('https://kernel.test/v1/posts/one');
  expect(await changeReactionRequest({ ...input, expectedReader: 'other' }, request(), env, native)).toEqual({
    ok: false,
    reason: 'forbidden',
  });
  const quoted = request();
  quoted.headers.set('idempotency-key', JSON.stringify(commandId));
  expect(await changeReactionRequest(input, quoted, env, native)).toEqual({ ok: false, reason: 'invalid' });
  expect(calls).toHaveLength(3);
});
