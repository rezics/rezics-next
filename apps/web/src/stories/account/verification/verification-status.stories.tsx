import { hideExampleAgain, setFakeAgentClaims, setPublishedExample } from '../../../kernel/fake/verification';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { chooseSelectOptionByName } from '../../support/select-option';
import { accountId, selectVerificationStory, subjectId, viewport } from './fixtures';

const meta = {
  title: 'Account/Verification/Verification Status',
  id: 'pages-account-verification-status',
  parameters: { layout: 'fullscreen', viewport },
  beforeEach: () => selectVerificationStory('pending'),
  render: () => <PageStory visitor="Signed In" path={`/accounts/${accountId}/verification`} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Pending: Story = {
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.av_pending());
    await userEvent.click(view.getByRole('button', { name: m.av_withdraw() }));
    await userEvent.click(view.getByRole('button', { name: m.av_cancel() }));
    await expect(view.getByRole('button', { name: m.av_withdraw() })).toBeVisible();
  },
};
export const ApprovedAwaitingPublication: Story = {
  beforeEach: () => selectVerificationStory('approved'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.av_publication_pending());
    await expect(view.queryByRole('link', { name: m.av_applicant_settings() })).toBeNull();
    expect(view.queryByText(m.av_verified({ subject: 'Mira Okabe' }))).toBeNull();
  },
};
export const Verified: Story = {
  beforeEach: () => selectVerificationStory('verified'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(m.av_verified({ subject: 'Mira Okabe' }))).toBeVisible();
    const trigger = view.getByRole('combobox', { name: m.av_decision() });
    await userEvent.click(trigger);
    const popup = within(canvasElement.ownerDocument.body);
    await expect(await popup.findByRole('option', { name: m.av_revoke() })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  },
};
export const VerifiedRevocationJourney: Story = {
  tags: ['!dev'],
  beforeEach: () => selectVerificationStory('verified'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.av_verified({ subject: 'Mira Okabe' }));
    await chooseSelectOptionByName(view.getByRole('combobox', { name: m.av_decision() }), m.av_revoke());
    await userEvent.type(
      view.getByRole('textbox', { name: m.av_reason() }),
      'The account holder confirmed that representation has ended.',
    );
    await userEvent.click(view.getByRole('button', { name: m.av_revoke() }));
    await userEvent.click(view.getByRole('button', { name: m.av_confirm_button() }));
    await view.findByText(m.av_reversal_accepted());
  },
};
export const Rejected: Story = {
  beforeEach: () => selectVerificationStory('rejected'),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const target = await view.findByRole('link', { name: m.av_requested_subject() });
    await expect(target.getAttribute('href')).toContain(`/subjects/${subjectId}/`);
    await expect(view.getByText(shortenIdentifier(subjectId))).toBeVisible();
  },
};
export const Empty: Story = { beforeEach: () => selectVerificationStory('empty') };
export const Denied: Story = { beforeEach: () => selectVerificationStory('denied') };
export const Preparing: Story = { tags: ['!dev'], beforeEach: () => selectVerificationStory('preparing') };
export const Unavailable: Story = { tags: ['!dev'], beforeEach: () => selectVerificationStory('unavailable') };
export const Loading: Story = { tags: ['!dev'], beforeEach: () => selectVerificationStory('loading') };

const applicant = () => (
  <PageStory visitor="Signed In" accountId={accountId} path={`/accounts/${accountId}/verification`} />
);
export const Applicant: Story = {
  beforeEach: () => selectVerificationStory('applicant'),
  render: applicant,
};
export const SameNameDifferentEntry: Story = {
  beforeEach: () => selectVerificationStory('other-entry'),
  render: applicant,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.av_public_different());
    await expect(view.queryByText(m.av_publication_pending())).toBeNull();
  },
};
export const RetryProfile: Story = {
  beforeEach: () => selectVerificationStory('retry-profile'),
  render: applicant,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.av_public_unavailable());
    await expect(view.queryByText(m.av_publication_pending())).toBeNull();
  },
};

export const PenNames: Story = {
  beforeEach: () => {
    const reset = selectVerificationStory('applicant');
    setFakeAgentClaims(2);
    return () => {
      setFakeAgentClaims(0);
      reset();
    };
  },
  render: applicant,
};
export const ChangedLink: Story = {
  beforeEach: () => {
    const reset = selectVerificationStory('applicant');
    setFakeAgentClaims(1);
    return () => {
      setFakeAgentClaims(0);
      reset();
    };
  },
  render: applicant,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.agentclaim_links() }));
    await userEvent.click(await view.findByRole('button', { name: m.agentclaim_publish() }));
    const editor = (await view.findByText(m.agentclaim_publish_help())).closest('form')!;
    hideExampleAgain();
    await userEvent.click(within(editor).getByRole('button', { name: m.agentclaim_publish() }));
    await expect(await view.findByText(m.agentclaim_conflict())).toBeVisible();
    await expect(view.queryByText(m.agentclaim_publish_help())).toBeNull();
    await expect(view.queryByRole('button', { name: m.agentclaim_hide() })).toBeNull();
  },
};
export const LaterNamesake: Story = {
  beforeEach: () => {
    const reset = selectVerificationStory('applicant');
    setFakeAgentClaims(25);
    return () => {
      setFakeAgentClaims(0);
      reset();
    };
  },
  render: applicant,
};

export const PublicByline: Story = {
  beforeEach: () => {
    const reset = selectVerificationStory('applicant');
    setPublishedExample(accountId);
    return () => {
      setFakeAgentClaims(0);
      reset();
    };
  },
  render: () => <PageStory visitor="Signed Out" path="/@mira" />,
};
export const GovernanceLinks: Story = {
  beforeEach: () => {
    const reset = selectVerificationStory('verified');
    setFakeAgentClaims(2);
    return () => {
      setFakeAgentClaims(0);
      reset();
    };
  },
};
export const CatalogueClaim: Story = {
  parameters: { admitted: ['search', 'agent_verification'] },
  beforeEach: () => selectVerificationStory('applicant'),
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={accountId}
      path={`/accounts/${accountId}/verification?claimSubject=${subjectId}`}
    />
  ),
};

/** A writer arrives from Studio without a chosen entry. No public self merge is preselected. */
export const StudioRequest: Story = {
  parameters: { admitted: ['search', 'agent_verification'] },
  beforeEach: () => selectVerificationStory('applicant'),
  render: () => (
    <PageStory visitor="Signed In" accountId={accountId} path={`/accounts/${accountId}/verification?claim=pen_name`} />
  ),
};
