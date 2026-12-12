import { prepareStoryServerRequests } from '../../../.storybook/react-start';
import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  interfaceRealmId,
  interfaceRealmAddress,
  interfaceRealmTitle,
  interfaceThreadTitle,
  interfaceWork,
  newestRealmDiscussions,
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
          'A fictional Realm with illustrative discussions and a recorded Subject. Explore the catalogue or open a discussion and follow its Realm link home.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = { canvasElement: HTMLElement };

const realmPath = `/realms/${interfaceRealmId}`;
const realmAddressPath = `/realms/by-address/${interfaceRealmAddress}`;

function workName() {
  return pickText(interfaceWork.labels, getLocale(), 'en').text;
}

async function realmHome(context: Canvas) {
  await pageReady(context);
  const main = within(context.canvasElement).getByRole('main');
  const view = within(main);
  await expect(await view.findByRole('heading', { level: 1, name: interfaceRealmTitle })).toBeVisible();
  await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  const identity = view.getByRole('region', { name: interfaceRealmTitle });
  await expect(
    identity.querySelector('[data-slot="community-banner-image"], [data-slot="board-banner-fallback"]'),
  ).toBeNull();
  await expect(main.querySelectorAll('[data-slot="community-members"]')).toHaveLength(1);
  return view;
}

async function dismissMenu(menu: HTMLElement, opener: () => HTMLElement) {
  if (menu.getAttribute('role') === 'dialog') {
    const done = menu.querySelector<HTMLButtonElement>('[data-slot="drawer-close"]');
    if (!done) throw new Error('The actions sheet has no close button.');
    // The shared sheet ignores the opening tap through the next two frames.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await userEvent.click(done);
  } else {
    await userEvent.keyboard('{Escape}');
  }
  await waitFor(() => {
    expect(menu).not.toBeInTheDocument();
    expect(opener()).toHaveFocus();
  });
}

