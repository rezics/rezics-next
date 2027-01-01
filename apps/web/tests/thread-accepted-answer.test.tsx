import { installReactGlobals } from './support/dom-globals.ts';
import { expect, mock, spyOn, test } from 'bun:test';
import { act, StrictMode, type ComponentProps } from 'react';
import { Window } from 'happy-dom';
import * as start from '../.storybook/react-start';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import recorded from '../src/kernel/recorded/thread.json';
import { useConversationRowControls } from '../src/threads/conversation-visibility';
import type { ThreadPost } from '../src/threads/thread-page';
import type { ThreadReading, ThreadReadingPage } from '../src/threads/thread-reading';

const id = (value: number) => `0192f3a0-6c1e-7b2a-9d4e-1234${String(value).padStart(8, '0')}`;
const thread = recorded.thread as ThreadReadingPage['thread'];
const opening = thread.firstPost as Extract<ThreadPost, { availability: 'available' }>;
const viewerId = opening.authorId;
const reply = { ...opening, id: id(1), authorId: id(10), revisionId: id(2) };
const other = { ...reply, id: id(3), revisionId: id(4) };
const withheld = { ...reply, id: id(5), body: null, sha256: null, removed: true, availability: 'withheld' } as const;
const reference = ({ id: postId, revisionId }: typeof reply) => ({ postId, revisionId });
const firstSelection = { selectionId: id(11), answer: reference(reply) };
const otherSelection = { selectionId: id(12), answer: reference(other) };
const csrfToken = 'A'.repeat(22);

type Selection = NonNullable<ThreadReadingPage['acceptedAnswerSelection']>;
type Result = { state: 'changed' | 'stale' | 'denied' | 'unavailable' };

function page(
  selection: Selection,
  replies: ThreadPost[] = [reply, other, withheld],
  writer = true,
): ThreadReadingPage {
  const { target, query, actions, watch, slowMode, currentness, reactionsAsOf } = authoredReadingPage(thread);
  return {
    thread,
    posts: { posts: [opening, ...replies], next: null },
    authors: {},
    mentions: {},
    verification: { sitekey: '', scriptUrl: '' },
    subjects: [],
    provenanceSubjects: [],
    now: opening.createdAt,
    viewerId,
    composed: {
      target,
      query,
      actions,
      watch,
      slowMode,
      currentness,
      reactionsAsOf,
      viewer: { kind: 'account', id: viewerId },
    },
    ...(writer ? { acceptedAnswerSelection: selection } : {}),
    ...(selection.answer ? { acceptedAnswer: { ...selection.answer, excerpt: 'An exact accepted reply.' } } : {}),
  };
}

function Post({
  post,
  acceptedAnswerAction,
  acceptedAnswerFeedback,
}: ComponentProps<ComponentProps<typeof ThreadReading>['Post']>) {
  return (
    <li data-test-post={post.id}>
      {useConversationRowControls()}
      {acceptedAnswerAction}
      {acceptedAnswerFeedback}
    </li>
  );
}

const choose = 'Accept as answer';
const replace = 'Replace accepted answer';
const clear = 'Clear accepted answer';
const refresh = 'Refresh discussion';

type Command = {
  threadId: string;
  viewerId: string;
  expectedSelectionId: string | null;
  answer: Selection['answer'];
  idempotencyKey: string;
};

type Fixture = {
  host: HTMLElement;
  commands: { data: Command; csrf: string | null }[];
  refreshes: () => number;
  respond: (state: Result['state'], next: ThreadReadingPage, lost?: boolean) => void;
  button: (label: string, postId?: string) => HTMLButtonElement | undefined;
  click: (label: string, postId?: string) => Promise<void>;
  cardLink: () => string | null | undefined;
};

