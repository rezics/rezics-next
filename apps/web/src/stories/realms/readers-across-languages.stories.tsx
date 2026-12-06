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
  await expect(await view.findByRole('heading', { level: 1, name: interfaceSpaceTitle })).toBeVisible();
  await expect(view.getByRole('heading', { level: 2, name: interfaceRealmTitle })).toBeVisible();
  await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  return view;
}

export const Home: Story = {
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    const feed = within(view.getByRole('region', { name: m.realm_board_recent() }));
    await expect(feed.getAllByRole('listitem')).toHaveLength(5);
    await expect(feed.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
    const row = feed.getByRole('heading', { name: interfaceThreadTitle }).closest('li')!;
    await expect(row.querySelector('[data-slot="vote-control"] output')?.textContent).toBe('288');
    await expect(row.querySelector('[data-slot="community-activity"]')?.textContent).toBe('4');
    await expect(row.querySelector('[data-slot="community-activity"]')).toHaveAttribute(
      'href',
      expect.stringContaining('#thread-posts-heading'),
    );
    await expect(feed.getByText('Which translation would you read again?')).toBeVisible();
    await expect(view.getByRole('complementary', { name: m.realm_view_about() })).toBeVisible();
    await expect(view.getByRole('link', { name: m.nav_home() })).toHaveAttribute('aria-current', 'page');
    await expect(view.queryByRole('link', { name: m.realm_view_settings() })).toBeNull();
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
    const signIn = `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}${spacePath}?view=categories`)}`;
    await expect(await view.findByRole('button', { name: m.realm_sign_in_to_join() })).toHaveAttribute('href', signIn);
    await expect(await view.findByRole('button', { name: m.search_space_sign_in() })).toHaveAttribute('href', signIn);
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
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={realmPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    const membership = within(view.getByRole('region', { name: m.realm_membership_label() }));
    await expect(await membership.findByText(m.realm_state_member())).toBeVisible();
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
