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
  parameters: { layout: 'fullscreen', admitted: ['realm.discussion_classifications', 'realm.discussion_fields_set'] },
  render: render('current'),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Fields: Story = {};
export const FirstField: Story = { render: render('empty') };
export const DiscussionStatus: Story = {
  render: render('status'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await userEvent.click(await view.findByRole('button', { name: m.rfm_edit_named({ name: 'Resolution' }) }));
    await expect(await view.findByRole('checkbox', { name: m.rfm_status() })).toBeChecked();
  },
};

export const StopStatusNotifications: Story = {
  ...DiscussionStatus,
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await DiscussionStatus.play!(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const click = async (name: string) => userEvent.click(await view.findByRole('button', { name }));
    await userEvent.click(view.getByRole('checkbox', { name: m.rfm_status() }));
    await click(m.rfm_done());
    await click(m.rfm_review());
    await expect(await view.findByText(m.rfm_status_off())).toBeVisible();
    await click(m.rfm_confirm());
    await expect(await view.findByText(m.rfm_saved())).toBeVisible();
    await click(m.rfm_edit_named({ name: 'Resolution' }));
    await expect(await view.findByRole('checkbox', { name: m.rfm_status() })).not.toBeChecked();
    await expect(view.getByRole('button', { name: m.rfm_edit_named({ name: 'Fixed' }) })).toBeVisible();
  },
};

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
export const Conflict: Story = {
  render: render('conflict'),
  async play(context) {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const click = async (name: string) => userEvent.click(await view.findByRole('button', { name }));
    await click(m.rfm_edit_named({ name: 'Section' }));
    await userEvent.type(view.getByLabelText(m.rfm_name()), 's');
    await click(m.rfm_done());
    await click(m.rfm_review());
    await click(m.rfm_confirm());
    await expect(await view.findByText('Reading section')).toBeVisible();
    await expect(view.queryByRole('button', { name: m.rfm_confirm() })).toBeNull();
    await userEvent.click(view.getByText(m.realm_appearance_draft()).closest('summary')!);
    await expect(view.getByText('Sections')).toBeVisible();
  },
};

export const RepairAfterWithdrawal: Story = {
  render: render('withdrawn'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const body = within(context.canvasElement.ownerDocument.body);
    const click = async (name: string) => userEvent.click(await view.findByRole('button', { name }));
    await click(m.rfm_edit_named({ name: 'Section' }));
    await userEvent.type(view.getByLabelText(m.rfm_name()), 's');
    await click(m.rfm_add_option());
    await userEvent.click(view.getByRole('combobox', { name: m.rfm_kind() }));
    await userEvent.click(await body.findByRole('option', { name: m.rfm_target() }));
    await userEvent.type(await view.findByLabelText(m.rfm_target()), 'The');
    await userEvent.click((await body.findAllByRole('option'))[0]!);
    await click(m.rfm_done());
    await click(m.rfm_done());
    await click(m.rfm_review());
    await click(m.rfm_confirm());
    await expect(await view.findByText(m.rfm_recovered())).toHaveFocus();
    await expect(view.getByRole('button', { name: m.rfm_edit_named({ name: 'Sections' }) })).toBeVisible();
    await expect(view.getByText(m.rfm_reselect_help())).toBeVisible();
    await expect(view.getByText(m.rfm_hidden_help())).toBeVisible();
    await expect(view.getByRole('button', { name: m.rfm_review() })).toBeDisabled();
  },
};

export const UnconfirmedAfterInterruption: Story = {
  tags: ['!dev', 'interaction'],
  render: render('unconfirmed'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const click = async (name: string) => userEvent.click(await view.findByRole('button', { name }));
    await click(m.rfm_edit_named({ name: 'Section' }));
    await userEvent.type(view.getByLabelText(m.rfm_name()), 's');
    await click(m.rfm_done());
    await click(m.rfm_review());
    await click(m.rfm_confirm());
    await click(m.realm_appearance_retry());
    await expect(await view.findByText(m.rfm_unconfirmed())).toBeVisible();
    const current = await view.findByRole('heading', { name: m.realm_appearance_current() });
    await expect(current).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_appearance_retry() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.rfm_confirm() })).toBeNull();
    await click(m.realm_appearance_discard());
    const body = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('button', { name: m.realm_appearance_discard() }));
    await expect(await view.findByRole('button', { name: m.rfm_edit_named({ name: 'Sections' }) })).toBeVisible();
    await expect(view.getByText(m.rfm_hidden_help())).toBeVisible();
  },
};

export const UnavailableSubject: Story = {
  render: render('missing'),
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    await userEvent.click(await view.findByRole('button', { name: m.rfm_edit_named({ name: 'Verified edition' }) }));
    await expect(await view.findByText(m.rfm_hidden_help())).toBeVisible();
    await expect(view.queryByText('French and English on facing pages.')).toBeNull();
    await expect(view.getByRole('button', { name: m.rfm_remove_named({ name: m.rfm_hidden() }) })).toBeVisible();
  },
};

export const DescriptionReview: Story = {
  play: async (context) => {
    await pageReady(context);
    const view = within(within(context.canvasElement).getByRole('main'));
    const click = async (name: string) => userEvent.click(await view.findByRole('button', { name }));
    const description = () => view.getByLabelText(m.rfm_description(), { exact: false });
    await click(m.rfm_edit_named({ name: 'Section' }));
    await click(m.rfm_edit_named({ name: 'Translation notes' }));
    await userEvent.clear(description());
    await click(m.rfm_done());
    await click(m.rfm_done());
    await click(m.rfm_edit_named({ name: 'Verified edition' }));
    const edition = view.getByText('French and English on facing pages.').closest('li')!;
    await userEvent.click(within(edition).getByText(m.rfm_edit()));
    await userEvent.clear(description());
    const note = 'Check for the French original on the left.';
    await userEvent.paste(note);
    await click(m.rfm_done());
    await click(m.rfm_done());
    await click(m.rfm_review());
    await expect(view.getByText(m.rfm_description_removed())).toBeVisible();
    await expect(view.getByText(note)).toBeVisible();
    await expect(view.queryByText(m.rfm_remove_warning())).toBeNull();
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
    await userEvent.type(await view.findByLabelText(m.rfm_local()), 'Book club');
    const input = view.getByLabelText(m.rfm_description(), { exact: false });
    // 64 code points in NFC. Whitespace, a supplementary character and a combining accent
    // all make the raw input longer than the final description.
    const note = '📚 Compare the English and French editions at our café on Sunday.';
    await userEvent.click(input);
    await userEvent.paste(note + '!');
    await expect(view.getByRole('button', { name: m.rfm_done() })).toBeDisabled();
    await userEvent.clear(input);
    await userEvent.paste(' ' + note.normalize('NFD') + ' ');
    await click(m.rfm_done());
    await click(m.rfm_done());
    await click(m.rfm_review());
    await expect(view.getByText(note)).toBeVisible();
    await click(m.rfm_confirm());
    await expect(await view.findByText(m.realm_appearance_matches())).toBeVisible();
    await expect(view.queryByText(m.rfm_saved())).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_appearance_retry() })).toBeNull();
    await click(m.rfm_edit_named({ name: 'Section' }));
    await expect(await view.findByText(note)).toBeVisible();
  },
};
