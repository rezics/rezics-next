import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  interfaceBoardId,
  interfaceBoardTitle,
  interfaceReviewBoardTitle,
  interfaceRealmId,
  interfaceRealmTitle,
  interfaceSpaceAddress,
  interfaceSpaceTitle,
  interfaceThreadTitle,
  interfaceWork,
  prepareRealmParticipationFixture,
} from '../../kernel/fake/realm-home-interface';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageStory, pageReady } from '../page';

const meta = {
  title: 'Realms/Realm - Readers Across Languages',
  id: 'realms-readers-across-languages',
  parameters: {
    layout: 'fullscreen',
    reportPreview: true,
    docs: {
      description: {
        component:
          'A fictional Realm carried by The Evening Reading Room. The application routes use illustrative Realm, Board and discussion data and one recorded Subject. Explore the catalogue, open a discussion and follow the links back to the Realm.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = { canvasElement: HTMLElement };

const realmPath = `/realms/${interfaceRealmId}`;
const spacePath = `/spaces/${interfaceSpaceAddress}`;

function workName() {
  return pickText(interfaceWork.labels, getLocale(), 'en').text;
}

async function realmHome(context: Canvas) {
  await pageReady(context);
  const main = within(context.canvasElement).getByRole('main');
  const view = within(main);
  await expect(await view.findByRole('heading', { level: 1, name: interfaceRealmTitle })).toBeVisible();
  await expect(view.queryByText(interfaceSpaceTitle, { exact: true })).toBeNull();
  await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  return view;
}

export const Home: Story = {
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    const header = within(view.getByRole('region', { name: interfaceRealmTitle }));
    const more = header.getByRole('button', { name: m.report_more() });
    await waitFor(() => expect(more).toBeEnabled());
    await userEvent.click(more);
    const portal = within(context.canvasElement.ownerDocument.body);
    const menu = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
      ? await portal.findByRole('dialog', { name: m.report_more() })
      : await portal.findByRole('menu');
    const items = within(menu);
    const actions = items
      .getAllByRole(menu.getAttribute('role') === 'menu' ? 'menuitem' : 'button')
      .filter((item) => item.querySelector('[data-slot="menu-entry-label"]'));
    await expect(actions.find((item) => item.textContent?.trim() === m.report_copy())).toBeVisible();
    await expect(actions.at(-1)).toHaveTextContent(m.report_realm_title());
    await expect(items.queryByText(m.report_space_title(), { exact: true })).toBeNull();
    await expect(actions.at(-1)?.querySelector('[data-slot="menu-entry-icon"]')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    const feed = within(view.getByRole('region', { name: m.realm_board_recent() }));
    await expect(feed.getAllByRole('listitem')).toHaveLength(2);
    await expect(feed.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
    const row = feed.getByRole('heading', { name: interfaceThreadTitle }).closest('li')!;
    await expect(within(row).getByRole('button', { name: m.report_more() })).toBeVisible();
    await expect(
      within(row).queryByRole('button', { name: m.board_pin_controls({ title: interfaceThreadTitle }) }),
    ).toBeNull();
    await expect(row.querySelector('[data-slot="vote-control"] output')?.textContent).toBe('288');
    await expect(row.querySelector('[data-slot="community-activity"]')?.textContent).toBe('4');
    await expect(row.querySelector('[data-slot="community-activity"]')).toHaveAttribute(
      'href',
      expect.stringContaining('#thread-posts-heading'),
    );
    await expect(feed.getByText('Which translation would you read again?')).toBeVisible();
    const about = view.getByRole('complementary', { name: m.realm_view_about() });
    await expect(about).toBeVisible();
    await expect(within(about).getByRole('link', { name: m.shell_privacy_contact() })).toHaveAttribute(
      'href',
      '/auth/privacy-contact',
    );
    await expect(view.getByRole('link', { name: m.nav_home() })).toHaveAttribute('aria-current', 'page');
    await expect(view.queryByRole('link', { name: m.realm_view_settings() })).toBeNull();
    await expect(view.queryByText(m.space_follow_label(), { exact: true })).toBeNull();
    await expect(view.queryByText(m.home_owner_follow_context(), { exact: true })).toBeNull();
    await expect(view.queryByText(m.realm_sign_in_to_join(), { exact: true })).toBeNull();
    await expect(view.queryByRole('button', { name: m.library_follow() })).toBeNull();
    const join = await view.findByRole('button', { name: m.realm_join() });
    await userEvent.click(join);
    const dialog = within(
      await within(context.canvasElement.ownerDocument.body).findByRole('dialog', {
        name: m.account_action_dialog_title(),
      }),
    );
    const signIn = `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}${spacePath}`)}`;
    await expect(dialog.getByRole('link', { name: m.account_sign_in() })).toHaveAttribute('href', signIn);
    await expect(dialog.getByRole('link', { name: m.account_action_create_account() })).toHaveAttribute(
      'href',
      `${signIn}&screen=signup`,
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(join).toHaveFocus());
  },
};

function boardPath() {
  const returnTo = `/${getLocale()}${spacePath}?node=boards#realm-board-${interfaceBoardId}`;
  return `/audiences/${interfaceBoardId}?${new URLSearchParams({ returnTo })}`;
}

export const Boards: Story = {
  name: 'Boards · Reading together',
  render: () => <PageStory visitor="Signed Out" path={boardPath()} />,
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('main'));
    await expect(await view.findByRole('heading', { level: 1, name: interfaceBoardTitle })).toBeVisible();
    await expect(view.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_reading_return() })).toBeVisible();
  },
};

