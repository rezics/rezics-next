import { afterAll, expect, test } from 'bun:test';
import type { AnyRouter } from '@tanstack/react-router';
import { act } from 'react';
import { installPostReadingDom } from '../../../tests/post-reading-dom';
import type { Conversation, Observation } from './contract';

const dom = installPostReadingDom();
const { chooseSelect } = await import('../../../tests/support/select');
const { RouterContextProvider } = await import('@tanstack/react-router');
const { fireEvent, within } = await import('@testing-library/dom');
const { createRoot } = await import('react-dom/client');
const { m } = await import('../../paraglide/messages.js');
const { getLocale } = await import('../../paraglide/runtime.js');
const { beginHistoryReturnFocus } = await import('../../shell/history-return-focus');
const { threadCommentsHref, threadLocation } = await import('../../threads/thread-href');
const { ConversationRows } = await import('./rows');
afterAll(() => dom.restore());

const locale = getLocale();
const lastActivityAt = '2026-12-09T12:05:00Z';
function row(index: number, kind: 'exact' | 'lower-bound', value: number): Conversation {
  return {
    id: '01934567-80ac-7e78-9161-00000000011' + index,
    title: 'Notes on the new edition',
    activity: {
      state: 'current',
      cohort: 'public',
      count: { kind, value },
      lastActivityAt: index === 2 ? lastActivityAt : null,
    },
  };
}
const exact = row(1, 'exact', 1);
const minimum = row(2, 'lower-bound', 4);
const zero = row(3, 'exact', 0);
const uncertain = row(4, 'lower-bound', 0);
const withheld: Conversation = {
  id: '01934567-80ac-7e78-9161-000000000115',
  title: null,
  activity: { state: 'withheld' },
};
const page: Observation = {
  kind: 'ready',
  selection: { locale, kind: 'review', order: 'newest', cursor: 'private-cursor' },
  observedAt: '2026-12-12T12:30:00Z',
  items: [exact, minimum, zero, uncertain, withheld, exact],
  next: 'private-next',
};

