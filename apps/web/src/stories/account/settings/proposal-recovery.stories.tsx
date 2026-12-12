import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  proposalRecoveryAccount,
  proposalRecoveryFixture,
  withdrawnProposal,
} from '../../../kernel/fake/proposal-recovery';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

const meta = {
  title: 'Account/Settings/Proposal Recovery',
  id: 'pages-account-settings-proposal-recovery',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The normal Account Settings route with a synthetic account and withdrawn catalogue proposal.',
      },
    },
  },
  loaders: [() => ({ fixture: proposalRecoveryFixture() })],
  render: (_, { loaded }) => (
    <PageStory
      visitor="Signed In"
      accountId={proposalRecoveryAccount}
      path="/settings?reading-state=default#account"
      prepareFixture={(loaded.fixture as ReturnType<typeof proposalRecoveryFixture>).install}
    />
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function recoveryRegion(canvasElement: HTMLElement) {
  const main = within(await within(canvasElement).findByRole('main'));
  return within(await main.findByRole('region', { name: m.proposal_recovery_title() }));
}

async function confirmRestoration(canvasElement: HTMLElement) {
  const recovery = await recoveryRegion(canvasElement);
  await userEvent.click(recovery.getByRole('button', { name: m.proposal_recovery_find() }));
  await expect(await recovery.findByText(withdrawnProposal.subjectLabel)).toBeVisible();
  await userEvent.click(recovery.getByRole('button', { name: m.proposal_recovery_review() }));
  const restore = await recovery.findByRole('button', { name: m.contribution_restore() });
  await expect(recovery.getByRole('heading', { name: withdrawnProposal.subjectLabel })).toHaveFocus();
  await expect(recovery.queryByRole('link')).toBeNull();
  await userEvent.click(restore);
  const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog', {
    name: m.contribution_restore(),
  });
  await userEvent.click(within(dialog).getByRole('button', { name: m.contribution_confirm() }));
  return recovery;
}

export const Ready: Story = {
  name: 'Find withdrawn proposals',
  play: async ({ canvasElement, loaded }) => {
    const fixture = loaded.fixture as ReturnType<typeof proposalRecoveryFixture>;
    const recovery = await recoveryRegion(canvasElement);
    await expect(fixture.listSessions).toHaveLength(0);
    await userEvent.click(recovery.getByRole('button', { name: m.proposal_recovery_find() }));
    await expect(await recovery.findByText(withdrawnProposal.subjectLabel)).toBeVisible();
    await expect(recovery.getByText(withdrawnProposal.property)).toBeVisible();
    await expect(recovery.getByText(withdrawnProposal.candidate)).toBeVisible();
    await expect(recovery.getByRole('button', { name: m.proposal_recovery_review() })).toBeEnabled();
    await expect(fixture.listSessions).toEqual([null]);
    await expect(fixture.restoreAttempts).toHaveLength(0);
  },
};

export const Restore: Story = {
  name: 'Restore a withdrawn proposal',
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, loaded }) => {
    const fixture = loaded.fixture as ReturnType<typeof proposalRecoveryFixture>;
    const recovery = await confirmRestoration(canvasElement);
    await expect(await recovery.findByText(m.contribution_restored())).toBeVisible();
    await expect(recovery.getByText(m.contribution_unselected())).toBeVisible();
    const subject = subjectHref({ id: withdrawnProposal.subject, label: withdrawnProposal.subjectLabel }, getLocale());
    const query = new URLSearchParams({
      reviewProperty: withdrawnProposal.property,
      candidate: withdrawnProposal.candidate,
    });
    await expect(await recovery.findByRole('link', { name: m.correction_review() })).toHaveAttribute(
      'href',
      `${subject.href}/edit?${query}`,
    );
    await expect(recovery.getByRole('link', { name: m.rwproposalback_subject() })).toHaveAttribute('href', subject.href);
    await expect(recovery.queryByText(m.proposal_recovery_deadline())).toBeNull();
    await expect(fixture.restoreAttempts).toHaveLength(1);
    await userEvent.click(recovery.getByRole('button', { name: m.proposal_recovery_close() }));
    await expect(await recovery.findByText(m.proposal_recovery_empty())).toBeVisible();
    await expect(fixture.listSessions).toHaveLength(2);
    await expect(fixture.listSessions[1]).toBeTruthy();
  },
};

export const RetryRestore: Story = {
  name: 'Retry restoration after a lost response',
  tags: ['!dev', 'interaction'],
  loaders: [() => ({ fixture: proposalRecoveryFixture(true) })],
  play: async ({ canvasElement, loaded }) => {
    const fixture = loaded.fixture as ReturnType<typeof proposalRecoveryFixture>;
    const recovery = await confirmRestoration(canvasElement);
    await expect(await recovery.findByRole('alert')).toHaveTextContent(m.contribution_unavailable());
    await expect(recovery.queryByRole('link')).toBeNull();
    await expect(recovery.getByRole('button', { name: m.proposal_recovery_close() })).toBeDisabled();
    const [key] = fixture.restoreAttempts;
    await expect(key).toBeTruthy();
    await userEvent.click(recovery.getByRole('button', { name: m.contribution_retry() }));
    await expect(await recovery.findByText(m.contribution_restored())).toBeVisible();
    await expect(await recovery.findByRole('link', { name: m.correction_review() })).toBeVisible();
    await expect(fixture.restoreAttempts).toEqual([key, key]);
  },
};
