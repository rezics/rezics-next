import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  ownDraftStoryBody,
  ownDraftStoryEntry,
  ownDraftStoryIds,
  prepareOwnDrafts,
} from '../../../kernel/fake/own-drafts';
import { m } from '../../../paraglide/messages.js';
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

const inventoryFixture = prepareOwnDrafts('inventory');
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
    await expect(within(list).getByRole('button', { name: m.own_drafts_inspect() })).toHaveAccessibleDescription(
      entry.title!,
    );
    await expect(within(list).getByRole('link', { name: m.own_drafts_open_studio() })).toHaveAttribute(
      'href',
      expect.stringContaining(entry.id),
    );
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
    await userEvent.click(inspect);
    const retry = await canvas.findByRole('button', { name: m.own_drafts_retry_selection() });
    await expect(canvas.getByText(m.own_drafts_read_failed())).toBeVisible();
    await expect(canvas.queryByText(ownDraftStoryBody)).not.toBeInTheDocument();

    await userEvent.click(retry);
    const body = within(await canvas.findByRole('article', { name: m.own_drafts_server_source() }));
    await expect(body.getByText(ownDraftStoryBody)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.own_drafts_return() }));
    await waitFor(() => expect(canvas.getByRole('button', { name: m.own_drafts_inspect() })).toHaveFocus());
    await expect(canvas.queryByText(ownDraftStoryBody)).not.toBeInTheDocument();
  },
};

export const ViewerMismatch: Story = {
  render: () => <DraftsPage prepareFixture={mismatchFixture} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.own_drafts_denied())).toBeVisible();
    await expect(
      canvas.queryByRole('heading', { name: entry.title ?? m.own_drafts_no_title() }),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: m.own_drafts_inspect() })).not.toBeInTheDocument();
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
    await userEvent.keyboard('{End}{Enter}I found the earlier translation in a second-hand bookshop.');
    const inspect = view.getByRole('button', { name: m.thread_inspection_open() });
    await waitFor(() => expect(view.getByRole('button', { name: m.thread_edit_save() })).toBeEnabled());
    await userEvent.click(inspect);
    const dialog = await overlay.findByRole('dialog', { name: m.thread_inspection_open() });
    const reader = await within(dialog).findByRole('region', { name: m.thread_inspection_reader() });
    await expect(reader).toHaveTextContent(m.own_drafts_server_source());
    await expect(reader).toHaveTextContent('earlier translation');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(editor).toHaveFocus());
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