export const Categories: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}?view=categories`} />,
  play: async (context) => {
    const view = await realmHome(context);
    const categories = within(await view.findByRole('region', { name: m.realm_view_categories() }));
    await expect(categories.getByRole('link', { name: interfaceBoardTitle })).toBeVisible();
    await expect(categories.getByRole('link', { name: interfaceReviewBoardTitle })).toBeVisible();
    await expect(categories.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
    await expect(view.queryByRole('region', { name: m.realm_published_heading() })).toBeNull();
    await expect(view.getByRole('link', { name: m.realm_view_categories() })).toHaveAttribute('aria-current', 'page');
    await expect(await view.findByRole('button', { name: m.realm_join() })).toBeVisible();
  },
};

export const Publications: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}?view=publications`} />,
  play: async (context) => {
    const view = await realmHome(context);
    const shelf = within(await view.findByRole('region', { name: m.realm_published_heading() }));
    await expect(shelf.getByRole('link', { name: workName() })).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_view_publications() })).toHaveAttribute('aria-current', 'page');
  },
};

export const About: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}?view=about`} />,
  play: async (context) => {
    const view = await realmHome(context);
    const about = within(await view.findByRole('region', { name: m.realm_view_about() }));
    await expect(
      about.getByText('Read slowly, compare translations, and make room for another interpretation.'),
    ).toBeVisible();
    await expect(about.getByRole('heading', { name: m.board_community_rules() })).toBeVisible();
  },
};

export const Catalogue: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}#realm-catalogue-works`} />,
  play: async (context) => {
    const view = await realmHome(context);
    const heading = view.getByRole('heading', { level: 2, name: m.realm_catalogue_works_heading() });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveAttribute('id', 'realm-catalogue-works');
    const results = context.canvasElement.querySelector<HTMLElement>('#search-results');
    if (!results) throw new Error('The Realm catalogue has no results region.');
    await expect(await within(results).findByRole('link', { name: workName() }, { timeout: 5000 })).toBeVisible();
  },
};

export const Member: Story = {
  name: 'Home · signed-in member',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={realmPath}
      accountId={participationAccountId}
      prepareFixture={memberFixture}
    />
  ),
  play: async (context) => {
    const view = await realmHome(context);
    await expect(await view.findByRole('button', { name: m.realm_joined() })).toBeVisible();
    const bell = await view.findByRole('button', { name: m.space_follow_notifications() });
    const portal = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(bell);
    await userEvent.click(await portal.findByText(m.space_follow_discussion_notifications(), { exact: true }));
    const notifications = within(
      await portal.findByRole('dialog', { name: m.space_follow_discussion_notifications() }),
    );
    await userEvent.click(await notifications.findByRole('button', { name: m.board_watch_start() }));
    await expect(await notifications.findByRole('button', { name: m.board_watch_stop() })).toBeEnabled();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(view.getByRole('button', { name: m.space_follow_notifications() })).toHaveFocus());
  },
};

function participationFixture(member: boolean) {
  const releaseRequests = prepareStoryServerRequests();
  const releaseParticipation = prepareRealmParticipationFixture(member);
  return () => {
    releaseParticipation();
    releaseRequests();
  };
}

const participationAccountId = '01a1a800-0000-7000-8000-000000000091';
const memberFixture = () => participationFixture(true);
const nonmemberFixture = () => participationFixture(false);

