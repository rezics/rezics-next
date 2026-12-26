import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  proposalRecoveryAccount,
  proposalRecoveryFixture,
  withdrawnProposal,
} from '../../../kernel/fake/proposal-recovery';
import { prepareRoutedReadingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { m } from '../../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

const directory = '/my/withdrawn-proposals';
const account = '/settings#account';
const catalogue = '/catalogue';
type Fixture = ReturnType<typeof proposalRecoveryFixture>;

function load(path = directory, scenario: Parameters<typeof proposalRecoveryFixture>[0] = 'ready') {
  return () => {
    const fixture = proposalRecoveryFixture(scenario);
    function prepare() {
      const releaseRequests = prepareStoryServerRequests();
      const releasePreferences = path === account ? prepareRoutedReadingFixture(proposalRecoveryAccount) : undefined;
      const releaseDirectory = fixture.install();
      return () => {
        releaseDirectory();
        releasePreferences?.();
        releaseRequests();
      };
    }
    return { path, fixture, prepare };
  };
}

const meta = {
  title: 'Catalogue/Contributions/Withdrawn Proposals',
  id: 'pages-account-settings-proposal-recovery',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'A signed-in author visits their private directory and reviews a withdrawn catalogue proposal.',
      },
    },
  },
  loaders: [load()],
  render: (_, { loaded }) => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={proposalRecoveryAccount}
      path={loaded.path}
      prepareFixture={loaded.prepare}
    />
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function recoveryRegion(canvasElement: HTMLElement) {
  const main = within(await within(canvasElement).findByRole('main'));
  const name = m.proposal_recovery_title();
  await expect(await main.findByRole('heading', { level: 1, name })).toBeVisible();
  const region = await main.findByRole('region', { name });
  await expect(main.getAllByRole('heading', { name })).toHaveLength(1);
  await expect(main.getByRole('link', { name: m.rwmyrecovery_back() })).toHaveAttribute(
    'href',
    localizeHref(catalogue),
  );
  await expect(main.getByRole('link', { name: m.settings_account_heading() })).toHaveAttribute(
    'href',
    localizeHref(account),
  );
  await expect(main.queryByRole('button', { name: m.proposal_recovery_find() })).toBeNull();
  return within(region);
}

async function firstWindow(canvasElement: HTMLElement, fixture: Fixture) {
  const recovery = await recoveryRegion(canvasElement);
  await expect(await recovery.findByText(withdrawnProposal.subjectLabel)).toBeVisible();
  await expect(fixture.listSessions).toEqual([null]);
  await expect(fixture.restoreAttempts).toHaveLength(0);
  return recovery;
}

async function confirmRestoration(canvasElement: HTMLElement, fixture: Fixture) {
  const recovery = await firstWindow(canvasElement, fixture);
  await userEvent.click(recovery.getByRole('button', { name: m.proposal_recovery_review() }));
  const restore = await recovery.findByRole('button', { name: m.contribution_restore() });
  await expect(recovery.getByRole('heading', { name: withdrawnProposal.subjectLabel })).toHaveFocus();
  await expect(recovery.queryByRole('link')).toBeNull();
  await userEvent.click(restore);
  const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog', {
    name: m.contribution_restore(),
  });
  await expect(fixture.restoreAttempts).toHaveLength(0);
  await expect(dialog).toHaveTextContent(withdrawnProposal.subjectLabel);
  await expect(dialog).toHaveTextContent(m.changes_description());
  await expect(dialog).toHaveTextContent(shortenIdentifier(withdrawnProposal.candidate));
  await userEvent.click(within(dialog).getByRole('button', { name: m.contribution_confirm() }));
  return recovery;
}

export const Ready: Story = {
  name: 'Withdrawn proposals',
  play: async ({ canvasElement, loaded }) => {
    const recovery = await firstWindow(canvasElement, loaded.fixture as Fixture);
    await expect(recovery.queryByText(withdrawnProposal.subject)).toBeNull();
    await expect(recovery.getByText(m.changes_description())).toBeVisible();
    await expect(recovery.getByText(shortenIdentifier(withdrawnProposal.candidate))).toBeVisible();
    await expect(recovery.getByRole('button', { name: m.proposal_recovery_review() })).toBeEnabled();
    const main = within(canvasElement).getByRole('main');
    await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  },
};