async function withReader(
  initial: ThreadReadingPage,
  check: (fixture: Fixture) => Promise<void>,
  { signedIn = true, otherOwnerToken }: { signedIn?: boolean; otherOwnerToken?: string } = {},
) {
  const browser = new Window({ url: 'https://site.test/en/threads/question', width: 390, height: 900 });
  const restoreDomGlobals = installReactGlobals(browser, {
    location: browser.location,
    HTMLButtonElement: browser.HTMLButtonElement,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    scrollTo: browser.scrollTo.bind(browser),
  });

  mock.module('cloudflare:workers', () => ({ env: {} }));
  mock.module('@tanstack/react-start', () => start);
  mock.module('@tanstack/react-start/server', () => start);
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
  const { sessionCsrfToken, sessionQueryKey, subscribeBrowserSession } = await import('../src/session/browser-state');
  const server = await import('../src/threads/accepted-answer-actions');
  const client = new QueryClient();
  const commands: Fixture['commands'] = [];
  let state: Result['state'] = 'changed';
  let lost = false;
  let next = initial;
  let refreshes = 0;
  const write = spyOn(server, 'changeAcceptedAnswer').mockImplementation(async ({ data, headers }) => {
    commands.push({ data, csrf: new Headers(headers).get('X-CSRF-Token') });
    return lost ? { state, responseLost: true as const } : { state };
  });
  const { ThreadReading: Reader } = await import('../src/threads/thread-reading');
  client.setQueryData(
    sessionQueryKey,
    signedIn
      ? { state: 'signed-in', subject: viewerId, csrfToken }
      : { state: 'signed-out', subject: null, csrfToken: null },
  );
  const releaseSession = subscribeBrowserSession(client, () => {}, undefined, true);
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const routeTree = createRootRoute({
    component: () => (
      <Reader
        page={initial}
        personal={undefined}
        session={signedIn ? 'signed-in' : 'signed-out'}
        readerSubject={signedIn ? viewerId : null}
        Post={Post}
        returnTo="/"
        renderHeader={(title) => <h1>{title}</h1>}
        onMutation={async () => {}}
        onPageRefresh={async () => {
          refreshes++;
          return next;
        }}
      />
    ),
  });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/'] }) });
  const button: Fixture['button'] = (label, postId) => {
    const scope = postId ? host.querySelector(`[data-test-post="${postId}"]`) : host;
    return [...(scope?.querySelectorAll('button') ?? [])].find((item) => item.textContent?.trim() === label);
  };
  let releaseOtherOwner: (() => void) | undefined;
  try {
    await router.load();
    await act(async () =>
      root.render(
        <StrictMode>
          <QueryClientProvider client={client}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </StrictMode>,
      ),
    );
    if (otherOwnerToken) {
      const otherClient = new QueryClient();
      otherClient.setQueryData(sessionQueryKey, { state: 'signed-in', subject: viewerId, csrfToken: otherOwnerToken });
      const release = subscribeBrowserSession(otherClient, () => {}, undefined, true);
      releaseOtherOwner = () => {
        release();
        otherClient.clear();
      };
      expect(sessionCsrfToken()).toBe(otherOwnerToken);
    }
    await check({
      host,
      commands,
      refreshes: () => refreshes,
      respond: (result, updated, responseLost = false) => {
        lost = responseLost;
        state = result;
        next = updated;
      },
      button,
      click: async (label, postId) => {
        const target = button(label, postId);
        expect(target?.disabled).toBe(false);
        await act(async () => target!.click());
        // The visible page schedules a read after the command has settled.
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
      },
      cardLink: () => host.querySelector('[data-slot="thread-accepted-answer"] a')?.getAttribute('href'),
    });
  } finally {
    await act(async () => root.unmount());
    releaseOtherOwner?.();
    releaseSession();
    router.history.destroy();
    client.clear();
    write.mockRestore();
    restoreDomGlobals();
    await browser.happyDOM.close();
  }
}

