import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ComponentProps, type ReactNode } from 'react';
import type { userEvent } from '@testing-library/user-event';
import { chooseSelect } from './select-interaction';
import * as start from '../.storybook/react-start';
import { m } from '../src/paraglide/messages.js';
import { getLocale, setLocale } from '../src/paraglide/runtime.js';
import { selectedQueueFixture, postReport } from '../src/stories/staff/moderation/fixtures';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

// Select detects the document when its module loads. Keep that document through
// all portal interactions and give each view its own React root and query cache.
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/moderation/workbench?place=community' });
const restoreDomGlobals = installLayoutGlobals(window, {
  HTMLInputElement: window.HTMLInputElement,
  HTMLSelectElement: window.HTMLSelectElement,
  HTMLButtonElement: window.HTMLButtonElement,
  ShadowRoot: window.ShadowRoot,
  Event: window.Event,
  NodeFilter: window.NodeFilter,
  KeyboardEvent: window.KeyboardEvent,
  FocusEvent: window.FocusEvent,
  MouseEvent: window.MouseEvent,
  PointerEvent: window.PointerEvent,
  CSS: window.CSS,
});
afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  restoreDomGlobals();
});
const { ModerationReportsView } = await import('../src/moderation/reports-page');
const { ModerationAppealsView } = await import('../src/moderation/appeals-tab');
const { DEFAULT_REPORT_SELECTION } = await import('../src/moderation/reports-read');
type Props = ComponentProps<typeof ModerationReportsView>;
type Selection = NonNullable<Props['selection']>;

async function withView(
  run: (context: {
    host: HTMLElement;
    cache: QueryClient;
    render: (node: ReactNode) => Promise<void>;
    user: ReturnType<typeof userEvent.setup>;
  }) => Promise<void>,
) {
  const { default: userEvent } = await import('@testing-library/user-event');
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
    await run({ host, cache, render, user });
  } finally {
    await act(async () => root.unmount());
    host.remove();
    cache.clear();
    await setLocale(locale, { reload: false });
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

function selectedLabel(trigger: HTMLButtonElement) {
  return trigger.querySelector('[data-slot="select-value"]')!.textContent!;
}

function controls(host: HTMLElement) {
  const fieldset = host.querySelector('fieldset')!;
  fieldset.closest('details')!.open = true;
  const selects = [...fieldset.querySelectorAll<HTMLButtonElement>('[role=combobox]')];
  const order = fieldset.querySelector<HTMLButtonElement>('[data-slot="sort-selector"]')!;
  const reset = [...fieldset.querySelectorAll('button')].find(
    (button) => button.textContent === m.moderation_filter_reset(),
  )!;
  const summary = host.ownerDocument.getElementById(fieldset.getAttribute('aria-describedby')!)!;
  return { fieldset, selects, order, reset, summary };
}

test('Moderator queue navigation and filter controls remain independently accessible across supplied states', async () => {
  await withView(async ({ host, render, user }) => {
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
      const { fieldset, selects, order, reset, summary } = controls(host);
      expect(fieldset.querySelector('legend')?.textContent).toBe(m.moderation_filter_label());
      expect(selects.map(selectedLabel)).toEqual([m.moderation_filter_pending(), m.moderation_queue_post()]);
      expect(selects.map((select) => host.querySelector(`label[for="${select.id}"]`)?.textContent)).toEqual([
        m.moderation_filter_status(),
        m.moderation_filter_kind(),
      ]);
      expect(order.getAttribute('aria-label')).toBe(`${m.moderation_filter_order()} ${m.moderation_filter_oldest()}`);
      expect(summary.textContent).toBe(
        m.moderation_controls_details_summary({
          status: m.moderation_filter_pending(),
          kind: m.moderation_queue_post(),
          order: m.moderation_filter_oldest(),
        }),
      );
      for (const control of [back, ...links, ...selects, order, reset]) {
        expect(control.closest('a a, a button, button a')).toBeNull();
        expect(control.tabIndex).toBe(0);
      }
      back.focus();
      for (const next of links) {
        await act(async () => user.tab());
        expect(document.activeElement).toBe(next);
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
      const { selects, order, summary } = controls(host);
      const originalSummary = summary.textContent;
      if (change.index === 2) {
        const { within } = await import('@testing-library/dom');
        await act(async () => user.click(order));
        const choice = await within(host.ownerDocument.body).findByRole('menuitemradio', { name: change.value });
        await act(async () => user.click(choice));
      } else await chooseSelect(selects[change.index]!, change.value);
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
      expect(supplied.summary.textContent).toContain(supplied.order.textContent!);
      for (const select of supplied.selects) expect(supplied.summary.textContent).toContain(selectedLabel(select));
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

test('localized report filters describe the active selection without exposing private cursors', async () => {
  await withView(async ({ host, render }) => {
    for (const locale of ['en', 'de', 'fr', 'es', 'ja', 'ko', 'zh-Hans', 'zh-Hant'] as const) {
      await setLocale(locale, { reload: false });
      await render(<ModerationReportsView key={locale} {...scope} reports={[]} targets={[]} next="PRIVATE_CURSOR" />);
      const { selects, order, summary } = controls(host);
      expect(summary.textContent).toBe(
        m.moderation_controls_details_summary({
          status: m.moderation_filter_all_status(),
          kind: m.moderation_filter_all_kinds(),
          order: m.moderation_filter_newest(),
        }),
      );
      expect(summary.textContent).toContain(order.textContent!);
      for (const select of selects) expect(summary.textContent).toContain(selectedLabel(select));
      expect(host.textContent).not.toContain('PRIVATE_CURSOR');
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