export const Home: Story = {
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    const header = within(view.getByRole('region', { name: interfaceRealmTitle }));
    const base = `/${getLocale()}${realmAddressPath}`;
    await expect(header.getByRole('link', { name: m.realm_view_about() })).toHaveAttribute(
      'href',
      `${base}?view=about`,
    );
    await expect(await header.findByRole('button', { name: m.board_start_thread() })).toBeVisible();
    const discussionLinks = within(view.getByRole('navigation', { name: m.realm_view_navigation() }));
    await expect(discussionLinks.getByRole('link', { name: m.realm_view_categories() })).toHaveAttribute(
      'href',
      `${base}?view=categories`,
    );
    await expect(discussionLinks.getByRole('link', { name: m.realm_view_tags() })).toHaveAttribute(
      'href',
      `${base}?view=tags`,
    );
    await expect(discussionLinks.queryByRole('link', { name: m.realm_view_polls() })).toBeNull();
    await expect(discussionLinks.queryByRole('link', { name: m.realm_view_catalogue() })).toBeNull();
    const reading = within(view.getByRole('navigation', { name: m.rw_realm_public_reading() }));
    await expect(reading.getByRole('link', { name: m.realm_view_catalogue() })).toHaveAttribute(
      'href',
      `${base}?view=catalogue`,
    );
    await expect(reading.getByRole('link', { name: m.realm_view_publications() })).toHaveAttribute(
      'href',
      `${base}?view=publications`,
    );
    const work = reading.getByRole('link', { name: workName() });
    await expect(work).toHaveAttribute('href', expect.stringContaining(interfaceWork.id));
    const handoff = new URL(work.getAttribute('href')!, document.baseURI);
    await expect(handoff.searchParams.get('realm')).toBe(interfaceRealmId);
    await expect(handoff.searchParams.get('via')).toBe(base);
    await expect(header.queryByRole('link', { name: m.rw_realm_manage() })).toBeNull();
    const identity = view.getByRole('region', { name: interfaceRealmTitle });
    const first = view.getByRole('heading', { name: interfaceThreadTitle });
    // Keep the first topic within the opening reading area in the phone and desktop catalogue.
    if (getLocale() === 'en' && window.innerWidth >= 390) {
      const top = identity.getBoundingClientRect().top;
      await expect(first.getBoundingClientRect().top - top).toBeLessThan(window.innerWidth >= 1280 ? 260 : 340);
    }
    const more = () => header.getByRole('button', { name: m.report_more() });
    await waitFor(() => expect(more()).toBeEnabled());
    await userEvent.click(more());
    const portal = within(context.canvasElement.ownerDocument.body);
    const menu = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
      ? await portal.findByRole('dialog', { name: m.report_more() })
      : await portal.findByRole('menu');
    const items = within(menu);
    const actions = items
      .getAllByRole(menu.getAttribute('role') === 'menu' ? 'menuitem' : 'button')
      .filter((item) => item.querySelector('[data-slot="menu-entry-label"]'));
    await waitFor(() => expect(actions.find((item) => item.textContent?.trim() === m.report_copy())).toBeVisible());
    await expect(actions.at(-1)).toHaveTextContent(m.report_realm_title());
    await expect(items.queryByText(m.report_space_title(), { exact: true })).toBeNull();
    await expect(actions.at(-1)?.querySelector('[data-slot="menu-entry-icon"]')).toBeVisible();
    await dismissMenu(menu, more);
    const feed = within(view.getByRole('region', { name: m.realm_board_recent() }));
    await expect(feed.getByRole('list')).toHaveAttribute('data-feed-has-next', 'true');
    await expect(feed.getAllByRole('listitem')).toHaveLength(3);
    await expect(feed.queryByRole('link', { name: newestRealmDiscussions[3]!.title })).toBeNull();
    await expect(feed.getByRole('link', { name: m.rw_discover_all() })).toHaveAttribute(
      'href',
      `/${getLocale()}${realmPath}/discussions`,
    );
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
    await expect(view.queryByRole('link', { name: m.nav_home() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.realm_view_settings() })).toBeNull();
    await expect(view.queryByText(m.realm_follow_label(), { exact: true })).toBeNull();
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
    const signIn = `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}${realmAddressPath}`)}`;
    await expect(dialog.getByRole('link', { name: m.account_sign_in() })).toHaveAttribute('href', signIn);
    await expect(dialog.getByRole('link', { name: m.account_action_create_account() })).toHaveAttribute(
      'href',
      `${signIn}&screen=signup`,
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(join).toHaveFocus());
  },
};

export const Categories: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}?view=categories`} />,
  play: async (context) => {
    const view = await realmHome(context);
    await expect(view.getByRole('link', { name: interfaceRealmTitle })).toHaveAttribute(
      'href',
      `/${getLocale()}${realmAddressPath}`,
    );
    await expect(await view.findByRole('button', { name: m.board_start_thread() })).toBeVisible();
    await expect(view.getByRole('button', { name: m.rw_realm_public_reading() })).toBeVisible();
    const categories = within(await view.findByRole('region', { name: m.character_person_characters() }));
    const character = await categories.findByRole('link', { name: 'The fox' });
    await expect(character).toHaveAttribute('href', expect.stringContaining('/discussion'));
    const latest = within(view.getByRole('region', { name: m.rw_discover_latest() }));
    await expect(latest.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
    await expect(latest.getByRole('link', { name: m.rw_discover_all() })).toHaveAttribute(
      'href',
      `/${getLocale()}${realmPath}/discussions`,
    );
    await expect(categories.queryByRole('link', { name: interfaceThreadTitle })).toBeNull();
    await expect(view.queryByRole('region', { name: m.realm_published_heading() })).toBeNull();
    await expect(view.getByRole('link', { name: m.realm_view_categories() })).toHaveAttribute('aria-current', 'page');
    await expect(await view.findByRole('button', { name: m.realm_join() })).toBeVisible();
  },
};

