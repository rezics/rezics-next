import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareDiscussionFields } from '../../../kernel/fake/discussion-field-settings';
import { interfaceRealmId } from '../../../kernel/fake/realm-home-interface';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pageReady } from '../../page';

const path = `/realms/${interfaceRealmId}/manage?section=classification`;

function render(scenario: Parameters<typeof prepareDiscussionFields>[0]) {
  const prepareFixture = () => {
    const releaseRequests = prepareStoryServerRequests();
    const releaseFields = prepareDiscussionFields(scenario);
    return () => {
      releaseFields();
      releaseRequests();
    };
  };
  return () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={realmSettingsOwnerId}
      path={path}
      prepareFixture={prepareFixture}
    />
  );
}

const meta = {
  title: 'Realms/Realm - Readers Across Languages/Discussion classification',
  id: 'realms-readers-across-languages-discussion-fields',
  parameters: { layout: 'fullscreen', admitted: ['realm_discussion_classification'] },
  render: render('current'),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Fields: Story = {};
export const FirstField: Story = { render: render('empty') };
export const RequiredSubject: Story = {
  render: render('dependent'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await userEvent.click(await view.findByRole('button', { name: m.rfm_edit_named({ name: 'Section' }) }));
    await expect(await view.findByText(m.rfm_subject_fallback())).toBeVisible();
  },
};

export const AddLocalFallback: Story = {
  ...RequiredSubject,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await RequiredSubject.play!(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const click = async (name: string) => userEvent.click(await view.findByRole('button', { name }));
    await userEvent.type(view.getByLabelText(m.rfm_name()), 's');
    await click(m.rfm_done());
    await click(m.rfm_review());
    await expect(await view.findByText(m.rfm_subject_fallback())).toBeVisible();
    await expect(view.getByRole('button', { name: m.rfm_confirm() })).toBeEnabled();
    await click(m.rfm_back());
    await click(m.rfm_edit_named({ name: 'Sections' }));
    await click(m.rfm_add_option());
    await userEvent.type(await view.findByLabelText(m.rfm_local()), 'Other');
    await click(m.rfm_done());
    await expect(view.queryByText(m.rfm_subject_fallback())).toBeNull();
  },
};

export const Capacity: Story = { render: render('full') };
export const Conflict: Story = { render: render('conflict') };

export const UnavailableSubject: Story = {
  render: render('missing'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await userEvent.click(await view.findByRole('button', { name: m.rfm_edit_named({ name: 'Verified edition' }) }));
    await expect(await view.findByText(m.rfm_hidden_help())).toBeVisible();
    await expect(view.getByRole('button', { name: m.rfm_remove_named({ name: m.rfm_hidden() }) })).toBeVisible();
  },
};

export const ConfirmAfterInterruption: Story = {
  tags: ['interaction'],
  render: render('lost'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const click = async (name: string) => userEvent.click(await view.findByRole('button', { name }));
    await click(m.rfm_edit_named({ name: 'Section' }));
    await click(m.rfm_add_option());
    await userEvent.type(await view.findByLabelText(m.rfm_local()), 'Editor notes');
    await click(m.rfm_done());
    await click(m.rfm_done());
    await click(m.rfm_review());
    await expect(view.getByText('Editor notes')).toBeVisible();
    await click(m.rfm_confirm());
    await expect(await view.findByText(m.rfm_unknown())).toBeVisible();
    await click(m.realm_appearance_retry());
    await expect(await view.findByText(m.rfm_saved())).toBeVisible();
    await click(m.rfm_edit_named({ name: 'Section' }));
    await expect(await view.findByText('Editor notes')).toBeVisible();
  },
};
