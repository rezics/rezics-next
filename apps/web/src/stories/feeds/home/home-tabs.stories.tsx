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
import { PageStory, pagePaths } from '../../page';

const meta = {
  title: 'Feeds/Home/Home tabs',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

const mix = '0193ca00-0000-7000-8000-000000000106';
const club = '0193ca00-0000-7000-8000-000000000105';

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
    />
  );
}

function personal(feedTabs: string[]) {
  return member({
    ...defaultSidebar,
    feedTabs,
    feeds: [{ id: club, title: 'Book club', sources: ['books', 'authors'], events: ['releases'], pinned: false }],
    feedMixes: [{ id: mix, title: 'Long reads for a quiet evening on the train', stream: 'home' }],
  });
}

export const PersonalTabs: StoryObj<typeof meta> = {
  name: 'Switch feeds and rearrange Home',
  render: () => personal(['home', 'following', club, mix, 'books', 'channels']),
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
      const button = await body.findByRole('button', { name });
      await waitFor(() => expect(button).toBeEnabled());
      await userEvent.click(button);
    };
    const field = () => body.findByRole('textbox', { name: m.feeds_tune_only() });
    const add = async () => {
      await press(m.feeds_tune_active());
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
