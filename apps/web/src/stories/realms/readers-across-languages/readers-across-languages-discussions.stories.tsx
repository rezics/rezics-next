import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  interfaceRealmId,
  interfaceDiscussionWatch,
  newestRealmDiscussions,
  participationAccountId,
  prepareRealmParticipationFixture,
} from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { threadLocation } from '../../../threads/thread-href';
import { PageStory, pageReady, type PageStoryContext } from '../../page';

const home = `/realms/${interfaceRealmId}`;
const path = `${home}/discussions`;
const fourth = newestRealmDiscussions[3]!;
let current: PageStoryContext | undefined;

function capture(context: PageStoryContext) {
  current = context;
  return () => {
    if (current === context) current = undefined;
  };
}

const meta = {
  title: 'Realms/Realm - Readers Across Languages/Discussions',
  id: 'realms-readers-across-languages-discussions',
  parameters: { layout: 'fullscreen' },
  render: () => <PageStory visitor="Signed Out" path={path} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Newest: Story = {
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const list = within(await canvas.findByRole('region', { name: m.rw_discover_all() }));
    await expect(list.getAllByRole('listitem')).toHaveLength(newestRealmDiscussions.length);
    const navigation = within(canvas.getByRole('navigation', { name: m.realm_view_navigation() }));
    await expect(navigation.getByRole('link', { name: m.realm_view_categories() })).toHaveAttribute(
      'href',
      `/${getLocale()}${home}?view=categories`,
    );
    await expect(list.getByRole('link', { name: fourth.title })).toHaveAttribute(
      'href',
      threadLocation(getLocale(), fourth, undefined, undefined, undefined, `/${getLocale()}${path}`),
    );
  },
};

function member(watchChoice?: typeof interfaceDiscussionWatch) {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={path}
      accountId={participationAccountId}
      prepareFixture={() => {
        const release = prepareStoryServerRequests();
        const leave = prepareRealmParticipationFixture(true, 'allowed', true, 'immediate', watchChoice);
        return () => {
          leave();
          release();
        };
      }}
    />
  );
}

export const Member: Story = {
  render: () => member(),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('link', { name: fourth.title })).toBeVisible();
    await expect(await canvas.findByRole('link', { name: m.board_start_thread() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/${getLocale()}/discussions/new/${interfaceRealmId}`),
    );
    await expect(await canvas.findByRole('button', { name: m.realm_follow_discussion_notifications() })).toBeEnabled();
  },
};

export const WatchingOneTopic: Story = {
  render: () => member(interfaceDiscussionWatch),
  play: async (context) => {
    await pageReady(context);
    const opener = await within(context.canvasElement).findByRole('button', {
      name: m.realm_follow_discussion_notifications(),
    });
    await userEvent.click(opener);
    const body = within(context.canvasElement.ownerDocument.body);
    await expect(
      await body.findByText(
        m.board_watch_choice_current({
          field: interfaceDiscussionWatch.fieldName,
          name: interfaceDiscussionWatch.name,
        }),
      ),
    ).toBeVisible();
    await expect(body.getByRole('button', { name: m.board_watch_replace_place() })).toBeEnabled();
  },
};

export const ContinueFromHome: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={home} onReady={capture} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const feed = within(await canvas.findByRole('region', { name: m.realm_board_recent() }));
    await expect(feed.queryByRole('link', { name: fourth.title })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: `${m.board_sort_label()} ${m.board_sort_new()}` }));
    await userEvent.click(
      await within(context.canvasElement.ownerDocument.body).findByRole('menuitem', { name: m.board_sort_oldest() }),
    );
    const opener = await canvas.findByRole('link', { name: fourth.title });
    await userEvent.click(opener);
    await expect(await canvas.findByRole('heading', { level: 1, name: fourth.title })).toBeVisible();
    current!.router.history.back();
    await waitFor(() => expect(canvas.getByRole('link', { name: fourth.title })).toHaveFocus());
    await userEvent.click(canvas.getByRole('button', { name: `${m.board_sort_label()} ${m.board_sort_oldest()}` }));
    await userEvent.click(
      await within(context.canvasElement.ownerDocument.body).findByRole('menuitem', { name: m.board_sort_hot() }),
    );
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: `${m.board_sort_label()} ${m.board_sort_hot()}` })).toBeVisible(),
    );
  },
};

export const SparseHot: Story = {
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={`${path}?sort=hot&cursor=sparse`} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.board_threads_page_empty())).toBeVisible();
    const next = canvas.getByRole('link', { name: m.threads_next_page() });
    await expect(next).toHaveAttribute('href', expect.stringContaining('?sort=hot&cursor=older'));
    await userEvent.click(next);
    await expect(await canvas.findByRole('list', { name: m.rw_discover_all() })).toBeVisible();
  },
};

export const ExpiredHot: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${path}?sort=hot&cursor=expired`} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const restart = await canvas.findByRole('link', { name: m.board_directory_restart() });
    await expect(restart).toHaveAttribute('href', `/${getLocale()}${path}?sort=hot`);
    await userEvent.click(restart);
    await expect(await canvas.findByRole('list', { name: m.rw_discover_all() })).toBeVisible();
  },
};

export const FindOpeningAndReturn: Story = {
  tags: ['interaction'],
  render: () => <PageStory visitor="Signed Out" path={path + '?sort=oldest'} onReady={capture} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const field = () => canvas.findByRole('searchbox', { name: m.board_discussion_search_label() });
    const title = 'Reading The Little Prince again as an adult';
    await userEvent.type(await field(), 'fox{Enter}');
    await waitFor(() => expect(current!.router.state.location.search).toMatchObject({ query: 'fox', sort: 'oldest' }));
    const match = await canvas.findByRole('link', { name: title });
    await expect(canvas.queryByRole('link', { name: fourth.title })).toBeNull();
    await userEvent.click(match);
    await expect(await canvas.findByRole('heading', { level: 1, name: title })).toBeVisible();
    current!.router.history.back();
    await waitFor(() => expect(canvas.getByRole('link', { name: title })).toHaveFocus());
    await expect(await field()).toHaveValue('fox');
    await userEvent.click(canvas.getByRole('button', { name: m.header_search_clear() }));
    await expect(await canvas.findByRole('link', { name: fourth.title })).toBeVisible();
  },
};
