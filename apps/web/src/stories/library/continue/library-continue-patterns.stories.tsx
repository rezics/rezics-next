import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { ContinueExample, continueExamples, shelfExamples } from './example';
import type { ContinueView } from '../../../library/continue-source';
import { ContinueSection } from '../../../library/continue';
import { continueCursorHref } from '../../../library/continue-address';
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
          'Supplied Continue presentations inside PatternStory plus the shared AppShell at /library/continue. ContinueExample remains the region renderer. These are contextual supplied-region examples, not the actual /library/continue PageStory or native route proof. Review the same IDs with global locale, theme, phone390 and desktop1280. Keyboard, visual and native provenance remain unmeasured.',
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
      name: m.home_continue_open_subject(),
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
  ...example({ state: 'unavailable', reason: 'missing-binding' }, true),
  play: async ({ canvasElement }) => {
    const canvas = await continueMain(canvasElement);
    await expect(canvas.queryByRole('heading', { level: 1, name: m.library_continue() })).toBeNull();
    await expect(canvasElement.querySelectorAll('[data-library-navigation]')).toHaveLength(1);
    if (window.matchMedia('(min-width: 768px)').matches) {
      const rail = within(canvasElement.querySelector<HTMLElement>('[data-library-navigation]')!);
      await expect(await rail.findByRole('link', { name: m.library_continue() })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(rail.getByRole('link', { name: m.library_nav_tracked_entries() })).toHaveAttribute(
        'href',
        `/${getLocale()}/library`,
      );
    } else {
      await userEvent.click(
        await canvas.findByRole('button', { name: `${m.library_continue()} ${m.library_nav_selector()}` }),
      );
      await expect(await within(document.body).findByText(m.library_nav_tracked_entries())).toBeVisible();
    }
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
