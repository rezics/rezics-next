import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import type { Role } from '../../../interactive/review/address';
import { InteractiveClient } from '../../../interactive/context';
import { prepareInteractiveOpening } from '../../../kernel/fake/thread-reading-page';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { interactiveExample, interactiveId, studioAccount } from './studio-interactive-fixture';

const meta = {
  title: 'Studio/Interactive posts',
  id: 'pages-studio-interactive',
  parameters: {
    layout: 'fullscreen',
    admitted: [
      ...defaultStoryAdmissions,
      'interactive_post.admission',
      'interactive_post.begin',
      'interactive_post.decide',
      'interactive_post.list',
      'interactive_post.inspect',
      'interactive_post.source',
      'interactive_post.withdraw',
    ],
    docs: {
      description: {
        component:
          'Private author and reviewer visits with local submissions. The source viewer verifies a real offline package. Decisions affect this visit only. The author can continue in the discussion editor. Renderer tickets and publication require live services.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Example({
  role = 'reviewer',
  index,
  mode,
}: {
  role?: Role;
  index?: number;
  mode?: Parameters<typeof interactiveExample>[0];
}) {
  const [call] = useState(() => interactiveExample(mode));
  const params = new URLSearchParams({ role });
  if (index) params.set('approvalId', interactiveId(index));
  return (
    <InteractiveClient.Provider value={call}>
      <PageStory
        path={'/studio/interactive?' + params}
        visitor="Signed In"
        accountId={studioAccount(mode)}
        {...(mode === 'rollback' ? { prepareFixture: prepareInteractiveOpening } : {})}
        credentialMode="session"
      />
    </InteractiveClient.Provider>
  );
}

export const Queue: Story = { render: () => <Example /> };
export const Review: Story = { render: () => <Example index={1} /> };
export const Mine: Story = { render: () => <Example role="author" /> };
export const Approved: Story = { render: () => <Example role="author" index={21} /> };
export const EarlierPublication: Story = {
  render: () => <Example role="author" index={24} mode="rollback" />,
};
export const Rejected: Story = { render: () => <Example role="author" index={22} /> };
export const Published: Story = { render: () => <Example index={18} /> };
export const AwaitingReview: Story = { render: () => <Example role="author" index={23} /> };
export const WithoutPreview: Story = {
  parameters: { admitted: ['interactive_post.decide', 'interactive_post.inspect', 'interactive_post.source'] },
  render: () => <Example index={1} />,
};
export const Inaccessible: Story = { render: () => <Example index={1} mode="denied" /> };
export const Closed: Story = { parameters: { admitted: [] }, render: () => <Example /> };

type Canvas = ReturnType<typeof within>;
async function press(page: Canvas, name: string) {
  await userEvent.click(await page.findByRole('button', { name }, { timeout: 10_000 }));
}

async function decide(page: Canvas, name: string, reason: string) {
  await press(page, name);
  const confirm = m.contribution_confirm() + ' · ' + name;
  await expect(page.getByRole('button', { name: confirm })).toBeDisabled();
  await userEvent.type(page.getByRole('textbox', { name: m.studio_interactive_reason() }), reason);
  await press(page, confirm);
}

export const MoreSubmissions: Story = {
  render: () => <Example />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByRole('link', { name: /^Night trains/ }, { timeout: 10_000 });
    const next = async (number: number) => {
      const name = [
        m.search_window_next(),
        m.library_window_number({ page: number }),
        m.studio_interactive_queue(),
      ].join(' · ');
      await userEvent.click((await page.findAllByRole('button', { name }))[0]!);
    };
    await next(2);
    await userEvent.click(await page.findByRole('link', { name: /^Sunrise on the outer islands/ }));
    await expect(await page.findByRole('heading', { name: 'Sunrise on the outer islands' })).toBeVisible();
    await userEvent.click(page.getByRole('link', { name: m.studio_interactive_queue() }));
    await expect(await page.findByRole('link', { name: /^Sunrise on the outer islands/ })).toHaveFocus();
  },
};

export const LostApproval: Story = {
  render: () => <Example index={1} mode="interrupted" />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByText(m.studio_interactive_files(), {}, { timeout: 10_000 }));
    await expect(await page.findByText(/<button id="crossing">/)).toBeVisible();
    await expect(page.queryByRole('button', { name: 'Eastern channel' })).toBeNull();
    await decide(page, m.av_approve(), 'Verified crossing times.');
    await expect(await page.findByText(m.studio_interactive_uncertain())).toBeVisible();
    await expect(page.getByDisplayValue('Verified crossing times.')).toBeVisible();
    await press(page, m.changes_retry());
    await expect(await page.findByText('Verified crossing times.')).toBeVisible();
    await expect(page.queryByRole('button', { name: m.av_approve() })).toBeNull();
  },
};

export const ChangedSelection: Story = {
  render: () => <Example index={1} mode="conflict" />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await decide(page, m.av_reject(), 'Please clarify the route.');
    await expect(await page.findByText(m.studio_interactive_stale())).toBeVisible();
    await expect(page.getByDisplayValue('Please clarify the route.')).toBeVisible();
    await expect(await page.findByText('Returned for corrections by another reviewer.')).toBeVisible();
  },
};

export const ExecutionControls: Story = {
  render: () => <Example index={18} />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await decide(page, m.studio_interactive_suspend(), 'Inspect updated delivery terms.');
    await expect(
      await page.findByText(m.studio_interactive_saved({ state: m.studio_interactive_suspended() })),
    ).toBeVisible();
    await expect(page.queryByRole('button', { name: m.interactive_player_preview() })).toBeNull();
    await decide(page, m.studio_interactive_restore(), 'Delivery terms checked.');
    await expect(await page.findByRole('button', { name: m.interactive_player_preview() })).toBeVisible();
  },
};

export const Withdraw: Story = {
  render: () => <Example role="author" index={21} />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const withdraw = m.studio_interactive_withdraw();
    await press(page, withdraw);
    await press(page, m.action_cancel());
    await press(page, withdraw);
    await press(page, m.contribution_confirm() + ' · ' + withdraw);
    await expect(
      await page.findByText(m.studio_interactive_saved({ state: m.creator_editions_withdrawn() })),
    ).toBeVisible();
    await expect(page.queryByRole('button', { name: m.publication_continue() })).toBeNull();
  },
};

export const PrepareEarlierVersion: Story = {
  render: () => <Example role="author" index={24} mode="rollback" />,
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await press(page, m.studio_interactive_rollback());
    const actions = await page.findAllByRole(
      'button',
      { name: (name) => name.startsWith(m.thread_content_more_actions()) },
      { timeout: 10_000 },
    );
    await userEvent.click(actions[0]!);
    await userEvent.click(await within(document.body).findByRole('menuitem', { name: m.thread_content_edit() }));
    await press(page, m.interactive_author_restore());
    await page.findByDisplayValue('Baobab seedlings in the dry season');
    await expect(await page.findByRole('button', { name: m.interactive_author_submit() })).toBeVisible();
    await expect(page.getByRole('button', { name: m.thread_edit_save() })).toBeDisabled();
  },
};