test('a discussion writer chooses, replaces and clears the observed selection through the mounted reader', async () => {
  await withReader(
    page({ selectionId: null, answer: null }),
    async ({ button, cardLink, click, commands, host, refreshes, respond }) => {
      const confirmation = () => host.querySelector('[data-slot="thread-answer-confirmation"]')?.textContent;
      expect(button(choose, opening.id)).toBeUndefined();
      expect(button(choose, withheld.id)).toBeUndefined();
      expect(cardLink()).toBeUndefined();
      expect(confirmation()).toBe('');

      respond('changed', page(firstSelection));
      await click(choose, reply.id);
      expect(cardLink()).toEndWith(`/posts/${reply.id}/revisions/${reply.revisionId}`);
      expect(button(replace, reply.id)).toBeUndefined();
      expect(
        host
          .querySelector('[data-slot="accepted-reply"]')
          ?.closest('[data-conversation-row]')
          ?.getAttribute('data-conversation-row'),
      ).toBe('1');
      expect(host.querySelector('[data-slot="thread-accepted-answer"] a[href^="#"]')?.getAttribute('href')).toBe(
        `#post-${reply.id}`,
      );
      expect(confirmation()).toBe('Answer accepted.');

      respond('changed', page(otherSelection));
      await click(replace, other.id);
      expect(cardLink()).toEndWith(`/posts/${other.id}/revisions/${other.revisionId}`);
      expect(confirmation()).toBe('Accepted answer replaced.');

      respond('changed', page({ selectionId: id(13), answer: null }));
      await click(clear);
      expect(cardLink()).toBeUndefined();
      expect(confirmation()).toBe('Accepted answer cleared.');
      expect(host.querySelector('[data-slot="accepted-reply"]')).toBeNull();
      expect(refreshes()).toBe(3);
      expect(new Set(commands.map(({ data }) => data.idempotencyKey)).size).toBe(3);
      expect(commands.map(({ data: { idempotencyKey: _key, ...data }, csrf }) => ({ ...data, csrf }))).toEqual([
        { threadId: thread.id, viewerId, expectedSelectionId: null, answer: reference(reply), csrf: csrfToken },
        {
          threadId: thread.id,
          viewerId,
          expectedSelectionId: firstSelection.selectionId,
          answer: reference(other),
          csrf: csrfToken,
        },
        {
          threadId: thread.id,
          viewerId,
          expectedSelectionId: otherSelection.selectionId,
          answer: null,
          csrf: csrfToken,
        },
      ]);
    },
    { otherOwnerToken: 'B'.repeat(22) },
  );
});

test('an acknowledged write does not announce a different answer returned by a fresh read', async () => {
  await withReader(page({ selectionId: null, answer: null }), async ({ cardLink, click, host, respond }) => {
    respond('changed', page(otherSelection));
    await click(choose, reply.id);
    expect(cardLink()).toEndWith(`/posts/${other.id}/revisions/${other.revisionId}`);
    expect(host.querySelector('[data-slot="thread-answer-confirmation"]')?.textContent).toBe('');
  });
});

test('a current writer can clear a hidden selection only with native clear capability', async () => {
  const hiddenSelection = { selectionId: firstSelection.selectionId, answer: null, canClear: true } as const;
  const cleared = { selectionId: otherSelection.selectionId, answer: null } as const;
  await withReader(page(hiddenSelection, [withheld]), async ({ button, cardLink, click, commands, host, respond }) => {
    const confirmation = host.querySelector('[data-slot="thread-answer-confirmation"]');
    expect(cardLink()).toBeUndefined();
    expect(button(clear)).toBeDefined();
    expect(button(choose, withheld.id)).toBeUndefined();

    respond('changed', page(cleared, [withheld]));
    await click(clear);
    expect(commands).toHaveLength(1);
    expect(commands[0]?.data).toMatchObject({ expectedSelectionId: hiddenSelection.selectionId, answer: null });
    expect(cardLink()).toBeUndefined();
    expect(button(clear)).toBeUndefined();
    expect(host.querySelector('[data-slot="thread-answer-confirmation"]')).toBe(confirmation);
    expect(confirmation?.textContent).toBe('Accepted answer cleared.');
  });
  await withReader(page(hiddenSelection, [withheld], false), async ({ button, cardLink }) => {
    expect(button(clear)).toBeUndefined();
    expect(cardLink()).toBeUndefined();
  });
});