export const Participation: Story = {
  name: 'Home · follow without joining',
  tags: ['!dev'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={realmPath}
      accountId={participationAccountId}
      prepareFixture={nonmemberFixture}
    />
  ),
  play: async (context) => {
    const view = await realmHome(context);
    const portal = within(context.canvasElement.ownerDocument.body);
    const more = () => view.findByRole('button', { name: m.report_more() });
    const join = () => view.getByRole('button', { name: m.realm_join() });
    await view.findByRole('button', { name: m.realm_join() });
    const bellName = m.space_follow_notifications();
    await expect(view.queryByRole('button', { name: bellName })).toBeNull();
    await userEvent.click(await more());
    await userEvent.click(await portal.findByText(m.library_follow(), { exact: true }));
    const bell = await view.findByRole('button', { name: bellName });
    await expect(join()).toBeVisible();
    const otherActions = view.queryByRole('button', { name: m.report_more() });
    if (otherActions) {
      await userEvent.click(otherActions);
      await expect(portal.queryByText(m.library_follow_unfollow(), { exact: true })).toBeNull();
      await userEvent.keyboard('{Escape}');
    }
    await userEvent.click(bell);
    await userEvent.click(await portal.findByText(m.library_follow_unfollow(), { exact: true }));
    await waitFor(() => expect(view.queryByRole('button', { name: bellName })).toBeNull());
    await expect(join()).toBeVisible();
  },
};

export const Join: Story = {
  name: 'Home · join and follow',
  tags: ['!dev'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={realmPath}
      accountId={participationAccountId}
      prepareFixture={nonmemberFixture}
    />
  ),
  play: async (context) => {
    const view = await realmHome(context);
    await userEvent.click(await view.findByRole('button', { name: m.realm_join() }));
    await expect(await view.findByRole('button', { name: m.realm_joined() })).toBeVisible();
    await expect(await view.findByRole('button', { name: m.space_follow_notifications() })).toBeVisible();
  },
};

export const DiscussionVisit: Story = {
  name: 'Home to discussion and back',
  tags: ['!dev'],
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const view = await realmHome(context);
    const sections = within(view.getByRole('navigation', { name: m.realm_view_navigation() }));
    const address = location.href;
    await userEvent.click(sections.getByRole('link', { name: m.realm_view_categories() }));
    await expect(await view.findByRole('heading', { name: m.realm_view_categories() })).toBeVisible();
    await userEvent.click(view.getByRole('link', { name: interfaceThreadTitle }));
    await expect(await canvas.findByRole('heading', { level: 1, name: interfaceThreadTitle })).toBeVisible();
    await expect(canvas.getByText('Which translation would you read again?')).toBeVisible();

    await userEvent.click(canvas.getByRole('link', { name: m.board_reading_return() }));
    await expect(await canvas.findByRole('heading', { level: 1, name: interfaceBoardTitle })).toBeVisible();
    await userEvent.click(canvas.getByRole('link', { name: m.realm_reading_return() }));
    await realmHome(context);
    await expect(view.getByRole('link', { name: m.realm_view_categories() })).toHaveAttribute('aria-current', 'page');
    await expect(location.href).toBe(address);
  },
};

export const DiscussionVotes: Story = {
  name: 'Vote from Realm Home, Board and discussion',
  tags: ['!dev'],
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={realmPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    const feed = within(view.getByRole('region', { name: m.realm_board_recent() }));
    const realmRow = feed.getByRole('heading', { name: interfaceThreadTitle }).closest('li')!;
    const score = (row: Element) => row.querySelector('[data-slot="vote-control"] output')?.textContent;
    const upvote = new RegExp(`^${m.reaction_upvote()}`);
    const downvote = new RegExp(`^${m.reaction_downvote()}`);
    await waitFor(() => expect(within(realmRow).getByRole('button', { name: upvote })).toBeEnabled());
    await expect(score(realmRow)).toBe('288');
    await userEvent.click(within(realmRow).getByRole('button', { name: upvote }));
    await waitFor(() => expect(score(realmRow)).toBe('289'));

    await userEvent.click(within(realmRow).getByRole('link', { name: interfaceBoardTitle }));
    const canvas = within(context.canvasElement);
    await canvas.findByRole('heading', { level: 1, name: interfaceBoardTitle });
    const boardRow = (await canvas.findByRole('heading', { name: interfaceThreadTitle })).closest('li')!;
    await waitFor(() => expect(score(boardRow)).toBe('289'));
    await userEvent.click(within(boardRow).getByRole('button', { name: downvote }));
    await waitFor(() => expect(score(boardRow)).toBe('287'));

    await userEvent.click(boardRow.querySelector<HTMLAnchorElement>('[data-slot="community-activity"]')!);
    await canvas.findByRole('heading', { level: 1, name: interfaceThreadTitle });
    const opening = await waitFor(() => {
      const item = context.canvasElement.querySelector<HTMLElement>('[data-slot="post-reading-frame"]');
      if (!item) throw new Error('The discussion opening post has not loaded.');
      expect(score(item)).toBe('287');
      return item;
    });
    await expect(within(opening).getByText('Which translation would you read again?')).toBeVisible();
    await userEvent.click(within(opening).getByRole('button', { name: downvote }));
    await waitFor(() => expect(score(opening)).toBe('288'));
  },
};
