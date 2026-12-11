import { afterAll, expect, mock, test } from 'bun:test';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ComponentProps, type ReactNode } from 'react';
import type { userEvent } from 'storybook/test';
import { chooseSelect } from './select-interaction';
import * as start from '../.storybook/react-start';
import { m } from '../src/paraglide/messages.js';
import { getLocale, setLocale } from '../src/paraglide/runtime.js';
import { selectedQueueFixture, postReport } from '../src/stories/moderation/queues/fixtures';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
afterAll(() => mock.restore());
const { ModerationReportsPage, ModerationReportsView } = await import('../src/moderation/reports-page');
const { ModerationAppealsView } = await import('../src/moderation/appeals-tab');
const { DEFAULT_REPORT_SELECTION, loadModerationReportsRequest, prepareModerationReportRead } =
  await import('../src/moderation/reports-read');
type Props = ComponentProps<typeof ModerationReportsView>;
type Selection = NonNullable<Props['selection']>;

// Authored UNRUN. Happy DOM checks mounted semantics and interaction; real layout, native
// authority and browser accessibility remain integration obligations, with story observations below.
async function withView(
  run: (context: {
    host: HTMLElement;
    cache: QueryClient;
    render: (node: ReactNode) => Promise<void>;
    user: ReturnType<typeof userEvent.setup>;
    window: { document: Document };
  }) => Promise<void>,
) {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/en/moderation/workbench?place=community' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLSelectElement: window.HTMLSelectElement,
    HTMLButtonElement: window.HTMLButtonElement,
    Element: window.Element,
    Node: window.Node,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    ShadowRoot: window.ShadowRoot,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    Event: window.Event,
    NodeFilter: window.NodeFilter,
    KeyboardEvent: window.KeyboardEvent,
    FocusEvent: window.FocusEvent,
    MouseEvent: window.MouseEvent,
    PointerEvent: window.PointerEvent,
    CSS: window.CSS,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const saved = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const require = createRequire(import.meta.url);
  const storybook = createRequire(require.resolve('storybook/test'));
  const { default: userEvent } = await import(storybook.resolve('@testing-library/user-event'));
  const user = userEvent.setup({ document: window.document });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache.setQueryData(['session'], { state: 'signed-in', subject: 'moderator', csrfToken: 'AAAAAAAAAAAAAAAAAAAAAA' });
  const locale = getLocale();
  const render = (node: ReactNode) =>
    act(async () => root.render(<QueryClientProvider client={cache}>{node}</QueryClientProvider>));
  try {
    await setLocale('en', { reload: false });
    await run({ host, cache, render, user, window });
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    await setLocale(locale, { reload: false });
    await window.happyDOM.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

const scope = { boardId: 'community /?', threadId: 'thread +/雪', postId: 'post?&=é' };
test('Board tasks keep discussion and filter operands without exposing sibling tasks on a closed read', async () => {
  await withView(async ({ host, render }) => {
    await render(<ModerationReportsView {...selectedQueueFixture} {...scope} next="private-cursor" />);
    const navigation = host.querySelector('[data-shell-context-navigation]')!;
    expect(navigation.querySelector('[aria-current="page"]')?.textContent).toBe(m.moderation_reports_tab());
    expect(navigation.textContent).not.toContain(m.moderation_signals_title());
    const appeals = navigation.querySelector<HTMLAnchorElement>('a[href*="tab=appeals"]')!;
    expect(appeals.textContent).toBe(m.moderation_appeals_tab());
    const destination = new URL(appeals.href);
    expect(destination.pathname).toBe('/en/moderation/workbench');
    const filters = {
      place: scope.boardId,
      thread: scope.threadId,
      post: scope.postId,
      ...selectedQueueFixture.selection,
    };
    expect(Object.fromEntries(destination.searchParams)).toEqual({ tab: 'appeals', ...filters });
    expect(destination.searchParams.has('cursor')).toBe(false);
    for (const state of ['ready', 'loading', 'closed', 'unavailable', 'stale'] as const) {
      await render(
        <ModerationAppealsView
          {...scope}
          appeals={[]}
          targets={[]}
          next={null}
          state={state}
          reportSelection={selectedQueueFixture.selection}
        />,
      );
      const rail = host.querySelector('[data-shell-context-navigation]');
      if (state === 'ready') {
        expect(rail?.querySelector('[aria-current="page"]')?.textContent).toBe(m.moderation_appeals_tab());
        const reports = rail!.querySelector<HTMLAnchorElement>('a')!;
        expect(Object.fromEntries(new URL(reports.href).searchParams)).toEqual(filters);
      } else expect(rail).toBeNull();
      expect(host.querySelector('header a')?.getAttribute('href')).toBe('/en/realms/community%20%2F%3F');
    }
  });
});

function controls(host: HTMLElement) {
  const fieldset = host.querySelector('fieldset')!;
  fieldset.closest('details')!.open = true;
  const selects = [...fieldset.querySelectorAll<HTMLButtonElement>('[role=combobox]')];
  const reset = [...fieldset.querySelectorAll('button')].find(
    (button) => button.textContent === m.moderation_filter_reset(),
  )!;
  const summary = host.ownerDocument.getElementById(fieldset.getAttribute('aria-describedby')!)!;
  return { fieldset, selects, reset, summary };
}

test('Moderator queue navigation and filter controls remain independently accessible across supplied states', async () => {
  await withView(async ({ host, render, user, window }) => {
    const calls: Selection[] = [];
    const destinations: string[] = [];
    host.addEventListener('click', (event) => {
      const link = (event.target as HTMLElement).closest('a');
      if (link) {
        destinations.push(link.getAttribute('href')!);
        event.preventDefault();
      }
    });
    for (const tab of ['reports', 'appeals'] as const) {
      await render(
        <ModerationReportsView
          key={tab}
          {...selectedQueueFixture}
          {...scope}
          tab={tab}
          next={null}
          onSelection={(value) => {
            calls.push(value);
          }}
        />,
      );
      expect(host.querySelectorAll('h1')).toHaveLength(1);
      expect(host.querySelector('h1')?.textContent).toBe(m.moderation_reports_heading());
      expect(host.querySelector('header p')?.textContent).toBe(m.moderation_queue_post_scope());
      const nav = host.querySelector('nav')!;
      expect(nav.querySelector('h2')?.textContent).toBe(m.moderation_tabs_label());
      const links = [...nav.querySelectorAll('a')];
      expect(links.map((link) => link.textContent)).toEqual([
        m.moderation_reports_tab(),
        m.moderation_appeals_tab(),
        m.moderation_directory_return(),
      ]);
      expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
      expect(links[tab === 'reports' ? 0 : 1]!.getAttribute('aria-current')).toBe('page');
      const back = host.querySelector('header a')!;
      expect(back.getAttribute('href')).toBe('/en/realms/community%20%2F%3F');
      const { fieldset, selects, reset, summary } = controls(host);
      expect(fieldset.querySelector('legend')?.textContent).toBe(m.moderation_filter_label());
      expect(selects.map((select) => select.textContent)).toEqual([
        m.moderation_filter_pending(),
        m.moderation_queue_post(),
        m.moderation_filter_oldest(),
      ]);
      expect(selects.map((select) => host.querySelector(`label[for="${select.id}"]`)?.textContent)).toEqual([
        m.moderation_filter_status(),
        m.moderation_filter_kind(),
        m.moderation_filter_order(),
      ]);
      expect(summary.textContent).toBe(
        m.moderation_controls_details_summary({
          status: m.moderation_filter_pending(),
          kind: m.moderation_queue_post(),
          order: m.moderation_filter_oldest(),
        }),
      );
      for (const control of [back, ...links, ...selects, reset]) {
        expect(control.closest('a a, a button, button a')).toBeNull();
        expect(control.tabIndex).toBe(0);
      }
      for (const link of links) {
        expect(link.className).toContain('min-h-11');
        expect(link.className).toContain('wrap-anywhere');
      }
      back.focus();
      for (const next of links) {
        await act(async () => user.tab());
        expect(window.document.activeElement).toBe(next);
      }
      for (const link of [back, ...links]) {
        link.focus();
        await act(async () => user.keyboard('{Enter}'));
        expect(destinations.at(-1)).toBe(link.getAttribute('href')!);
      }
      expect(calls).toEqual([]);
    }
    expect(destinations).toHaveLength(8);
    const changes = [
      {
        index: 0,
        value: m.moderation_filter_resolved(),
        expected: { status: 'resolved', targetKind: 'post', order: 'oldest' },
      },
      {
        index: 1,
        value: m.moderation_queue_thread(),
        expected: { status: 'pending', targetKind: 'thread', order: 'oldest' },
      },
      {
        index: 2,
        value: m.moderation_filter_newest(),
        expected: { status: 'pending', targetKind: 'post', order: 'newest' },
      },
    ] as const;
    for (const change of changes) {
      await render(
        <ModerationReportsView
          key={change.index}
          {...selectedQueueFixture}
          next={null}
          onSelection={(value) => {
            calls.push(value);
          }}
        />,
      );
      const { selects, summary } = controls(host);
      const originalSummary = summary.textContent;
      await chooseSelect(selects[change.index]!, change.value);
      expect(calls.at(-1)).toEqual(change.expected);
      expect(summary.textContent).toBe(originalSummary); // Display follows supplied props only.
      await render(
        <ModerationReportsView
          key={change.index}
          {...selectedQueueFixture}
          selection={change.expected}
          next={null}
          onSelection={(value) => {
            calls.push(value);
          }}
        />,
      );
      const supplied = controls(host);
      for (const select of supplied.selects) expect(supplied.summary.textContent).toContain(select.textContent!);
    }
    await render(
      <ModerationReportsView
        key="reset"
        {...selectedQueueFixture}
        next={null}
        onSelection={(value) => {
          calls.push(value);
        }}
      />,
    );
    controls(host).reset.focus();
    await act(async () => user.keyboard('{Enter}'));
    expect(calls).toHaveLength(4);
    expect(calls.at(-1)).toBe(DEFAULT_REPORT_SELECTION);
  });
});

test('Localized selected labels remain complete in wrapping control groups at phone/desktop widths and in RTL', async () => {
  await withView(async ({ host, render }) => {
    for (const locale of ['en', 'de', 'fr', 'es', 'ja', 'ko', 'zh-Hans', 'zh-Hant'] as const) {
      await setLocale(locale, { reload: false });
      for (const width of [390, 1280])
        for (const dir of ['ltr', 'rtl'] as const) {
          await render(
            <div dir={dir} style={{ width, maxWidth: '100%' }}>
              <ModerationReportsView
                {...scope}
                reports={[]}
                targets={[]}
                next="PRIVATE_CURSOR"
                onSelection={() => {}}
              />
            </div>,
          );
          const { fieldset, selects, summary, reset } = controls(host);
          expect(host.querySelector('[data-shell-context-navigation] a')?.className).toContain('wrap-anywhere');
          expect(fieldset.className).toContain('flex-wrap');
          expect(fieldset.className).toContain('min-w-0');
          for (const select of selects) {
            expect(select.className).toContain('min-w-0');
            expect(select.className).toContain('max-w-full');
            expect(summary.textContent).toContain(select.textContent!);
          }
          expect(reset.className).toContain('whitespace-normal');
          expect(summary.closest('article')?.className).toContain('[overflow-wrap:anywhere]');
          expect(summary.className).not.toMatch(/truncate|line-clamp|sr-only/);
          expect(summary.textContent).toBe(
            m.moderation_controls_details_summary({
              status: m.moderation_filter_all_status(),
              kind: m.moderation_filter_all_kinds(),
              order: m.moderation_filter_newest(),
            }),
          );
          for (const text of [
            summary.textContent!,
            ...[...host.querySelectorAll('h1, h2, h3')].map((h) => h.textContent!),
          ])
            for (const privateValue of [
              'PRIVATE_CURSOR',
              scope.boardId,
              scope.threadId,
              scope.postId,
              'targetKind',
              'newest',
            ])
              expect(text).not.toContain(privateValue);
          expect(host.textContent).not.toContain('PRIVATE_CURSOR');
        }
    }
  });
});

test('Pending selection and missing handlers disable only filters while read states and session withholding retain their projections', async () => {
  await withView(async ({ host, render, user, cache }) => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls: Selection[] = [];
    await render(
      <ModerationReportsView
        {...selectedQueueFixture}
        boardId="community"
        next={null}
        onSelection={(value) => {
          calls.push(value);
          return pending;
        }}
      />,
    );
    await chooseSelect(controls(host).selects[0]!, m.moderation_filter_resolved());
    expect(controls(host).fieldset.disabled).toBe(true);
    expect(host.textContent).toContain(m.moderation_queue_loading());
    expect(host.textContent).not.toContain(postReport.evidence!);
    for (const link of host.querySelectorAll('header a, nav a')) {
      link.focus();
      expect(host.ownerDocument.activeElement).toBe(link);
    }
    await act(async () => user.click(controls(host).reset));
    expect(calls).toHaveLength(1);
    await act(async () => release());
    expect(controls(host).fieldset.disabled).toBe(true); // Replacement owns the next editable filters.
    await render(<ModerationReportsView key="no-handler" {...selectedQueueFixture} next={null} />);
    expect(controls(host).fieldset.disabled).toBe(true);
    await act(async () => user.click(controls(host).reset));
    expect(calls).toHaveLength(1);
    for (const [state, message] of [
      ['loading', m.moderation_queue_loading()],
      ['denied', m.moderation_queue_read_denied()],
      ['stale', m.moderation_queue_stale()],
      ['error', m.moderation_queue_error()],
    ] as const) {
      await render(
        <ModerationReportsView
          key={state}
          {...selectedQueueFixture}
          boardId="community"
          state={state}
          next="PRIVATE_CURSOR"
        />,
      );
      expect(host.textContent).toContain(message);
      for (const secret of [
        postReport.evidence!,
        postReport.id,
        postReport.target.id,
        postReport.revisionId!,
        'PRIVATE_CURSOR',
      ])
        expect(host.innerHTML).not.toContain(secret);
      expect(host.querySelector('textarea, ol')).toBeNull();
      expect(host.querySelector('[data-shell-context-navigation]')).toBeNull();
    }
    await render(
      <ModerationReportsView
        key="withheld"
        {...selectedQueueFixture}
        next={null}
        targets={[
          {
            key: `post:${postReport.target.id}`,
            kind: 'post',
            value: { post: { availability: 'withheld', body: 'PRIVATE_BODY' } },
          },
        ]}
        revisions={[
          { reportId: postReport.id, value: { post: { availability: 'withheld', body: 'PRIVATE_REVISION' } } },
        ]}
      />,
    );
    expect(host.querySelectorAll('[data-slot="withheld"]')).toHaveLength(2);
    expect(host.innerHTML).not.toContain('PRIVATE_BODY');
    expect(host.innerHTML).not.toContain('PRIVATE_REVISION');
    for (const state of ['signed-out', 'unavailable', 'denied', 'unknown'] as const) {
      await act(async () => cache.setQueryData(['session'], { state, subject: null, csrfToken: null }));
      await render(<ModerationReportsView key={state} {...selectedQueueFixture} viewerId="moderator" next={null} />);
      expect(host.querySelector('[role="status"] h2')?.textContent).toBe(m.moderation_target_unavailable());
      expect(host.querySelector('nav, fieldset, ol, textarea, a')).toBeNull();
      expect(host.innerHTML).not.toContain(postReport.id);
      expect(host.textContent).not.toContain(postReport.evidence!);
    }
  });
});

test('An actual prepared Reports visit retires its controls, records and references on session replacement', async () => {
  await withView(async ({ host, cache, render }) => {
    const { createKernelClient } = await import('@rezics/client');
    const input = { boardId: 'community', ...selectedQueueFixture.selection };
    const native = createKernelClient('https://kernel.test', {
      fetch: async (url, init) => {
        const path = new URL(new Request(url, init).url).pathname;
        return path.endsWith('/reports')
          ? Response.json({ reports: [postReport], next: 'PRIVATE_CURSOR' })
          : Response.json({ code: 'not_found' }, { status: 404 });
      },
    });
    const environment = {
      AUTH_ISSUER: 'https://auth.test',
      API_RESOURCE: 'https://kernel.test',
      WEBSITE_SCOPES: 'openid',
      WEBSITE_CLIENT_ID: 'web',
      WEBSITE_CLIENT_KEY: '{}',
      SESSIONS: {
        idFromName: (name: string) => name,
        get: () => ({
          credential: async () => ({
            status: 'active',
            subject: 'moderator',
            accessToken: 'moderator',
            csrfToken: 'AAAAAAAAAAAAAAAAAAAAAA',
          }),
        }),
      },
    } as unknown as import('../src/session/client').SessionEnv;
    const page = await prepareModerationReportRead(
      cache,
      input,
      (data) =>
        loadModerationReportsRequest(
          new Request('https://site.test/moderation/workbench?place=community', {
            headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
          }),
          environment,
          data,
          () => native,
        ),
      new AbortController().signal,
    );
    await render(<ModerationReportsPage page={page} input={input} onSelection={() => {}} />);
    expect(host.textContent).toContain(postReport.evidence!);
    expect(host.querySelectorAll('[data-shell-context-navigation] a')).toHaveLength(4);
    await act(async () =>
      cache.setQueryData(['session'], {
        state: 'signed-in',
        subject: 'moderator',
        csrfToken: 'BBBBBBBBBBBBBBBBBBBBBB',
      }),
    );
    expect(host.textContent).toContain(m.moderation_target_unavailable());
    expect(host.querySelector('nav, fieldset, ol, textarea, a')).toBeNull();
    for (const secret of [
      postReport.id,
      postReport.target.id,
      postReport.revisionId!,
      postReport.evidence!,
      'PRIVATE_CURSOR',
    ])
      expect(host.innerHTML).not.toContain(secret);
  });
});
