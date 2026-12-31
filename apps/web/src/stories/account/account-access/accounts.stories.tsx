import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { human, selectManagementStory } from '../../../accounts/management/story-api';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { directoryLinkName } from '../managed-accounts/support';
import { selectVerificationStory, viewport } from '../verification/fixtures';

function directory(mode: Parameters<typeof selectManagementStory>[0], reviewer = false) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={human.id}
      path="/accounts"
      prepareFixture={() => {
        selectManagementStory(mode);
        const release = selectVerificationStory(reviewer ? 'pending' : 'denied');
        return () => {
          release();
          selectManagementStory('populated');
        };
      }}
    />
  );
}

const meta = {
  title: 'Account/Account Access/Accounts',
  id: 'pages-account-accounts',
  parameters: { layout: 'fullscreen', viewport, admitted: ['organizations', 'agent_verification'] },
  render: () => directory('populated'),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const SignedIn: Story = {
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'));
    await expect(await main.findByRole('link', { name: m.agentclaim_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/accounts/${human.id}/verification`,
    );
    await expect(main.getByRole('link', { name: m.settings_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/settings#account`,
    );
    await expect(main.queryByRole('link', { name: m.av_review_title() })).toBeNull();
    const identity = main.getByRole('region', { name: m.managed_your_account() });
    const personal = within(identity);
    await expect(personal.getByRole('heading', { level: 2, name: m.managed_your_account() })).toBeVisible();
    await expect(personal.getByRole('link', { name: directoryLinkName(human) })).toHaveAttribute(
      'href',
      `/${getLocale()}/accounts/${human.id}`,
    );
    const profile = personal.getByRole('link', { name: `${m.acctdirectory_profile()} · @${human.handle}` });
    await expect(profile).toHaveAttribute('href', `/${getLocale()}/@${human.handle}`);
    const organizations = main.getByRole('region', { name: m.managed_organizations_title() });
    const directory = identity.closest('article')!;
    expect(directory.scrollWidth).toBeLessThanOrEqual(directory.clientWidth + 1);
    await expect(within(identity).getByRole('link', { name: m.settings_heading() })).toBeVisible();
    await expect(main.getByRole('button', { name: m.managed_refresh() })).toBeVisible();
    if (directory.clientWidth < 480) {
      expect(organizations.getBoundingClientRect().top).toBeGreaterThanOrEqual(identity.getBoundingClientRect().bottom);
    } else if (directory.clientWidth > 960) {
      expect(Math.abs(organizations.getBoundingClientRect().top - identity.getBoundingClientRect().top)).toBeLessThan(
        2,
      );
    }
  },
};
export const Reviewer: Story = {
  render: () => directory('populated', true),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('link', { name: m.av_review_title() })).toHaveAttribute(
      'href',
      `/${getLocale()}/review/account-verifications`,
    );
    await expect(view.getByRole('link', { name: m.agentclaim_title() })).toBeVisible();
  },
};
export const ReviewRoundTrip: Story = {
  tags: ['interaction', '!dev'],
  render: () => directory('populated', true),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const reviewerLink = async () => {
      const identity = await view.findByRole('region', { name: m.managed_your_account() });
      return within(identity).findByRole('link', { name: m.av_review_title() });
    };
    const entry = await reviewerLink();
    await userEvent.click(entry);
    await view.findByRole('heading', { name: m.av_review_title() });
    const evidence = await view.findByText(m.av_evidence());
    await userEvent.click(evidence);
    const decision = await view.findByRole('combobox', { name: m.av_decision() });
    const main = within(await view.findByRole('main'));
    const back = main.getByRole('link', { name: m.av_accounts() });
    await expect(back).toHaveAttribute('href', `/${getLocale()}/accounts`);
    for (const target of [
      evidence,
      decision,
      back,
      view.getByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 2 })) }),
    ]) {
      expect(target.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
    await userEvent.click(back);
    await view.findByRole('link', { name: m.agentclaim_title() });
    await expect(await reviewerLink()).toBeVisible();
  },
};
export const Loading: Story = {
  render: () => directory('loading'),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('region', { name: m.route_loading_page() })).toBeVisible();
  },
};
export const Denied: Story = {
  render: () => directory('denied'),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.managed_denied_title())).toBeVisible();
  },
};
export const Unavailable: Story = {
  render: () => directory('unavailable'),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.managed_unavailable_title())).toBeVisible();
  },
};
