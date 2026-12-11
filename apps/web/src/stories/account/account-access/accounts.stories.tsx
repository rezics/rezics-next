import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { human, selectManagementStory } from '../../../accounts/management/story-api';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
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
    await expect(await main.findByRole('link', { name: m.av_my_verification() })).toHaveAttribute(
      'href',
      `/${getLocale()}/accounts/${human.id}/verification`,
    );
    await expect(main.getByRole('link', { name: m.settings_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/settings#account`,
    );
    await expect(main.queryByRole('link', { name: m.av_review_title() })).toBeNull();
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
    await expect(view.getByRole('link', { name: m.av_my_verification() })).toBeVisible();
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