test('a stale reply reads its new revision once and requires a new choice to change the answer', async () => {
  await withReader(page(firstSelection), async ({ button, cardLink, click, commands, host, refreshes, respond }) => {
    const edited = { ...other, revisionId: id(14) };
    respond('stale', page(firstSelection, [reply, edited]));
    await click(replace, other.id);
    expect(commands).toHaveLength(1);
    expect(commands[0]?.data.answer).toEqual(reference(other));
    expect(refreshes()).toBe(1);
    expect(button(replace, other.id)?.disabled).toBe(false);
    expect(button(clear)?.disabled).toBe(false);
    expect(host.querySelector('[data-slot="thread-answer-confirmation"]')?.textContent).toContain(
      'The reply or accepted answer changed',
    );
    expect(cardLink()).toEndWith(`/posts/${reply.id}/revisions/${reply.revisionId}`);

    respond('changed', page({ selectionId: id(15), answer: reference(edited) }, [reply, edited]));
    await click(replace, edited.id);
    expect(commands).toHaveLength(2);
    expect(commands[1]?.data.answer).toEqual(reference(edited));
    expect(commands[1]?.data.expectedSelectionId).toBe(firstSelection.selectionId);
    expect(commands[1]?.data.idempotencyKey).not.toBe(commands[0]?.data.idempotencyKey);
    expect(cardLink()).toEndWith(`/posts/${edited.id}/revisions/${edited.revisionId}`);
  });
});

test('a lost response reads the current answer without claiming a matching change or replaying it', async () => {
  await withReader(page(firstSelection), async ({ button, cardLink, click, commands, host, refreshes, respond }) => {
    respond('unavailable', page(otherSelection), true);
    await click(replace, other.id);
    expect(commands).toHaveLength(1);
    expect(refreshes()).toBe(1);
    expect(cardLink()).toEndWith(`/posts/${other.id}/revisions/${other.revisionId}`);
    expect(host.querySelector('[data-slot="thread-answer-confirmation"]')?.textContent).toContain('couldn’t confirm');

    respond('unavailable', page(firstSelection));
    await click(clear);
    expect(refreshes()).toBe(1);
    expect(button(refresh)).toBeDefined();
    expect(commands).toHaveLength(2);
  });
});

test('a denied change preserves the accepted reply and a refreshed reader without writer advice has no controls', async () => {
  await withReader(page(firstSelection), async ({ button, cardLink, click, commands, host, refreshes, respond }) => {
    respond('denied', page(firstSelection, [reply, other], false));
    await click(clear);
    expect(commands).toHaveLength(1);
    expect(refreshes()).toBe(0);
    expect(host.textContent).toContain('You no longer have permission');
    expect(cardLink()).toEndWith(`/posts/${reply.id}/revisions/${reply.revisionId}`);
    await click(refresh);
    expect(commands).toHaveLength(1);
    expect(button(clear)).toBeUndefined();
    expect(button(replace, other.id)).toBeUndefined();
    expect(cardLink()).toEndWith(`/posts/${reply.id}/revisions/${reply.revisionId}`);
  });
});

test('an anonymous reader sees the exact answer card without writer controls', async () => {
  await withReader(
    page(firstSelection),
    async ({ button, cardLink, commands }) => {
      expect(cardLink()).toEndWith(`/posts/${reply.id}/revisions/${reply.revisionId}`);
      expect(button(replace, other.id)).toBeUndefined();
      expect(button(clear)).toBeUndefined();
      expect(commands).toHaveLength(0);
    },
    { signedIn: false },
  );
});

test('the exact answer stays readable without marking a different revision or an off-page reply', async () => {
  for (const replies of [[{ ...reply, revisionId: id(901) }], [other]]) {
    await withReader(page(firstSelection, replies, false), async ({ cardLink, host }) => {
      expect(cardLink()).toEndWith(`/posts/${reply.id}/revisions/${reply.revisionId}`);
      expect(host.querySelector('[data-slot="thread-accepted-answer"] a[href^="#"]')).toBeNull();
      expect(host.querySelector('[data-slot="accepted-reply"]')).toBeNull();
    });
  }
});
