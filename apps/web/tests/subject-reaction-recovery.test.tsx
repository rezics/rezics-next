import { afterAll, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/subjects/subject-one/overview' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
afterAll(() => {
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

type OwnReaction = { reader: string; value: 'like' | null };
type Read = { id: string; reader: string | null; response: ReturnType<typeof deferred<OwnReaction>> };
type ReactionProps = { counts: { like: number }; personalReady: boolean; target: { id: string }; value: string | null };
const reads: Read[] = [];
const origins = new Map<string, { isCurrent(): boolean }>();
const reactionProps = new Map<string, ReactionProps>();

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

mock.module('../src/features/pages/subject-queries', () => ({
  subjectOwnReactionQuery: (id: string, locale: string, scope: { reader: string | null; scopeKey: string }) => ({
    queryKey: ['recovery-test-own-reaction', id, locale, scope.scopeKey],
    meta: { subjectReactionScope: scope.scopeKey },
    retry: false,
    queryFn: () => {
      const response = deferred<OwnReaction>();
      reads.push({ id, reader: scope.reader, response });
      return response.promise;
    },
  }),
}));
mock.module('../src/report/content-actions', () => ({ ResourceMoreActions: () => null }));
mock.module('../src/library/follow-target-control', () => ({ FollowTargetControl: () => null }));
mock.module('../src/threads/thread-reactions', () => ({
  ThreadReactions: (props: ReactionProps) => {
    reactionProps.set(props.target.id, props);
    return <span data-public-count={props.target.id}>{props.counts.like}</span>;
  },
}));

const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider, useQueryClient, useQuery } = await import('@tanstack/react-query');
const { useSubjectReactionReader } = await import('../src/features/pages/subject-reaction-reader');
const { SubjectHeaderActions } = await import('../src/features/pages/subject-reactions-view');
const { ReadingDomainContext } = await import('../src/features/pages/reading-overview');
const { m } = await import('../src/paraglide/messages.js');

type Session = { state: 'signed-in'; subject: string; csrfToken: string };
const viewer = (subject: string): Session => ({ state: 'signed-in', subject, csrfToken: 'csrf' });

function RecoverySurface({ id, zone }: { id: string; zone: boolean }) {
  const client = useQueryClient();
  const session = client.getQueryData<Session>(['session'])!;
  const reaction = useSubjectReactionReader({ subjectId: id, locale: 'en', view: 'overview', session });
  origins.set(id, reaction.origin);
  return (
    <SubjectHeaderActions
      id={id}
      reactions={{
        counts: { like: 3, love: 2, laugh: 0, insightful: 1, sad: 0 },
        value: reaction.ownReaction?.value ?? null,
      }}
      returnTo={`/en/${zone ? 'zones/zone/subjects' : 'subjects'}/${id}`}
      signedIn
      personalReady={
        zone ? Boolean(reaction.ready && reaction.ownReaction?.reader === reaction.reader) : reaction.ready
      }
      reactionOrigin={reaction.origin}
      reactionRecovery={{
        failed: reaction.recoveryFailed,
        pending: reaction.recoveryPending,
        retry: reaction.retryOwnReaction,
      }}
      verification={{ sitekey: '', scriptUrl: '' }}
    />
  );
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function until(check: () => boolean) {
  const deadline = Date.now() + 5_000;
  while (!check() && Date.now() < deadline) await tick();
  expect(check()).toBe(true);
}

test('Book More actions closes on Escape and returns focus without dismissing nested controls', async () => {
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const escape = (target: Element) =>
    target.dispatchEvent(
      new window.KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Escape',
      }),
    );
  try {
    await act(async () =>
      root.render(
        <ReadingDomainContext.Provider value="book">
          <SubjectHeaderActions
            id="book-one"
            signedIn
            returnTo="/en/subjects/book-one"
            reactions={null}
            verification={{ sitekey: '', scriptUrl: '' }}
            bookExtras={
              <>
                <button id="book-share" type="button">
                  Share
                </button>
                <div role="dialog">
                  <button id="confirm-cover" type="button">
                    Confirm
                  </button>
                </div>
              </>
            }
          >
            <button id="library-entry" type="button">
              Library entry
            </button>
          </SubjectHeaderActions>
        </ReadingDomainContext.Provider>,
      ),
    );
    const disclosure = host.querySelector('details')!;
    const summary = disclosure.querySelector('summary')!;
    const library = host.querySelector<HTMLButtonElement>('#library-entry')!;
    const confirm = disclosure.querySelector<HTMLButtonElement>('#confirm-cover')!;
    const share = disclosure.querySelector<HTMLButtonElement>('#book-share')!;
    disclosure.open = true;
    library.focus();
    expect(escape(library)).toBe(true);
    confirm.focus();
    expect(escape(confirm)).toBe(true);
    expect(disclosure.open).toBe(true);
    expect(window.document.activeElement).toBe(confirm);
    share.focus();
    expect(escape(share)).toBe(false);
    expect(disclosure.open).toBe(false);
    expect(window.document.activeElement).toBe(summary);
    expect(disclosure.querySelector('#book-share')).toBe(share);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test('Subject and Zone headers retry failed own-reaction reads without reviving old sessions', async () => {
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], viewer('reader-one'));
  const root = createRoot(host as unknown as HTMLElement);
  const tree = (
    <QueryClientProvider client={client}>
      <RecoverySurface id="subject-one" zone={false} />
      <RecoverySurface id="subject-two" zone />
    </QueryClientProvider>
  );
  const buttons = () =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].filter(
      (button) => button.textContent?.trim() === m.subject_reaction_recovery_retry(),
    );
  try {
    await act(async () => {
      root.render(tree);
      await tick();
    });
    await until(() => reads.length === 2);
    await act(async () => {
      reads[0]!.response.reject(new Error('temporary read failure'));
      reads[1]!.response.reject(new Error('temporary read failure'));
      await tick();
    });
    await until(() => buttons().length === 2);
    expect(host.querySelector('[data-public-count="subject-one"]')?.textContent).toBe('3');
    expect(reactionProps.get('subject-one')?.personalReady).toBe(false);
    const failedOrigins = ['subject-one', 'subject-two'].map((id) => origins.get(id)!);

    await act(async () => {
      for (const button of buttons()) button.click();
      await tick();
    });
    await until(() => reads.length === 4);
    expect(buttons().every((button) => button.disabled)).toBe(true);
    expect(failedOrigins.every((origin) => !origin.isCurrent())).toBe(true);

    await act(async () => {
      reads[2]!.response.reject(new Error('retry failed'));
      reads[3]!.response.resolve({ reader: 'reader-one', value: 'like' });
      await tick();
    });
    await until(() => buttons().length === 1 && !buttons()[0]!.disabled);
    expect(reactionProps.get('subject-one')?.personalReady).toBe(false);
    expect(reactionProps.get('subject-two')?.personalReady).toBe(true);
    await act(async () => {
      buttons()[0]!.click();
      await tick();
    });
    await until(() => reads.length === 5);

    await act(async () => {
      client.setQueryData(['session'], viewer('reader-two'));
      await tick();
    });
    await until(() => reads.length === 7);
    await act(async () => {
      reads[4]!.response.resolve({ reader: 'reader-one', value: 'like' });
      await tick();
    });
    expect(reactionProps.get('subject-one')?.personalReady).toBe(false);
    await act(async () => {
      reads[5]!.response.resolve({ reader: 'reader-two', value: 'like' });
      reads[6]!.response.resolve({ reader: 'reader-two', value: 'like' });
      await tick();
    });
    await until(() => ['subject-one', 'subject-two'].every((id) => reactionProps.get(id)?.personalReady));
  } finally {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
  }
});

test('signed-out public count Retry is independent, settles keyboard focus and retires replaced focus intent', async () => {
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const pending: ReturnType<typeof deferred<{ counts: { like: number }; value: null } | null>>[] = [];
  const privateBefore = reads.length;
  let privateRetries = 0;
  function PublicSurface({ id }: { id: string }) {
    const query = useQuery({
      queryKey: ['public-counts', id],
      queryFn: () => {
        const read = deferred<{ counts: { like: number }; value: null } | null>();
        pending.push(read);
        return read.promise;
      },
    });
    return (
      <SubjectHeaderActions
        id={id}
        locale="en"
        signedIn={false}
        returnTo="/en/subjects/one"
        reactions={query.data ?? null}
        verification={{ sitekey: '', scriptUrl: '' }}
        publicRecovery={{
          pending: query.isFetching,
          retry: () => {
            void query.refetch();
          },
        }}
        reactionRecovery={{
          failed: true,
          pending: false,
          retry: () => {
            privateRetries++;
          },
        }}
      />
    );
  }
  const render = async (id: string) =>
    act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <PublicSurface id={id} />
        </QueryClientProvider>,
      );
      await tick();
    });
  const retry = () =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === m.subject_reaction_counts_retry(),
    )!;
  try {
    await render('public-one');
    await act(async () => {
      pending[0]!.resolve(null);
      await tick();
    });
    await until(() => !retry().disabled);
    await act(async () => {
      retry().focus();
      retry().click();
      await tick();
    });
    expect(retry().disabled).toBe(true);
    expect(privateRetries).toBe(0);
    expect(reads).toHaveLength(privateBefore);
    await act(async () => {
      pending[1]!.resolve({ counts: { like: 0 }, value: null });
      await tick();
    });
    await until(() => reactionProps.get('public-one')?.counts.like === 0);
    expect(window.document.activeElement?.getAttribute('aria-label')).toBe(m.subject_reaction_counts_group());
    expect(host.textContent).toContain(m.subject_reaction_recovery_failure());
    await render('public-two');
    await act(async () => {
      pending[2]!.resolve(null);
      await tick();
    });
    await until(() => !retry().disabled);
    await act(async () => {
      retry().focus();
      retry().click();
      await tick();
    });
    await render('public-three');
    await act(async () => {
      pending[3]!.resolve({ counts: { like: 7 }, value: null });
      pending[4]!.resolve(null);
      await tick();
    });
    expect(window.document.activeElement?.getAttribute('aria-label')).not.toBe(m.subject_reaction_counts_group());
    expect(reads).toHaveLength(privateBefore);
    expect(privateRetries).toBe(0);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
  }
});
