import { visitedPageName } from '../../support/visited-page-name';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  ownDraftStoryBody,
  ownDraftStoryEntry,
  ownDraftStoryIds,
  prepareOwnDrafts,
} from '../../../kernel/fake/own-drafts';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, type PreparePageFixture } from '../../page';

const meta = {
  title: 'Community/Authoring/Server-saved Drafts',
  id: 'pages-community-own-drafts',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The ordinary private Drafts route with a synthetic account and constructed, owner-bound inventory and resume responses. Inspecting a draft reads its exact revision through the installed client.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const olderFixture = prepareOwnDrafts('older');
const inventoryFixture = prepareOwnDrafts('inventory');
const sameMinuteFixture = prepareOwnDrafts('same-minute');
const emptyFixture = prepareOwnDrafts('empty');
const recoveryFixture = prepareOwnDrafts('resume-retry');
const mismatchFixture = prepareOwnDrafts('viewer-mismatch');
const entry = ownDraftStoryEntry();

function DraftsPage({ prepareFixture }: { prepareFixture: PreparePageFixture }) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={ownDraftStoryIds.accountId}
      credentialMode="session"
      path="/drafts"
      prepareFixture={prepareFixture}
    />
  );
}

export const Inventory: Story = {
  render: () => <DraftsPage prepareFixture={inventoryFixture} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const list = await view.findByRole('list', { name: m.own_drafts_title() });
    await expect(view.getByText(m.rw_drafts_queue_hint())).toBeVisible();
    await expect(await view.findByRole('search', { name: m.rwdraftfind_label() })).toBeVisible();
    await expect(view.getByText(m.rwdraftfind_scope(), { exact: false })).toBeVisible();
    await expect(within(list).getByRole('button', { name: m.own_drafts_inspect() })).toHaveAccessibleDescription(
      entry.title!,
    );
    const studio = await within(list).findByRole('link', { name: m.own_drafts_open_studio() });
    await expect(studio).toHaveAccessibleDescription(entry.title!);
    await expect(studio).toHaveAttribute('href', `/${getLocale()}/studio?postId=${entry.id}`);
    await expect(view.queryByText(ownDraftStoryBody)).not.toBeInTheDocument();
  },
};

export const SameMinute: Story = {
  name: 'Same title and save time',
  render: () => <DraftsPage prepareFixture={sameMinuteFixture} />,
};

export const RefreshFilteredPage: Story = {
  tags: ['interaction'],
  render: () => <DraftsPage prepareFixture={olderFixture} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const search = { name: m.rwdraftfind_label() };
    await userEvent.click(await view.findByRole('button', { name: visitedPageName('next') }));
    await userEvent.type(await view.findByRole('searchbox', search), 'ritual Everyday{Enter}');
    await waitFor(() => expect(view.getByRole('button', { name: m.own_drafts_inspect() })).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await view.findByText(ownDraftStoryBody);
    await userEvent.click(view.getByRole('button', { name: m.own_drafts_return() }));
    await expect(view.getByRole('button', { name: m.own_drafts_inspect() })).toHaveFocus();

    view.getByRole('button', { name: m.own_drafts_refresh() }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(view.getByRole('heading', { name: m.own_drafts_title() })).toHaveFocus());
    await expect(view.getByRole('searchbox', search)).toHaveValue('ritual Everyday');
    await expect(view.getByRole('button', { name: visitedPageName('previous') })).toBeVisible();
    await expect(view.getByRole('link', { name: m.own_drafts_open_studio() })).toHaveAttribute(
      'href',
      `/${getLocale()}/studio?postId=${entry.id}&draftCursor=older`,
    );
    await expect(view.queryByText(ownDraftStoryBody)).not.toBeInTheDocument();
    await expect(view.getByRole('button', { name: m.own_drafts_restart_clear() })).toBeVisible();
  },
};

export const StudioRoundTrip: Story = {
  tags: ['interaction'],
  render: () => <DraftsPage prepareFixture={olderFixture} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: visitedPageName('next') }));
    const search = { name: m.rwdraftfind_label() };
    await userEvent.type(await view.findByRole('searchbox', search), 'ritual{Enter}');
    await waitFor(() => expect(view.getByRole('button', { name: m.own_drafts_inspect() })).toHaveFocus());
    const link = await view.findByRole('link', { name: m.own_drafts_open_studio() });
    link.focus();
    await userEvent.keyboard('{Enter}');
    const title = await view.findByRole('textbox', { name: m.studio_workspace_title() });
    await expect(title).toHaveValue(entry.title);
    const body = await view.findByRole('textbox', { name: m.studio_workspace_article_document() });
    await expect(body).toHaveTextContent(ownDraftStoryBody);
    canvasElement.ownerDocument.defaultView!.history.back();
    const list = await view.findByRole('list', { name: m.own_drafts_title() });
    const returned = await within(list).findByRole('link', { name: m.own_drafts_open_studio() });
    await expect(returned).toHaveAccessibleDescription(entry.title!);
    await waitFor(() => expect(returned).toHaveFocus());
    await expect(view.getByRole('searchbox', search)).toHaveValue('ritual');
    await expect(view.getByRole('button', { name: visitedPageName('previous') })).toBeVisible();
    await expect(view.queryByText(ownDraftStoryBody)).not.toBeInTheDocument();
  },
};

