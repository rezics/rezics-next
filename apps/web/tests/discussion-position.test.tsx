import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Window } from 'happy-dom';
import {
  DiscussionPositionEntry,
  DiscussionPositionProvider,
  SaveDiscussionPosition,
} from '../src/threads/thread-reading-position';
import {
  requestDiscussionPosition,
  type PositionRequest,
  type PositionResult,
} from '../src/threads/thread-reading-position-request';
import type { SessionEnv } from '../src/session/client';
import { m } from '../src/paraglide/messages.js';

const owner = '00000000-0000-7000-a000-000000000001';
const peer = '00000000-0000-7000-a000-000000000002';
const thread = { id: '00000000-0000-7000-a000-000000000003', title: 'A long discussion' };
const postId = '00000000-0000-7000-a000-000000000004';
const session = (subject: string) => ({ subject, state: 'signed-in', csrfToken: subject });

test('the website binds a private save to its CSRF-verified viewer and generated native operation', async () => {
  const sessionId = 'a'.repeat(43);
  const csrfToken = 'A'.repeat(22);
  const env = {
    SITE_ORIGINS: 'https://site.test',
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    WEBSITE_SCOPES: 'account:read account:update',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: () => sessionId,
      get: () => ({
        credential: async () => ({ status: 'active', csrfToken, subject: owner, accessToken: 'viewer-access' }),
      }),
    },
  } as unknown as Partial<SessionEnv>;
  const request = () =>
    new Request('https://site.test/_serverFn/position', {
      method: 'POST',
      headers: {
        'X-CSRF-Token': csrfToken,
        cookie: `__Host-rezics_session=${sessionId}`,
        origin: 'https://site.test',
      },
    });
  const calls: Request[] = [];
  const kernel = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      calls.push(new Request(input, init));
      return new Response(null, { status: 204 });
    },
  });
  const intent = { postId, idempotencyKey: crypto.randomUUID() };
  expect(
    await requestDiscussionPosition({ threadId: thread.id, viewerId: peer, intent }, request(), env, kernel),
  ).toEqual({ kind: 'denied' });
  expect(calls).toHaveLength(0);
  expect(
    await requestDiscussionPosition({ threadId: thread.id, viewerId: owner, intent }, request(), env, kernel),
  ).toEqual({ kind: 'confirmed' });
  const [call] = calls;
  expect(call?.method).toBe('PUT');
  expect(new URL(call!.url).pathname).toBe(`/v1/threads/${thread.id}/reading-position`);
  expect(call?.cache).toBe('no-store');
  expect(call?.headers.get('authorization')).toBe('Bearer viewer-access');
  expect(call?.headers.get('idempotency-key')).toBe(JSON.stringify(intent.idempotencyKey));
  expect(await call?.json()).toEqual({ postId });
});

test('a mounted discussion resumes the saved post, retries the original key and retires the previous reader', async () => {
  const browser = new Window({ url: 'https://site.test/en/threads/current' });
  const globals = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLButtonElement: browser.HTMLButtonElement,
    Node: browser.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const original = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient();
  const writes: PositionRequest[] = [];
  let saved = false;
  let resolveOld!: (result: PositionResult) => void;
  const delayedRead = new Promise<PositionResult>((resolve) => {
    resolveOld = resolve;
  });
  let delayOwner = false;
  mock.module('../src/threads/thread-reading-position-transport', () => ({
    async accessDiscussionPosition({ data }: { data: PositionRequest }): Promise<PositionResult> {
      if (data.intent) {
        writes.push(data);
        if (writes.length === 1) return { kind: 'uncertain' };
        saved = data.intent.postId !== null;
        return { kind: 'confirmed' };
      }
      if (data.viewerId === owner && delayOwner) return delayedRead;
      return {
        kind: 'ready',
        position: saved && data.viewerId === owner ? { state: 'saved', postId } : { state: 'none' },
      };
    },
  }));

  const render = async (viewerId: string, visitKey: string) =>
    act(async () => {
      client.setQueryData(['session'], session(viewerId));
      root.render(
        <QueryClientProvider client={client}>
          <DiscussionPositionProvider
            threadId={thread.id}
            viewerId={viewerId}
            admitted
            visitKey={visitKey}
            isCurrent={() => true}
          >
            <DiscussionPositionEntry thread={thread} boardReturn={undefined} />
            <SaveDiscussionPosition postId={postId} />
          </DiscussionPositionProvider>
        </QueryClientProvider>,
      );
    });
  const click = async (label: string) => {
    const button = [...host.querySelectorAll('button')].find((node) => node.textContent === label);
    expect(button?.disabled).toBe(false);
    await act(async () => button?.click());
  };

  try {
    await render(owner, 'first browser');
    await click(m.thread_reading_position_save());
    expect(host.textContent).toContain(m.thread_reading_position_unavailable());
    await click(m.thread_watch_retry_exact());
    expect(writes).toHaveLength(2);
    expect(writes[0]).toEqual(writes[1]);
    expect(host.querySelector('a')?.href).toContain(`?post=${postId}#post-${postId}`);

    await render(owner, 'second browser');
    expect(host.querySelector('a')?.textContent).toBe(m.thread_reading_position_resume());
    delayOwner = true;
    await render(owner, 'retired browser');
    await render(peer, 'other reader');
    await act(async () => resolveOld({ kind: 'ready', position: { state: 'saved', postId } }));
    expect(host.querySelector('a')).toBeNull();
    expect(host.textContent).not.toContain(m.thread_reading_position_clear());
  } finally {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