function setup() {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const opened: string[] = [];
  const href = '/' + locale + '/insights/conversations?kind=review&cursor=private-cursor';
  const location = { publicHref: href, state: { __TSR_key: 'review-page', __TSR_index: 1 } };
  const router = {
    options: {},
    state: { location, resolvedLocation: location },
    history: { location: { href, state: location.state } },
    navigate: ({ href }: { href: string }) => opened.push(href),
  } as unknown as AnyRouter;
  let live = true;
  const ui = within(host);
  const button = (name: string) =>
    ui.getByRole('button', {
      name: (text) => text === name || (text.startsWith(name + ' ') && /^\d+$/.test(text.slice(name.length + 1))),
    });
  const links = () => Array.from(host.querySelectorAll<HTMLAnchorElement>('a[data-content-item-link]'));
  const replies = () => Array.from(host.querySelectorAll<HTMLAnchorElement>('a:not([data-content-item-link])'));
  return {
    host,
    ui,
    opened,
    button,
    links,
    replies,
    ids: () => links().map((link) => link.dataset.contentItemLink),
    select: (name: string) => act(async () => button(name).click()),
    retire() {
      live = false;
    },
    render: (observation: Observation | null = page, owner = 'private-owner') =>
      act(async () =>
        root.render(
          <RouterContextProvider router={router}>
            {observation && (
              <ConversationRows
                page={observation}
                owner={owner}
                current={() => live}
                toolbar={(filters) => filters?.fields}
              />
            )}
          </RouterContextProvider>,
        ),
      ),
    arrive: () => beginHistoryReturnFocus(router, location, document),
    async cleanup() {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

test('page counts separate confirmed zero, positive minimum, zero minimum and withheld activity', async () => {
  const view = setup();
  try {
    await view.render();
    const labels = [m.rwreplies_all(), m.rwreplies_with(), m.rwreplies_zero(), m.rwreplies_unknown()];
    const counts = ['5', '2', '1', '2'];
    labels.forEach((label, i) => {
      expect(view.ui.getByRole('button', { name: label + ' ' + counts[i] })).toBe(view.button(label));
    });
    expect(view.ids()).toEqual([exact.id, minimum.id, zero.id, uncertain.id, withheld.id]);
    expect(view.links().map((link) => link.getAttribute('href'))).toEqual(
      [exact, minimum, zero, uncertain, withheld].map((item) => threadLocation(locale, item)),
    );
    expect(view.replies().map((link) => link.getAttribute('href'))).toEqual(
      [exact, minimum].map((item) => threadCommentsHref(threadLocation(locale, item))),
    );
    const positive = view.ui.getByRole('link', { name: m.rwreplies_count({ count: '1' }), description: exact.title! });
    expect(positive.dataset.historyReturnKey).toBe('replies-' + exact.id);
    expect(view.host.innerHTML).not.toContain('private-');
    await view.select(m.rwreplies_with());
    expect(view.ids()).toEqual([exact.id, minimum.id]);
    expect(view.host.textContent).toContain(m.rwreplies_count({ count: m.rw_insights_at_least({ count: '4' }) }));
    expect(view.host.querySelector('time')?.getAttribute('datetime')).toBe(lastActivityAt);
    await view.select(m.rwreplies_zero());
    expect(view.ids()).toEqual([zero.id]);
    expect(view.replies()).toHaveLength(0);
    await view.select(m.rwreplies_unknown());
    expect(view.ids()).toEqual([uncertain.id, withheld.id]);
    expect(view.replies()).toHaveLength(0);
    expect(view.host.querySelector('time')).toBeNull();
    expect(view.host.textContent).toContain(m.rwreplies_unconfirmed());
    expect(view.host.textContent).toContain(m.board_thread_activity_unavailable());
    const link = view.ui.getByRole('link', { name: m.threads_untitled() });
    expect(link.getAttribute('href')).toBe(threadLocation(locale, withheld));
  } finally {
    await view.cleanup();
  }
});

test('empty filters reset to All with focus, and a new selection starts unfiltered', async () => {
  const view = setup();
  try {
    await view.render({ ...page, items: [zero] });
    await view.select(m.rwreplies_with());
    expect(view.ui.getByRole('status').textContent).toBe(m.rwreplies_empty());
    await view.select(m.rwreplies_reset());
    expect(document.activeElement).toBe(view.host.querySelector('[data-history-return-heading]'));
    expect(view.ids()).toEqual([zero.id]);
    await view.select(m.rwreplies_unknown());
    await view.render({ ...page, selection: { locale, kind: 'discussion', order: 'newest', cursor: null } });
    expect(view.button(m.rwreplies_all()).getAttribute('aria-pressed')).toBe('true');
    await view.render({ ...page, items: [] });
    expect(view.host.children.length).toBe(0);
  } finally {
    await view.cleanup();
  }
});

test('publication windows cross-filter replies, keep undated entries separate and never date a reply', async () => {
  const view = setup();
  const choose = (value: string) =>
    chooseSelect(view.ui.getByRole('combobox', { name: m.rwcreatedate_filter() }), value);
  try {
    await view.render({
      ...page,
      items: [
        {
          ...exact,
          publishedAt: '2026-12-04T23:59:59Z',
          activity: {
            state: 'current',
            cohort: 'public',
            count: { kind: 'exact', value: 1 },
            lastActivityAt: '2026-12-04T23:59:59.000Z',
          },
        },
        { ...minimum, publishedAt: '2026-12-05T00:00:00Z' },
        { ...zero, publishedAt: '2026-12-11T23:59:59Z' },
        { ...uncertain, publishedAt: '2026-12-12T00:00:00Z' },
        withheld,
      ],
    });
    await choose('current7');
    expect(view.ids()).toEqual([minimum.id, zero.id]);
    expect(view.host.querySelector('time[datetime="' + lastActivityAt + '"]')).not.toBeNull();
    expect(view.replies().map((link) => link.dataset.historyReturnKey)).toEqual(['replies-' + minimum.id]);
    await view.select(m.rwreplies_zero());
    expect(view.ids()).toEqual([zero.id]);
    expect(view.replies()).toHaveLength(0);
    await choose('previous7');
    expect(view.ids()).toEqual([]);
    await view.select(m.rwreplies_all());
    expect(view.ids()).toEqual([exact.id]);
    expect(view.host.querySelector('time[datetime="2026-12-04T23:59:59Z"]')).not.toBeNull();
    expect(view.host.querySelector('time[datetime="2026-12-04T23:59:59.000Z"]')).toBeNull();
    expect(view.replies().map((link) => link.dataset.historyReturnKey)).toEqual(['replies-' + exact.id]);
    await choose('current28');
    expect(view.ids()).toEqual([exact.id, minimum.id, zero.id]);
    await choose('undated');
    expect(view.ids()).toEqual([withheld.id]);
    await choose('previous28');
    expect(view.ids()).toEqual([]);
    await view.select(m.rwreplies_reset());
    expect(view.ids()).toEqual([exact.id, minimum.id, zero.id, uncertain.id, withheld.id]);
    expect(view.opened).toEqual([]);
  } finally {
    await view.cleanup();
  }
});

test('Back targets the exact same-title review after remount and a retired visit cannot navigate', async () => {
  const view = setup();
  try {
    await view.render();
    await view.select(m.rwreplies_with());
    expect(fireEvent.click(view.links()[1]!)).toBe(false);
    expect(view.opened).toEqual([threadLocation(locale, minimum)]);
    await view.render(null);
    const arrival = view.arrive();
    try {
      await view.render({ ...page, items: [minimum, exact] });
      expect(document.activeElement).toBe(view.links()[0]!);
      expect(view.button(m.rwreplies_with()).getAttribute('aria-pressed')).toBe('true');
    } finally {
      arrival?.dispose();
    }
    view.retire();
    await view.select(m.rwreplies_zero());
    expect(view.ids()).toEqual([minimum.id, exact.id]);
    expect(fireEvent.click(view.links()[1]!)).toBe(false);
    expect(view.opened).toEqual([threadLocation(locale, minimum)]);
  } finally {
    await view.cleanup();
  }
});

test('Back restores the reply link for the same review after reordering, separately from its title', async () => {
  const view = setup();
  try {
    await view.render();
    await view.select(m.rwreplies_with());
    const name = m.rwreplies_count({ count: m.rw_insights_at_least({ count: '4' }) });
    const link = view.ui.getByRole('link', { name, description: minimum.title! });
    expect(link.dataset.historyReturnKey).toBe('replies-' + minimum.id);
    expect(fireEvent.click(link)).toBe(false);
    const href = threadCommentsHref(threadLocation(locale, minimum));
    expect(view.opened).toEqual([href]);
    await view.render(null);
    const arrival = view.arrive();
    try {
      expect(arrival).toBeDefined();
      await view.render({ ...page, items: [minimum, zero, exact] });
      expect(view.ids()).toEqual([minimum.id, exact.id]);
      expect(document.activeElement).toBe(view.replies()[0]!);
      expect(view.button(m.rwreplies_with()).getAttribute('aria-pressed')).toBe('true');
    } finally {
      arrival?.dispose();
    }
    view.retire();
    expect(fireEvent.click(view.replies()[1]!)).toBe(false);
    expect(view.opened).toEqual([href]);
  } finally {
    await view.cleanup();
  }
});

test('a different private reader cannot inherit the original return target', async () => {
  const view = setup();
  try {
    await view.render();
    fireEvent.click(view.links()[0]!);
    await view.render(null);
    const arrival = view.arrive();
    try {
      expect(arrival).toBeDefined();
      await view.render(page, 'another-owner');
      expect(view.host.contains(document.activeElement)).toBe(false);
    } finally {
      arrival?.dispose();
    }
  } finally {
    await view.cleanup();
  }
});
