import type { SidebarSettings } from '@rezics/client';
import { expect, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { discussionReaderId } from '../../../kernel/fake/board-conversation';
import {
  prepareRoutedReadingFixture,
  readingFixture,
  readingPageFixture,
} from '../../../kernel/fake/settings-preferences-reading';
import { defaultSidebar } from '../../../shell/sidebar-model';
import { defaults, defaultWeights } from '../../../feeds/tuning';
import { m } from '../../../paraglide/messages.js';
import { PageStory, type PageStoryContext, pagePaths } from '../../page';

const meta = {
  title: 'Feeds/Home/Home tabs',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

const mix = '0193ca00-0000-7000-8000-000000000106';
const club = '0193ca00-0000-7000-8000-000000000105';
const train = '0193ca00-0000-7000-8000-000000000109';
const evening = 'Long reads for a quiet evening on the train';
const personalTabs = ['home', 'following', club, 'books', 'channels', mix, train];
let visit: PageStoryContext | undefined;

function member(sidebar: SidebarSettings, fixture: 'reading' | 'reservations' = 'reading') {
  function prepare() {
    const requests = prepareStoryServerRequests();
    const preferences = prepareRoutedReadingFixture(discussionReaderId, readingFixture('default', { sidebar }));
    return () => {
      preferences();
      requests();
    };
  }

  return (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      accountId={discussionReaderId}
      prepareSessionOnEntry
      homeFeedFixture={fixture}
      prepareFixture={prepare}
      onReady={(current) => {
        visit = current;
        return () => {
          if (visit === current) visit = undefined;
        };
      }}
    />
  );
}

function personal(feedTabs: string[]) {
  return member({
    ...defaultSidebar,
    feedTabs,
    feeds: [
      { id: club, title: 'Book club', sources: ['books', 'authors'], events: ['releases'], pinned: false },
      { id: train, title: evening, sources: ['books'], events: ['releases'], pinned: false },
    ],
    feedMixes: [{ id: mix, title: evening, stream: 'home' }],
  });
}

export const PersonalTabs: StoryObj<typeof meta> = {
  name: 'Switch feeds and rearrange Home',
  render: () => personal(personalTabs),
};

export const AddFeed: StoryObj<typeof meta> = {
  name: 'Add a feed and switch to it without changing sidebar pins',
  tags: ['!dev', 'interaction'],
  render: PersonalTabs.render!,
  play: async ({ canvas, userEvent }) => {
    const button = await canvas.findByRole('button', {
      name: (name) => name === m.feeds_tabs_add() || name === m.feeds_options(),
    });
    const fixture = readingPageFixture()!;
    const sidebar = fixture.current().sidebar;
    await userEvent.click(button);
    const picker = within(await canvas.findByRole('dialog'));
    const add = picker.queryByRole('tab', { name: m.feeds_tabs_add() });
    if (add) await userEvent.click(add);
    await userEvent.click(
      await picker.findByRole('button', { name: [m.feeds_tabs_add(), m.feeds_authors()].join(' · ') }),
    );
    await canvas.findByRole('link', { name: m.feeds_authors(), current: 'page' }, { timeout: 8000 });
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(fixture.calls).toHaveLength(1);
    await expect(fixture.current().sidebar).toEqual({ ...sidebar, feedTabs: [...personalTabs, 'authors'] });
  },
};

export const ChooseByName: StoryObj<typeof meta> = {
  name: 'Open the second matching tab and return without editing Home',
  tags: ['!dev', 'interaction'],
  render: PersonalTabs.render!,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const all = () =>
      canvas.getByRole('button', {
        name: (name) => name === m.feeds_tabs_add() || name === m.feeds_options(),
      });
    await waitFor(() => expect(all()).toBeVisible());
    const fixture = readingPageFixture()!;
    all().focus();
    await userEvent.keyboard('{Enter}');
    const picker = within(await body.findByRole('dialog'));
    const add = picker.queryByRole('tab', { name: m.feeds_tabs_add() });
    if (add) await userEvent.click(add);
    const second = evening + ' · 2';
    await userEvent.click(await body.findByText([m.rw_home_books(), second].join(' · ')));
    const selected = await canvas.findByRole('link', { name: second, current: 'page' }, { timeout: 8000 });
    await expect(selected.getAttribute('href')?.endsWith('/feeds/' + train)).toBe(true);
    visit!.router.history.back();
    await waitFor(() => expect(all()).toHaveFocus());
    await expect(canvas.getByRole('button', { name: m.feeds_tabs_for_you(), pressed: true })).toBeVisible();
    await userEvent.tab({ shift: true });
    const tab = canvas.getByRole('link', { name: second });
    await expect(tab).toHaveFocus();
    await waitFor(() => {
      const item = tab.getBoundingClientRect();
      const strip = tab.parentElement!.getBoundingClientRect();
      expect(item.left).toBeGreaterThanOrEqual(strip.left - 1);
      expect(item.right).toBeLessThanOrEqual(strip.right + 1);
    });
    await expect(fixture.calls).toHaveLength(0);
  },
};

export const PersonalDefault: StoryObj<typeof meta> = {
  name: 'Open Home directly in a personal feed',
  render: () => personal([club, 'following', 'home']),
};

const screen = '0193ca00-0000-7000-8000-000000000107';
const music = '0193ca00-0000-7000-8000-000000000108';

const reservations: SidebarSettings = {
  ...defaultSidebar,
  sections: [],
  feedTabs: ['home', screen, music, 'following'],
  feedMixes: [
    { id: screen, title: 'Screen', stream: 'home' },
    { id: music, title: 'Music', stream: 'home' },
  ],
  feedTuning: [
    { ...defaults(screen), homeOnly: ['动画', '电影'], less: ['剧透'], weights: { ...defaultWeights } },
    { ...defaults(music), homeOnly: ['爵士'], more: ['室内乐'], exclude: ['广告'] },
  ],
};

export const Reservations: StoryObj<typeof meta> = {
  name: 'Check overlapping interests before saving a Home feed',
  parameters: {
    docs: {
      description: {
        story: 'Four illustrative titles. In Music, add 配乐 to Only here and check where 动画配乐 can appear.',
      },
    },
  },
  render: () => member(reservations, 'reservations'),
};

export const ReservationRecovery: StoryObj<typeof meta> = {
  name: 'Cancel an overlap, then release one reservation from its owner',
  tags: ['!dev', 'interaction'],
  render: Reservations.render!,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const press = async (name: string) => {
      const button = await waitFor(() => {
        const current = body.getByRole('button', { name });
        expect(current).toBeEnabled();
        expect(current).not.toHaveAttribute('aria-disabled', 'true');
        return current;
      });
      await userEvent.click(button);
    };
    const field = () => body.findByRole('textbox', { name: m.feeds_tune_only() });
    const add = async () => {
      const actions = await waitFor(() => {
        expect(canvas.getByRole('button', { name: 'Music', pressed: true })).toBeVisible();
        const trigger = canvasElement.querySelector<HTMLButtonElement>(
          '[data-feed-id] [data-slot="feed-card-menu"] button',
        )!;
        expect(trigger).toBeEnabled();
        return trigger;
      });
      await userEvent.click(actions);
      await userEvent.click(await body.findByText(m.feeds_tune_why()));
      const input = await field();
      await expect(input).toHaveValue('爵士');
      await userEvent.type(input, ', 配乐');
      await press(m.feeds_tune_only_hidden());
      const panel = within(body.getByRole('dialog'));
      await expect(panel.getByText('动画配乐')).toBeVisible();
      await expect(panel.getByText('动画')).toBeVisible();
      await expect(panel.getByText('配乐')).toBeVisible();
    };
    await press('Music');
    const fixture = readingPageFixture()!;
    await add();
    await press(m.action_cancel());
    await add();
    await press(m.feeds_tune_once());
    await press(m.feeds_tabs_for_you());
    await press(m.feeds_tune_review());
    await press([m.feeds_edit(), 'Screen', '动画'].join(' · '));
    await waitFor(() => expect(body.getByRole('textbox', { name: m.feeds_tune_only() })).toHaveValue('动画, 电影'));
    await expect(await field()).toHaveFocus();
    await press(m.feeds_tune_only_remove({ phrase: '动画' }));
    await expect(await field()).toHaveValue('电影');
    await expect(fixture.calls).toHaveLength(0);
    await press(m.library_copy_save());
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull());
    await expect(fixture.calls).toHaveLength(1);
    // Music has a trial. Changing Screen must not persist the trial or inferred sidebar sections.
    await expect(fixture.current().sidebar).toEqual({
      ...reservations,
      feedTuning: reservations.feedTuning!.map((rule) => (rule.id === screen ? { ...rule, homeOnly: ['电影'] } : rule)),
    });
    await press('Music');
    await expect(await canvas.findByText('动画配乐', { selector: '[data-feed-id] *' })).toBeVisible();
  },
};