export const FromSettings: Story = {
  tags: ['!dev', 'interaction'],
  loaders: [load(account)],
  play: async ({ canvasElement, loaded }) => {
    const fixture = loaded.fixture as Fixture;
    const canvas = within(canvasElement);
    async function accountEntry() {
      const section = await canvas.findByRole('region', { name: m.settings_account_heading() });
      return within(section).findByRole('link', { name: m.proposal_recovery_find() });
    }
    const entry = await accountEntry();
    await expect(entry).toHaveAttribute('href', localizeHref(directory));
    await expect(canvas.queryByRole('region', { name: m.proposal_recovery_title() })).toBeNull();
    entry.focus();
    await expect(entry).toHaveFocus();
    await expect(fixture.listSessions).toHaveLength(0);
    await userEvent.keyboard('{Enter}');
    await firstWindow(canvasElement, fixture);
    const main = within(canvas.getByRole('main'));
    await userEvent.click(main.getByRole('link', { name: m.settings_account_heading() }));
    await expect(await accountEntry()).toBeVisible();
    await expect(canvas.queryByText(shortenIdentifier(withdrawnProposal.candidate))).toBeNull();
    await expect(fixture.listSessions).toEqual([null]);
    await expect(fixture.restoreAttempts).toHaveLength(0);
  },
};

export const FromEncyclopedia: Story = {
  tags: ['!dev', 'interaction'],
  loaders: [load(catalogue)],
  play: async ({ canvasElement, loaded }) => {
    const fixture = loaded.fixture as Fixture;
    const canvas = within(canvasElement);
    const main = within(await canvas.findByRole('main'));
    const contribute = await main.findByRole('navigation', { name: m.contribute_title() });
    const entry = await within(contribute).findByRole('link', { name: m.proposal_recovery_find() });
    await expect(entry).toHaveAttribute('href', localizeHref(directory));
    await expect(fixture.listSessions).toHaveLength(0);
    await userEvent.click(entry);
    await firstWindow(canvasElement, fixture);
    await userEvent.click(within(canvas.getByRole('main')).getByRole('link', { name: m.rwmyrecovery_back() }));
    await expect(await canvas.findByRole('heading', { level: 1, name: m.wikidesk_title() })).toBeVisible();
    await expect(canvas.queryByText(shortenIdentifier(withdrawnProposal.candidate))).toBeNull();
    await expect(fixture.listSessions).toEqual([null]);
    await expect(fixture.restoreAttempts).toHaveLength(0);
  },
};

export const Denied: Story = {
  loaders: [load(directory, 'denied')],
  play: async ({ canvasElement, loaded }) => {
    const fixture = loaded.fixture as Fixture;
    const recovery = await recoveryRegion(canvasElement);
    await expect(await recovery.findByText(m.proposal_recovery_denied())).toBeVisible();
    await expect(recovery.queryByRole('button', { name: m.proposal_recovery_review() })).toBeNull();
    await expect(recovery.queryByRole('button', { name: m.contribution_restore() })).toBeNull();
    await expect(within(canvasElement).queryByText(withdrawnProposal.subjectLabel)).toBeNull();
    await expect(within(canvasElement).queryByText(shortenIdentifier(withdrawnProposal.candidate))).toBeNull();
    await expect(fixture.listSessions).toEqual([null]);
    await expect(fixture.restoreAttempts).toHaveLength(0);
  },
};

export const Restore: Story = {
  name: 'Restore a withdrawn proposal',
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement, loaded }) => {
    const fixture = loaded.fixture as Fixture;
    const recovery = await confirmRestoration(canvasElement, fixture);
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
    await expect(recovery.getByRole('link', { name: m.rwproposalback_subject() })).toHaveAttribute(
      'href',
      subject.href,
    );
    await expect(recovery.queryByText(m.proposal_recovery_deadline())).toBeNull();
    await expect(fixture.restoreAttempts).toHaveLength(1);
    await userEvent.click(recovery.getByRole('button', { name: m.proposal_recovery_close() }));
    await expect(await recovery.findByText(m.proposal_recovery_empty())).toBeVisible();
    await expect(fixture.listSessions).toHaveLength(2);
    await expect(fixture.listSessions[1]).toBeTruthy();
  },
};

export const LostResponse: Story = {
  name: 'Restoration awaiting confirmation',
  loaders: [load(directory, 'lost-response')],
  play: async ({ canvasElement, loaded }) => {
    await confirmRestoration(canvasElement, loaded.fixture as Fixture);
  },
};

export const RetryRestore: Story = {
  name: 'Retry restoration after a lost response',
  tags: ['!dev', 'interaction'],
  loaders: [load(directory, 'lost-response')],
  play: async ({ canvasElement, loaded }) => {
    const fixture = loaded.fixture as Fixture;
    const recovery = await confirmRestoration(canvasElement, fixture);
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
