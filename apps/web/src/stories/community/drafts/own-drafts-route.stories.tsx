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
