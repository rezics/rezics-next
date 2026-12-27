import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { ContinueExample, continueExamples, shelfExamples } from './example';
import type { ContinueView } from '../../../library/continue/continue-source';
import { ContinueSection } from '../../../library/continue/continue';
import { continueCursorHref } from '../../../library/continue/continue-address';
import { libraryShortcuts } from '../navigation';
import { expectCompactMiraTarget } from '../mira-control-target';

const meta = {
  title: 'Library/Continue/Continue Workflow',
  id: 'patterns-library-continue',
  parameters: {
    layout: 'fullscreen',
    admitted: ['personal_library', 'reading_progress'],
    docs: {
      description: {
        component:
          'Recorded Continue states inside the shared app shell. The navigation example shows the current Continue destination, the Shelf tab and the Library rail or phone chooser. The Continue Page stories cover the mounted route.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function example(state: ContinueView, navigation = false): Story {
  return {
    render: () => (
      <PatternStory visitor="Signed In" path="/library/continue">
        <AppShell>
          <ContinueExample state={state} navigation={navigation} />
        </AppShell>
      </PatternStory>
    ),
  };
}

async function continueMain(canvasElement: HTMLElement) {
  const root = within(canvasElement);
  const main = await root.findByRole('main');
  await expect(root.getAllByRole('main')).toHaveLength(1);
  return within(main);
}

export const FractionProgress: Story = {
  ...example({ state: 'loaded', entries: continueExamples, next: null }),
  play: async ({ canvasElement }) => {
    const session = continueExamples[0]!.progress!;
    const view = await continueMain(canvasElement);
    const link = await view.findByRole('link', {
      name: m.home_continue_label({ title: continueExamples[0]!.label }),
    });
    await expect(link).toHaveAttribute(
      'href',
      `/${getLocale()}/library/progress/${encodeURIComponent(session.sessionId)}`,
    );
    const entry = continueExamples[0]!;
    const name = m.home_continue_actions({ title: entry.label });
    const trigger = view.getByRole('button', { name });
    await userEvent.click(trigger);
    const sheet = window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
    const panel = await within(canvasElement.ownerDocument.body).findByRole(sheet ? 'dialog' : 'menu', { name });
    const subject = await within(panel).findByRole(sheet ? 'link' : 'menuitem', {
      name: m.library_menu_open(),
    });
    await waitFor(() => expect(subject).toBeVisible());
    await expect(subject).toHaveAttribute(
      'href',
      subjectHref({ id: entry.subjectId, label: entry.label }, getLocale()).href,
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(view.getByRole('button', { name })).toHaveFocus());
    const row = view.getByRole('button', { name }).closest('[data-slot="cover-row"]');
    if (!row) throw new Error('The Continue menu must return focus inside the shelf.');
    await expect(row.scrollHeight).toBe(row.clientHeight);
    await expect(row.scrollTop).toBe(0);
    const bounds = row.getBoundingClientRect();
    for (const card of row.querySelectorAll('[data-slot="cover-card"]')) {
      const tile = card.getBoundingClientRect();
      expect(tile.top - bounds.top).toBeGreaterThanOrEqual(2);
      expect(bounds.top + row.clientHeight - tile.bottom).toBeGreaterThanOrEqual(2);
    }
  },
};

export const KeyboardShelf: Story = {
  name: 'Move between titles and tab to the last menu',
  ...example({ state: 'loaded', entries: shelfExamples, next: null }),
  play: async ({ canvasElement }) => {
    const view = await continueMain(canvasElement);
    const first = await view.findByRole('link', { name: m.home_continue_label({ title: shelfExamples[0]!.label }) });
    const row = first.closest('[data-slot="cover-row"]');
    if (!row) throw new Error('Continue links must share one horizontal shelf.');
    const rtl = getComputedStyle(row).direction === 'rtl';
    first.focus();
    for (const entry of shelfExamples.slice(1)) {
      await userEvent.keyboard(rtl ? '{ArrowLeft}' : '{ArrowRight}');
      await expect(view.getByRole('link', { name: m.home_continue_label({ title: entry.label }) })).toHaveFocus();
    }
    const last = shelfExamples[shelfExamples.length - 1]!;
    await userEvent.tab();
    const menu = view.getByRole('button', { name: m.home_continue_actions({ title: last.label }) });
    await expect(menu).toHaveFocus();
    await waitFor(() => {
      const bounds = row.getBoundingClientRect();
      const target = menu.getBoundingClientRect();
      expect(target.left).toBeGreaterThanOrEqual(bounds.left + 2);
      expect(target.right).toBeLessThanOrEqual(bounds.right - 2);
      expect(row.scrollHeight).toBe(row.clientHeight);
    });
    await userEvent.tab({ shift: true });
    await userEvent.keyboard(rtl ? '{ArrowRight}' : '{ArrowLeft}');
    const previous = shelfExamples[shelfExamples.length - 2]!;
    await expect(view.getByRole('link', { name: m.home_continue_label({ title: previous.label }) })).toHaveFocus();
  },
};

export const PositionOnlyProgress: Story = {
  ...example({
    state: 'loaded',
    entries: continueExamples.slice(0, 1).map((entry) => ({
      ...entry,
      progress: {
        sessionId: entry.progress!.sessionId,
        mode: 'cursor_position',
        unit: 'chapter',
        locator: 'Chapter 14',
        amount: null,
        total: null,
        completedUnitCount: 0,
      },
    })),
    next: null,
  }),
  play: async ({ canvasElement }) => {
    const view = await continueMain(canvasElement);
    await expect(await view.findByText('Chapter 14')).toBeVisible();
  },
};
export const NoProgress: Story = {
  ...example({
    state: 'loaded',
    entries: continueExamples.slice(0, 1).map((entry) => ({ ...entry, progress: null })),
    next: null,
  }),
  play: async ({ canvasElement }) => {
    const view = await continueMain(canvasElement);
    const link = await view.findByRole('link', {
      name: m.home_continue_label({ title: continueExamples[0]!.label }),
    });
    await expect(link).toHaveAttribute(
      'href',
      `/${getLocale()}/library/progress?subjectId=${encodeURIComponent(continueExamples[0]!.subjectId)}`,
    );
  },
};
export const SessionOnly: Story = {
  name: 'Session without a tracked entry',
  ...example({ state: 'loaded', entries: continueExamples.slice(0, 1), next: null }),
  play: async ({ canvasElement }) => {
    const view = await continueMain(canvasElement);
    await expect(
      await view.findByRole('link', {
        name: m.home_continue_label({ title: continueExamples[0]!.label }),
      }),
    ).toBeVisible();
  },
};
export const Empty: Story = {
  ...example({ state: 'loaded', entries: [], next: null }),
  play: async ({ canvasElement }) => {
    const view = await continueMain(canvasElement);
    await expect(await view.findByText(m.library_continue_empty())).toBeVisible();
  },
};
export const Unavailable: Story = {
  ...example({ state: 'unavailable', status: 503 }),
  play: async ({ canvasElement }) => {
    const view = await continueMain(canvasElement);
    await expect(await view.findByRole('alert')).toHaveTextContent(m.library_continue_unavailable());
    await userEvent.click(view.getByRole('button', { name: m.library_follow_retry() }));
    await expect(
      await view.findByRole('link', { name: m.home_continue_label({ title: continueExamples[0]!.label }) }),
    ).toBeVisible();
    await expect(view.queryByText(m.library_continue_empty())).toBeNull();
  },
};
export const Preparing: Story = {
  ...example({ state: 'preparing', retryAfter: 2 }),
  play: async ({ canvasElement }) => {
    const view = await continueMain(canvasElement);
    await expect(await view.findByRole('status')).toHaveTextContent(m.library_continue_preparing());
    await expect(view.getByRole('button', { name: m.library_follow_retry() })).toBeEnabled();
    await expect(view.queryByRole('alert')).toBeNull();
    await expect(view.queryByText(m.library_continue_unavailable())).toBeNull();
  },
};
export const Loading: Story = {
  ...example({ state: 'unknown' }),
  play: async ({ canvasElement }) => {
    const view = await continueMain(canvasElement);
    await expect(await view.findByRole('status')).toHaveTextContent(m.library_continue_loading());
    await expect(view.queryByRole('button', { name: m.library_follow_retry() })).toBeNull();
    await expect(view.queryByRole('alert')).toBeNull();
  },
};
export const Denied: Story = {
  ...example({ state: 'denied', status: 403 }),
  play: async ({ canvasElement }) => {
    const view = await continueMain(canvasElement);
    await expect(await view.findByRole('status')).toHaveTextContent(m.library_continue_denied());
    await expect(view.queryByRole('button', { name: m.library_follow_retry() })).toBeNull();
    await expect(view.queryByRole('alert')).toBeNull();
    await expect(view.queryByText(m.library_continue_unavailable())).toBeNull();
  },
};
export const Navigation: Story = {
  ...example({ state: 'loaded', entries: continueExamples, next: null }, true),
  play: async ({ canvasElement }) => {
    const canvas = await continueMain(canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: m.library_continue() })).toBeVisible();
    const sections = within(canvas.getByRole('navigation', { name: m.library_workspace_sections() }));
    await expect(sections.getByRole('link', { name: m.library_workspace_shelf(), current: 'page' })).toHaveAttribute(
      'href',
      `/${getLocale()}/library`,
    );
    const rail = within(await libraryShortcuts(canvasElement, m.library_continue()));
    await expect(rail.getByRole('link', { name: m.library_continue(), current: 'page' })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/continue`,
    );
    await expect(rail.getByRole('link', { name: m.library_nav_tracked_entries() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library`,
    );
  },
};

export const WindowNavigation: Story = {
  render: () => {
    const locale = getLocale();
    const search = '?display=compact&tag=a&tag=b&cursor=current';
    const hash = '#resume';
    return (
      <PatternStory visitor="Signed In" path="/library/continue">
        <AppShell>
          <div className="mx-auto max-w-7xl p-4 sm:p-8">
            <ContinueSection
              destination
              locale={locale}
              state={{ state: 'loaded', entries: continueExamples.slice(0, 1), next: 'next+/==' }}
              windowActions={[
                {
                  direction: 'previous',
                  target: 'previous+/==',
                  href: continueCursorHref(locale, search, hash, 'previous+/=='),
                  label: m.library_continue_previous_window(),
                },
                {
                  direction: 'first',
                  target: null,
                  href: continueCursorHref(locale, search, hash, null),
                  label: m.library_continue_first_window(),
                },
                {
                  direction: 'next',
                  target: 'next+/==',
                  href: continueCursorHref(locale, search, hash, 'next+/=='),
                  label: m.library_next_page(),
                },
              ]}
            />
          </div>
        </AppShell>
      </PatternStory>
    );
  },
  play: async ({ canvasElement }) => {
    const view = await continueMain(canvasElement);
    for (const [label, cursor] of [
      [m.library_continue_previous_window(), 'previous+/=='],
      [m.library_continue_first_window(), null],
      [m.library_next_page(), 'next+/=='],
    ] as const) {
      const link = await view.findByRole('link', { name: label });
      expectCompactMiraTarget(link, 24);
      await expect(link).toHaveAttribute(
        'href',
        continueCursorHref(getLocale(), '?display=compact&tag=a&tag=b&cursor=current', '#resume', cursor),
      );
    }
  },
};
