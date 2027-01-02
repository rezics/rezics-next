import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { managedHref } from '../../../community/realm-community/managed-address';
import { prepareDiscussionFields } from '../../../kernel/fake/discussion-field-settings';
import { comparingEditions, prepareManagedDiscussions } from '../../../kernel/fake/managed-classification';
import {
  interfaceRealmDiscussionThreads,
  interfaceRealmId,
  participationAccountId,
  prepareProtectedClub,
  withdrawClubAccess,
} from '../../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import { m } from '../../../paraglide/messages.js';
import { PageStory, newThreadReady, pageReady } from '../../page';

const home = '/realms/' + interfaceRealmId;
const selection = managedHref(home, { filters: comparingEditions });

function render(path: string, manager = false) {
  function prepareFixture() {
    const requests = prepareStoryServerRequests();
    const club = prepareProtectedClub();
    const release = manager ? prepareDiscussionFields('current') : prepareManagedDiscussions('current');
    return () => {
      release();
      club();
      requests();
    };
  }
  return () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={manager ? realmSettingsOwnerId : participationAccountId}
      path={path}
      prepareFixture={prepareFixture}
    />
  );
}

const meta = {
  title: 'Realms/Realm - Readers Across Languages/Protected book club',
  id: 'realms-readers-across-languages-protected-club',
  parameters: { layout: 'fullscreen', admitted: ['realm.discussion_subjects', 'realm.discussion_classifications'] },
  render: render(home),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Member: Story = {
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('link', { name: m.realm_view_classification() }, { timeout: 8000 });
  },
};
export const ComparingEditions: Story = {
  render: render(selection),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole(
      'link',
      { name: interfaceRealmDiscussionThreads[0]!.title! },
      { timeout: 8000 },
    );
  },
};
export const PostingOnly: Story = {
  parameters: { admitted: ['realm_discussion_directory'] },
  render: render('/discussions/new/' + interfaceRealmId),
  play: async (context) => {
    await newThreadReady(context);
    await within(context.canvasElement).findByText(
      m.rfc_missing(),
      { exact: false, selector: 'summary span' },
      { timeout: 8000 },
    );
  },
};
export const Manager: Story = {
  parameters: { admitted: ['realm.discussion_classifications', 'realm.discussion_fields_set'] },
  render: render(home + '/manage?section=classification', true),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('button', { name: m.rfm_add_field() }, { timeout: 8000 });
  },
};
export const PrivateDirectoryClosed: Story = {
  parameters: { admitted: ['realm_discussion_directory'] },
  render: render(selection),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.rcm_denied(), {}, { timeout: 8000 });
  },
};

// The operation remains open. Only this account's access to the Realm changes.
export const AccessWithdrawn: Story = {
  tags: ['interaction', '!dev'],
  render: render(selection),
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    const title = interfaceRealmDiscussionThreads[0]!.title!;
    const start = () => view.getByRole('link', { name: m.board_start_thread() }).getAttribute('href');
    await expect(await view.findByRole('link', { name: title })).toBeVisible();
    await expect(start()).toContain(comparingEditions);
    withdrawClubAccess();
    window.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(view.getByText(m.rcm_denied())).toBeVisible());
    await expect(view.queryByRole('link', { name: title })).toBeNull();
    await expect(view.queryByText('Comparing editions')).toBeNull();
    await expect(start()).not.toContain(comparingEditions);
  },
};

export const WriterReturns: Story = {
  ...PostingOnly,
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await newThreadReady(context);
    const view = within(context.canvasElement);
    const summary = (await view.findByText(m.rfm_title(), { selector: 'summary span' })).closest('summary')!;
    await userEvent.click(summary);
    const choice = await view.findByRole('checkbox', { name: /Comparing editions/ });
    await userEvent.click(choice);
    choice.focus();
    window.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(choice).not.toBeInTheDocument());
    const current = await view.findByRole('checkbox', { name: /Comparing editions/ });
    await expect(current).toBeChecked();
    await expect(current).toHaveFocus();
  },
};
export const WriterAccessWithdrawn: Story = {
  ...PostingOnly,
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await newThreadReady(context);
    const view = within(context.canvasElement);
    const summary = (await view.findByText(m.rfm_title(), { selector: 'summary span' })).closest('summary')!;
    await userEvent.click(summary);
    const choice = await view.findByRole('checkbox', { name: /Comparing editions/ });
    await userEvent.click(choice);
    await expect(choice).toBeChecked();
    withdrawClubAccess();
    window.dispatchEvent(new Event('visibilitychange'));
    await expect(await view.findByText(m.board_start_unavailable())).toBeVisible();
    await expect(view.queryByText('Comparing editions')).toBeNull();
  },
};

export const ManagerAccessWithdrawn: Story = {
  ...Manager,
  tags: ['interaction', '!dev'],
  play: async (context) => {
    await pageReady(context);
    const view = within(context.canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.rfm_add_field() }));
    const draft = await view.findByLabelText(m.rfm_name(), { exact: false });
    await userEvent.type(draft, 'Club reading list');
    withdrawClubAccess();
    window.dispatchEvent(new Event('visibilitychange'));
    await expect(await view.findByText(m.access_denied())).toBeVisible();
    await expect(draft).not.toBeInTheDocument();
    await expect(view.queryByText('Reading group')).toBeNull();
  },
};
