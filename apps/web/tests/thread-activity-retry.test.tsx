import { installDomGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { useThreadActivity } = await import('../src/threads/thread-activity/view');
const { FeedActionBar } = await import('../src/features/feed/action-bar');

function ThreadActivity(props: Omit<Parameters<typeof useThreadActivity>[0], 'revision'> & { revision?: string }) {
  const actions = useThreadActivity({ revision: 'initial', ...props });
  return <FeedActionBar locale="en" title="Discussion" layout="detail" signedIn={false} {...actions('post-first')} />;
}

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/threads/example/title?cursor=opaque' });
const restoreDomGlobals = installDomGlobals({
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  Node: window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
afterAll(async () => {
  restoreDomGlobals();
  await window.happyDOM.close();
});

test('mounted activity retires on cache fetch, invalidation and equal session replacement', async () => {
  const client = new QueryClient();
  const queryKey = ['thread-page', 'thread', 'opaque:/+?=&版', 'selected-post'];
  const host = document.createElement('div');
  const root = createRoot(host);
  const activity = { state: 'current', count: { kind: 'exact', value: 41 }, lastActivityAt: null } as const;
  const render = (publication: object) =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <ThreadActivity
            activity={activity}
            queryKey={queryKey}
            publication={publication}
            current
            onRetry={async () => {}}
            isCurrent={() => true}
          />
        </QueryClientProvider>,
      ),
    );
  try {
    client.setQueryData(['session'], { state: 'signed-out', csrfToken: null });
    for (const transition of ['fetch', 'invalidate', 'session'] as const) {
      const publication = {};
      client.setQueryData(queryKey, publication);
      await render(publication);
      const jump = () => host.querySelector('a[data-slot="community-activity"]');
      expect(jump()?.textContent).toBe('41');
      expect(jump()?.getAttribute('aria-label')).toBe('Replies: 41');
      await act(async () => {
        if (transition === 'fetch') {
          const query = client.getQueryCache().find({ queryKey, exact: true })!;
          query.setState({ fetchStatus: 'fetching' });
          query.setState({ fetchStatus: 'idle' });
        } else if (transition === 'invalidate') {
          await client.invalidateQueries({ queryKey, exact: true, refetchType: 'none' });
          client.setQueryData(queryKey, publication);
        } else {
          client.setQueryData(['session'], { state: 'signed-out', csrfToken: null });
        }
      });
      expect(jump()?.textContent).toBe('');
      expect(jump()?.getAttribute('href')).toBe('#post-first');
      expect(host.querySelector('button')?.disabled).toBe(false);
    }
  } finally {
    await act(async () => root.unmount());
    client.clear();
  }
});

test('mounted activity retry keeps the reader request and retires late UI on replacement', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const original = { cursor: 'opaque:/+?=&版', post: 'selected-post' };
  const requests: object[] = [];
  let finish!: () => void;
  let current = true;
  const retry = async () => {
    requests.push(original);
    if (requests.length === 1) throw new Error('Temporary page failure');
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
  };
  try {
    await act(async () =>
      root.render(
        <ThreadActivity activity={{ state: 'withheld' }} current onRetry={retry} isCurrent={() => current} />,
      ),
    );
    const button = host.querySelector('button')!;
    expect(button.textContent).toBe(m.thread_activity_refresh_count());
    button.focus();
    expect(document.activeElement).toBe(button);
    await act(async () => {
      button.click();
    });
    expect(host.textContent).toContain(m.board_thread_activity_unavailable());
    await act(async () => {
      button.click();
      button.click();
    });
    expect(button.disabled).toBe(true);
    expect(requests).toEqual([original, original]);
    current = false;
    await act(async () =>
      root.render(
        <ThreadActivity
          revision="replacement"
          activity={{ state: 'current', count: { kind: 'exact', value: 17 }, lastActivityAt: null }}
          current
          onRetry={async () => {}}
          isCurrent={() => true}
        />,
      ),
    );
    await act(async () => finish());
    expect(host.querySelector('[data-slot="community-activity"]')?.getAttribute('aria-label')).toBe('Replies: 17');
    expect(host.querySelector('button')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