export const BrowseFromHome: Story = {
  name: 'Categories to publications and back to discussions',
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={realmAddressPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    await userEvent.click(view.getByRole('link', { name: m.realm_view_categories() }));
    await expect(await view.findByRole('link', { name: 'The fox' })).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.rw_realm_public_reading() }));
    const portal = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(await portal.findByRole('link', { name: m.realm_view_publications() }));
    const shelf = within(await view.findByRole('region', { name: m.realm_published_heading() }));
    await expect(shelf.getByRole('link', { name: workName() })).toBeVisible();
    await expect(view.getByRole('button', { name: m.board_threads_heading() })).toBeVisible();
    await userEvent.click(view.getByRole('link', { name: interfaceRealmTitle }));
    await expect(await view.findByRole('region', { name: m.realm_board_recent() })).toBeVisible();
    await expect(view.queryByRole('region', { name: m.realm_published_heading() })).toBeNull();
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
    const details = await view.findByRole('region', { name: m.realm_view_about() });
    await expect(details.querySelector('[data-slot="community-banner-image"]')).toBeVisible();
    const about = within(details);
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
    await expect(await view.findByRole('link', { name: m.board_start_thread() })).toHaveAttribute(
      'href',
      `/${getLocale()}/discussions/new/${interfaceRealmId}`,
    );
    const bell = await view.findByRole('button', { name: m.realm_follow_notifications() });
    const portal = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(bell);
    await userEvent.click(await portal.findByText(m.realm_follow_discussion_notifications(), { exact: true }));
    const notifications = within(
      await portal.findByRole('dialog', { name: m.realm_follow_discussion_notifications() }),
    );
    await userEvent.click(await notifications.findByRole('button', { name: m.board_watch_start() }));
    await expect(await notifications.findByRole('button', { name: m.board_watch_stop() })).toBeEnabled();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(view.getByRole('button', { name: m.realm_follow_notifications() })).toHaveFocus());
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
    const header = within(view.getByRole('region', { name: interfaceRealmTitle }));
    const more = () => header.findByRole('button', { name: m.report_more() });
    const join = () => view.getByRole('button', { name: m.realm_join() });
    await view.findByRole('button', { name: m.realm_join() });
    const bellName = m.realm_follow_notifications();
    await expect(view.queryByRole('button', { name: bellName })).toBeNull();
    await userEvent.click(await more());
    await userEvent.click(await portal.findByText(m.library_follow(), { exact: true }));
    const bell = await view.findByRole('button', { name: bellName });
    await expect(join()).toBeVisible();
    const otherActions = header.queryByRole('button', { name: m.report_more() });
    if (otherActions) {
      await userEvent.click(otherActions);
      const menu = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
        ? await portal.findByRole('dialog', { name: m.report_more() })
        : await portal.findByRole('menu');
      await expect(within(menu).queryByText(m.library_follow_unfollow(), { exact: true })).toBeNull();
      await dismissMenu(menu, () => header.getByRole('button', { name: m.report_more() }));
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
    await expect(await view.findByRole('button', { name: m.realm_follow_notifications() })).toBeVisible();
  },
};

export const DiscussionVisit: Story = {
  name: 'Home to discussion and back',
  tags: ['!dev'],
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const view = await realmHome(context);
    await userEvent.click(view.getByRole('link', { name: interfaceThreadTitle }));
    await expect(await canvas.findByRole('heading', { level: 1, name: interfaceThreadTitle })).toBeVisible();
    const opening = context.canvasElement.querySelector('[data-block-id="translation-question"]');
    await expect(opening).toHaveTextContent('Which translation would you read again?');

    const publication = within(canvas.getByRole('navigation', { name: m.board_context_label() }));
    await userEvent.click(publication.getByRole('link', { name: interfaceRealmTitle }));
    const restored = await realmHome(context);
    await expect(restored.getByRole('region', { name: m.realm_board_recent() })).toBeVisible();
  },
};

export const DiscussionVotes: Story = {
  name: 'Vote from Realm Home and discussion',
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

    const canvas = within(context.canvasElement);
    await userEvent.click(within(realmRow).getByRole('link', { name: interfaceThreadTitle }));
    await canvas.findByRole('heading', { level: 1, name: interfaceThreadTitle });
    const opening = await waitFor(() => {
      const item = context.canvasElement.querySelector<HTMLElement>('[data-slot="post-reading-frame"]');
      if (!item) throw new Error('The discussion opening post has not loaded.');
      expect(score(item)).toBe('289');
      return item;
    });
    const downvoteOpening = async () => {
      const button = await within(opening).findByRole('button', { name: downvote });
      await waitFor(() => expect(button).toBeEnabled());
      await userEvent.click(button);
    };
    await downvoteOpening();
    await waitFor(() => expect(score(opening)).toBe('287'));
    await downvoteOpening();
    await waitFor(() => expect(score(opening)).toBe('288'));
  },
};