export const Empty: Story = {
  render: () => <DraftsPage prepareFixture={emptyFixture} />,
};

export const ResumeRecovery: Story = {
  tags: ['interaction'],
  render: () => <DraftsPage prepareFixture={recoveryFixture} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const inspect = await canvas.findByRole('button', { name: m.own_drafts_inspect() });
    await expect(canvas.getByRole('heading', { name: entry.title ?? m.own_drafts_no_title() })).toBeVisible();
    const search = { name: m.rwdraftfind_label() };
    await userEvent.type(canvas.getByRole('searchbox', search), 'ritual{Enter}');
    await waitFor(() => expect(inspect).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    const retry = await canvas.findByRole('button', { name: m.own_drafts_retry_selection() });
    await expect(canvas.getByText(m.own_drafts_read_failed())).toBeVisible();
    await expect(retry).toHaveAccessibleDescription(m.own_drafts_read_failed());
    await expect(retry).toHaveFocus();
    await expect(canvas.queryByText(ownDraftStoryBody)).not.toBeInTheDocument();

    await userEvent.keyboard('{Enter}');
    const body = within(await canvas.findByRole('article', { name: m.own_drafts_server_source() }));
    await expect(body.getByText(ownDraftStoryBody)).toBeVisible();
    await expect(canvas.getByRole('heading', { name: entry.title ?? m.own_drafts_no_title() })).toHaveFocus();
    await userEvent.click(canvas.getByRole('button', { name: m.own_drafts_return() }));
    await waitFor(() => expect(canvas.getByRole('button', { name: m.own_drafts_inspect() })).toHaveFocus());
    await expect(canvas.getByRole('searchbox', search)).toHaveValue('ritual');
    await expect(canvas.queryByText(ownDraftStoryBody)).not.toBeInTheDocument();
  },
};

export const ViewerMismatch: Story = {
  render: () => <DraftsPage prepareFixture={mismatchFixture} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.own_drafts_denied())).toBeVisible();
    await expect(canvas.queryByRole('searchbox', { name: m.rwdraftfind_label() })).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole('heading', { name: entry.title ?? m.own_drafts_no_title() }),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: m.own_drafts_inspect() })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('link', { name: m.own_drafts_open_studio() })).not.toBeInTheDocument();
    await expect(canvas.queryByText(ownDraftStoryBody)).not.toBeInTheDocument();
  },
};

export const ResumeAndKeepWriting: Story = {
  tags: ['interaction'],
  render: () => <DraftsPage prepareFixture={inventoryFixture} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const overlay = within(canvasElement.ownerDocument.body);
    await userEvent.click(await view.findByRole('button', { name: m.own_drafts_inspect() }));
    await userEvent.click(await view.findByRole('button', { name: m.own_drafts_use_server() }));
    const editor = await view.findByRole('textbox', { name: m.own_drafts_body_heading() });
    await expect(editor).toHaveTextContent(ownDraftStoryBody);
    await userEvent.click(editor);
    // user-event cannot apply End to a rich text editor with nested paragraph nodes.
    const selection = canvasElement.ownerDocument.getSelection()!;
    selection.selectAllChildren(within(editor).getByText(ownDraftStoryBody));
    selection.collapseToEnd();
    await userEvent.keyboard('{Enter}I found the earlier translation in a second-hand bookshop.');
    const inspect = view.getByRole('button', { name: m.thread_inspection_open() });
    await waitFor(() => expect(view.getByRole('button', { name: m.thread_edit_save() })).toBeEnabled());
    await userEvent.click(inspect);
    const dialog = await overlay.findByRole('dialog', { name: m.thread_inspection_open() });
    const reader = await within(dialog).findByRole('region', { name: m.thread_inspection_reader() });
    await expect(reader).toHaveTextContent(m.own_drafts_server_source());
    await expect(reader).toHaveTextContent(ownDraftStoryBody);
    await expect(reader).toHaveTextContent('earlier translation');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(editor).toHaveFocus());
    await expect(overlay.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    const back = view.getByRole('button', { name: m.own_drafts_return() });
    await userEvent.click(back);
    const exit = await overlay.findByRole('alertdialog', { name: m.thread_authoring_leave_title() });
    await userEvent.click(within(exit).getByRole('button', { name: m.thread_authoring_stay() }));
    await waitFor(() => expect(back).toHaveFocus());
    await expect(editor).toHaveTextContent('earlier translation');
    await expect(view.getByRole('button', { name: m.own_drafts_publish() })).toBeEnabled();
    await userEvent.click(back);
    await userEvent.click(await overlay.findByRole('button', { name: m.thread_authoring_leave() }));
    await waitFor(() => expect(view.getByRole('button', { name: m.own_drafts_inspect() })).toHaveFocus());
    await expect(view.queryByText(/earlier translation/)).not.toBeInTheDocument();
  },
};
