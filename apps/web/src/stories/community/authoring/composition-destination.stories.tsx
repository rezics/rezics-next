import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { linkedModel } from '../../../kernel/fake/realm-discovery';
import { classificationHref } from '../../../community/realm-community/linked-subject-address';
import { prepareChangedDiscussionForm, prepareMissingSection } from '../../../kernel/fake/discussion-form';
import { realmSettingsOwnerId } from '../../../kernel/fake/realm-home-interface-settings';
import { comparingEditions } from '../../../kernel/fake/managed-classification';
import { managedHref } from '../../../community/realm-community/managed-address';
import type { Meta } from '@storybook/react-vite';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  interfaceRealmId,
  interfaceRealmTitle,
  participationAccountId,
} from '../../../kernel/fake/realm-home-interface';
import myRealms from '../../../kernel/recorded/my-realms.json';
import { communitySubject } from '../../../kernel/fake/subject-community';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { writingIndexKey } from '../../../threads/local-writing-draft';
import { PageStory, newThreadReady } from '../../page';

const meta = {
  title: 'Community/Authoring/Composition Destination',
  id: 'pages-threads-composition-destination',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

export const Discussion = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={`/discussions/new/${interfaceRealmId}`} />
  ),
  play: async (context: { canvasElement: HTMLElement }) => {
    await newThreadReady(context);
    const writer = within(within(context.canvasElement).getByRole('article'));
    const href = `/${getLocale()}/realms/${interfaceRealmId}`;
    await expect(writer.getByRole('link', { name: interfaceRealmTitle })).toHaveAttribute('href', href);
    await expect(writer.getByText(m.composition_destination_heading())).toBeVisible();
    const summary = (await writer.findByText(m.rfm_title(), { selector: 'summary span' })).closest('summary')!;
    await expect(summary).toBeVisible();
    await expect(summary).toHaveTextContent('Section');
    await expect(summary).toHaveTextContent(m.rfc_missing());
    await expect(writer.queryByRole('button', { name: m.composition_destination_inspect_rules() })).toBeNull();
    await expect(writer.getByRole('textbox', { name: m.thread_title_label() })).toBeEnabled();
    await expect(writer.getByRole('link', { name: m.nav_drafts() })).toHaveAttribute('href', `/${getLocale()}/drafts`);
  },
};

export const RealmRoundTrip = {
  tags: ['interaction'],
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={`/realms/${interfaceRealmId}`} />,
  play: async (context: { canvasElement: HTMLElement }) => {
    const view = within(context.canvasElement);
    const overlay = within(context.canvasElement.ownerDocument.body);
    const start = await view.findByText(m.board_start_thread(), { selector: 'a' });
    const home = `/${getLocale()}/realms/${interfaceRealmId}`;
    await expect(start).toHaveAttribute(
      'href',
      `/${getLocale()}/discussions/new/${interfaceRealmId}?returnTo=${encodeURIComponent(home)}`,
    );
    await userEvent.click(start);
    await Discussion.play(context);
    const writer = within(view.getByRole('article'));
    const title = writer.getByRole('textbox', { name: m.thread_title_label() });
    const question = 'Why does the fox ask for a regular meeting time?';
    await userEvent.type(title, question);
    const realm = writer.getByRole('link', { name: interfaceRealmTitle });
    realm.focus();
    await userEvent.keyboard('{Enter}');
    const prompt = await overlay.findByRole('alertdialog', { name: m.thread_authoring_leave_title() });
    await userEvent.click(within(prompt).getByRole('button', { name: m.thread_authoring_stay() }));
    await waitFor(() => expect(realm).toHaveFocus());
    await expect(title).toHaveValue(question);
    await userEvent.click(writer.getByRole('link', { name: interfaceRealmTitle }));
    const leave = await overlay.findByRole('alertdialog', { name: m.thread_authoring_leave_title() });
    await userEvent.click(within(leave).getByRole('button', { name: m.thread_authoring_leave() }));
    await expect(await view.findByRole('heading', { level: 1, name: interfaceRealmTitle })).toBeVisible();
    await expect(title).not.toBeInTheDocument();
  },
};

export const Review = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/subjects/${communitySubject.id}/publish/${PAGE_GLOBAL_CONTEXT}/review`}
    />
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const view = within(canvasElement);
    await view.findByRole('heading', { level: 1, name: m.thread_review_write() });
    await expect(view.getByRole('link', { name: communitySubject.label })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.thread_poll_add() })).not.toBeInTheDocument();
    const overlay = within(canvasElement.ownerDocument.body);
    const change = view.getByRole('button', { name: m.thread_review_change_place() });
    await userEvent.click(change);
    await waitFor(() => expect(overlay.getByRole('heading', { name: m.thread_review_choose_realm() })).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(change).toHaveFocus());
    await expect(change).toHaveAttribute('aria-expanded', 'false');
    const subject = view.getByRole('link', { name: communitySubject.label });
    const origin = subject.getAttribute('href')!;
    await userEvent.click(change);
    const realm = myRealms.items[0]!;
    await userEvent.click(await overlay.findByRole('button', { name: realm.name }));
    await waitFor(() => expect(view.getByRole('definition')).toHaveTextContent(realm.name));
    await expect(view.getByRole('link', { name: communitySubject.label })).toHaveAttribute('href', origin);
    await expect(view.getByRole('button', { name: m.thread_review_publish() })).toBeDisabled();
  },
};

export const QuestionPreview = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/subjects/${communitySubject.id}/publish/${PAGE_GLOBAL_CONTEXT}/question`}
    />
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const view = within(canvasElement);
    await view.findByRole('heading', { level: 1, name: m.thread_question_write() });
    const back = canvasElement.querySelector<HTMLAnchorElement>('[data-slot="thread-create-return"]')!;
    await expect(back.getAttribute('href')).toContain(communitySubject.id);
    await expect(back.hash).toBe('#subject-community-feed');
    const title = await view.findByRole('textbox', { name: m.thread_title_label() });
    const question = 'Why does the fox want the prince to arrive at the same hour?';
    const detail = 'The fox says he will start feeling happy an hour early. Is that what he means by a rite?';
    await userEvent.type(title, question);
    const editor = await view.findByRole('textbox', { name: m.thread_new_body_label() });
    await userEvent.click(editor);
    await userEvent.keyboard(detail);
    const send = view.getByRole('button', { name: m.own_drafts_publish() });
    await waitFor(() => expect(send).toBeEnabled());
    await userEvent.click(view.getByRole('button', { name: m.thread_inspection_open() }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.thread_inspection_open(),
    });
    const reader = await within(dialog).findByRole('region', { name: m.thread_inspection_reader() });
    await expect(reader).toHaveTextContent(communitySubject.label);
    await expect(reader).toHaveTextContent(m.subject_discussion_global());
    await expect(reader).toHaveTextContent(question);
    await expect(reader).toHaveTextContent(detail);
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_inspection_return() }));
    await waitFor(() => expect(view.getByRole('textbox', { name: m.thread_new_body_label() })).toHaveFocus());
    await expect(title).toHaveValue(question);
    await expect(send).toBeEnabled();
    await userEvent.click(view.getByRole('checkbox', { name: m.thread_new_private_option() }));
    await expect(view.getByRole('button', { name: m.thread_new_private_save() })).toBeEnabled();
    await userEvent.click(view.getByRole('button', { name: m.thread_inspection_open() }));
    const preview = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.thread_inspection_open(),
    });
    await expect(preview).toHaveTextContent(m.thread_new_private_save());
    await expect(preview).toHaveTextContent(communitySubject.label);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(editor).toHaveFocus());
  },
};

export const UnfinishedPoll = {
  tags: ['interaction'],
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={`/discussions/new/${PAGE_GLOBAL_CONTEXT}`} />
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await newThreadReady({ canvasElement });
    const view = within(canvasElement);
    const draft = view.getByRole('checkbox', { name: m.thread_new_private_option() });
    await userEvent.click(draft);
    await expect(view.getByRole('button', { name: m.thread_new_private_save() })).toBeDisabled();
    await expect(view.queryByRole('button', { name: m.own_drafts_publish() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.thread_poll_add() })).toBeNull();
    await userEvent.click(draft);
    await userEvent.click(view.getByRole('button', { name: m.thread_poll_add() }));
    await expect(view.queryByRole('checkbox', { name: m.thread_new_private_option() })).toBeNull();
    const question = view.getByLabelText(m.thread_poll_question());
    await userEvent.type(question, 'Which translation should we read together in January?');
    await expect(view.getByRole('button', { name: m.own_drafts_publish() })).toBeDisabled();
    const back = canvasElement.querySelector<HTMLAnchorElement>('[data-slot="thread-create-return"]')!;
    back.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog', {
      name: m.thread_authoring_leave_title(),
    });
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_authoring_stay() }));
    await waitFor(() => expect(back).toHaveFocus());
    await expect(question).toHaveValue('Which translation should we read together in January?');
    await userEvent.click(view.getByRole('button', { name: m.thread_poll_remove() }));
    const summary = view.getByText(m.thread_draft_heading(), { exact: false, selector: 'summary' });
    await userEvent.click(summary);
    await expect(view.getByText(m.rw_drafts_browser_scope())).toBeVisible();
    await expect(view.getByText(m.thread_draft_privacy())).toBeVisible();
  },
};

export const SubjectDiscussionStorageChange = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/subjects/${communitySubject.id}/publish/${PAGE_GLOBAL_CONTEXT}/discussion`}
    />
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await newThreadReady({ canvasElement });
    const view = within(canvasElement);
    const title = view.getByRole('textbox', { name: m.thread_title_label() });
    const subject = view.getByRole('link', { name: communitySubject.label });
    await expect(subject).toHaveTextContent(communitySubject.label);
    await userEvent.type(title, 'What did you notice on your second reading?');
    const editor = await view.findByRole('textbox', { name: m.thread_new_body_label() });
    await userEvent.click(editor);
    await userEvent.keyboard('This time I paid more attention to the lamplighter.');
    const send = view.getByRole('button', { name: m.own_drafts_publish() });
    await waitFor(() => expect(send).toBeEnabled());
    window.dispatchEvent(new StorageEvent('storage', { key: writingIndexKey }));
    const warning = await view.findByText(m.thread_draft_storage_error());
    await expect(send).toBeDisabled();
    await userEvent.click(
      within(warning.closest<HTMLElement>('[role="alert"]')!).getByRole('button', { name: m.thread_write_retry() }),
    );
    await waitFor(() => expect(send).toBeEnabled());
    await expect(editor).toHaveTextContent('lamplighter');
    await expect(title).toHaveValue('What did you notice on your second reading?');
  },
};

export const FilteredRealm = {
  render: () => {
    const returnTo = managedHref(`/${getLocale()}/realms/${interfaceRealmId}`, { filters: comparingEditions });
    return (
      <PageStory
        visitor="Signed In"
        credentialMode="session"
        path={`/discussions/new/${interfaceRealmId}?returnTo=${encodeURIComponent(returnTo)}`}
      />
    );
  },
  play: async (context: { canvasElement: HTMLElement }) => {
    await newThreadReady(context);
    const writer = within(context.canvasElement);
    const summary = (await writer.findByText(m.rfm_title(), { selector: 'summary span' })).closest('summary')!;
    await expect(summary).toBeVisible();
    await expect(summary).toHaveTextContent('Comparing editions');
    await expect(summary).not.toHaveTextContent(m.rfc_missing());
    await expect(summary.closest('details')).not.toHaveAttribute('open');
    await expect(writer.getByRole('link', { name: m.realm_view_classification() })).toHaveAttribute(
      'href',
      managedHref(`/${getLocale()}/realms/${interfaceRealmId}`, { filters: comparingEditions }),
    );
  },
};

export const EditFilteredRealm = {
  tags: ['interaction'],
  render: FilteredRealm.render,
  play: async (context: { canvasElement: HTMLElement }) => {
    await FilteredRealm.play(context);
    const writer = within(context.canvasElement);
    const summary = writer.getByText(m.rfm_title(), { selector: 'summary span' }).closest('summary')!;
    summary.focus();
    await expect(summary).toHaveFocus();
    await userEvent.click(summary);
    await expect(summary.closest('details')).toHaveAttribute('open');
    const option = await writer.findByRole('checkbox', { name: /Comparing editions/ });
    await expect(option).toBeChecked();
    await expect(writer.getByText('Compare passages, translations or printings side by side.')).toBeVisible();
    await expect(writer.getByRole('checkbox', { name: /Group reading/ })).toHaveAttribute('aria-disabled', 'true');
    await expect(writer.getByRole('checkbox', { name: /Featured/ })).toHaveAttribute('aria-disabled', 'true');
    const model = writer.getByRole('checkbox', { name: /NLLB-200/ });
    await expect(model).toHaveAttribute('aria-disabled', 'true');
    await expect(model).not.toHaveAccessibleName(/rezics:AIModel/);
    await userEvent.click(writer.getByRole('checkbox', { name: /Book club/ }));
    await expect(option).not.toBeChecked();
    await expect(writer.getByRole('checkbox', { name: /Group reading/ })).not.toHaveAttribute('aria-disabled', 'true');
    await expect(summary).toHaveTextContent('Book club');
    await userEvent.click(writer.getByRole('checkbox', { name: m.thread_new_private_option() }));
    await expect(summary).not.toBeInTheDocument();
    await expect(writer.queryByRole('checkbox', { name: /Comparing editions/ })).toBeNull();
    await expect(writer.getByRole('checkbox', { name: m.thread_new_private_option() })).toHaveAccessibleDescription(
      m.thread_new_private_help() + ' ' + m.thread_new_private_classification(),
    );
    await userEvent.click(writer.getByRole('checkbox', { name: m.thread_new_private_option() }));
    await expect(await writer.findByText('Book club', { selector: 'summary bdi' })).toBeVisible();
  },
};

const modelFilter = (home: string) => managedHref(home, { filters: comparingEditions, subjectId: linkedModel.id });
const linkName = (name: string) => name.includes(m.rfc_link_subject()) && name.includes(linkedModel.name);

export const ModelReference = {
  tags: ['interaction'],
  parameters: { admitted: ['realm.discussion_classifications', 'realm.discussion_search'] },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={participationAccountId}
      path={modelFilter('/realms/' + interfaceRealmId)}
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async (context: { canvasElement: HTMLElement }) => {
    const view = within(context.canvasElement);
    const home = modelFilter(`/${getLocale()}/realms/${interfaceRealmId}`);
    const start = await view.findByText(m.board_start_thread(), { selector: 'a' });
    await expect(start).toHaveAttribute(
      'href',
      `/${getLocale()}/discussions/new/${interfaceRealmId}?returnTo=${encodeURIComponent(home)}`,
    );
    await userEvent.click(start);
    await newThreadReady(context);
    await expect(view.getByRole('link', { name: m.realm_view_classification() })).toHaveAttribute('href', home);
    const link = await view.findByRole('checkbox', { name: linkName });
    await expect(link).not.toBeChecked();
    const summary = view.getByText(m.rfm_title(), { selector: 'summary span' }).closest('summary')!;
    await expect(summary).toHaveTextContent('Comparing editions');
    const subjects = view.getByRole('region', { name: m.thread_discussion_subjects() });
    await expect(subjects).not.toHaveTextContent(linkedModel.name);
    const title = view.getByRole('textbox', { name: m.thread_title_label() });
    await userEvent.type(title, 'How does NLLB-200 handle these editions?');
    await userEvent.click(link);
    await waitFor(() => expect(link).toBeChecked());
    await expect(subjects).toHaveTextContent(linkedModel.name);
    await userEvent.click(summary);
    const approval = view.getByRole('checkbox', { name: (name) => !linkName(name) && name.includes(linkedModel.name) });
    await expect(approval).not.toBeChecked();
    await expect(approval).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(summary);
    await userEvent.click(link);
    await expect(subjects).not.toHaveTextContent(linkedModel.name);
    link.focus();
    await userEvent.keyboard(' ');
    await waitFor(() => expect(link).toBeChecked());
    await expect(title).toHaveValue('How does NLLB-200 handle these editions?');
    await expect(summary).toHaveTextContent('Comparing editions');
  },
};

export const LinkedModelReference = {
  tags: ['interaction'],
  parameters: { admitted: ['realm_discussion_directory'] },
  render: () => {
    const home = classificationHref(`/${getLocale()}/realms/${interfaceRealmId}`, {
      subjectType: linkedModel.type,
      subjectId: linkedModel.id,
    });
    return (
      <PageStory
        visitor="Signed In"
        credentialMode="session"
        accountId={participationAccountId}
        path={`/discussions/new/${interfaceRealmId}?returnTo=${encodeURIComponent(home)}`}
        prepareFixture={prepareStoryServerRequests}
      />
    );
  },
  play: async (context: { canvasElement: HTMLElement }) => {
    await newThreadReady(context);
    const view = within(context.canvasElement);
    const link = await view.findByRole('checkbox', { name: linkName });
    await expect(link).not.toBeChecked();
    await userEvent.click(link);
    await waitFor(() => expect(link).toBeChecked());
    const draft = view.getByRole('checkbox', { name: m.thread_new_private_option() });
    await userEvent.click(draft);
    await expect(view.queryByRole('checkbox', { name: linkName })).toBeNull();
    await expect(view.getByRole('region', { name: m.thread_discussion_subjects() })).toHaveTextContent(
      linkedModel.name,
    );
    await userEvent.click(draft);
    await expect(await view.findByRole('checkbox', { name: linkName })).toBeChecked();
    const summary = view.getByText(m.rfm_title(), { selector: 'summary span' }).closest('summary')!;
    await expect(summary).toHaveTextContent(m.rfc_missing());
  },
};

function prepareFormChange() {
  const requests = prepareStoryServerRequests();
  const release = prepareChangedDiscussionForm();
  return () => {
    release();
    requests();
  };
}

export const ChangedDiscussionForm = {
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={`/discussions/new/${interfaceRealmId}`}
      prepareFixture={prepareFormChange}
    />
  ),
  play: async (context: { canvasElement: HTMLElement }) => {
    await newThreadReady(context);
    const writer = within(context.canvasElement);
    const title = writer.getByRole('textbox', { name: m.thread_title_label() });
    const editor = await writer.findByRole('textbox', { name: m.thread_new_body_label() });
    const send = writer.getByRole('button', { name: m.own_drafts_publish() });
    await userEvent.type(title, 'Comparing the French editions');
    await userEvent.click(editor);
    await userEvent.keyboard('Which translation do you prefer?');
    await waitFor(() => expect(send).toBeEnabled());
    await userEvent.click(send);
    const change = await writer.findByText(m.rfc_changed());
    await waitFor(() => expect(change).toHaveFocus());
    await expect(title).toHaveValue('Comparing the French editions');
    await expect(editor).toHaveTextContent('Which translation do you prefer?');
    await expect(send).toBeDisabled();
    await userEvent.click(writer.getByRole('checkbox', { name: /Comparing editions/ }));
    await expect(send).toBeDisabled();
    await userEvent.click(writer.getByRole('checkbox', { name: m.rfc_confirm() }));
    await expect(send).toBeEnabled();
    await userEvent.click(writer.getByRole('checkbox', { name: /Book club/ }));
    await expect(send).toBeDisabled();
  },
};

function missingSection(scenario: 'writer' | 'manager' | 'empty') {
  const prepareFixture = () => prepareMissingSection(scenario !== 'empty');
  return () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={scenario === 'writer' ? undefined : realmSettingsOwnerId}
      path={`/discussions/new/${interfaceRealmId}`}
      prepareFixture={prepareFixture}
    />
  );
}

async function openSection(context: { canvasElement: HTMLElement }) {
  await newThreadReady(context);
  const writer = within(context.canvasElement);
  const summary = (await writer.findByText(m.rfm_title(), { selector: 'summary span' })).closest('summary')!;
  await userEvent.click(summary);
  await waitFor(() => expect(writer.getByRole('button', { name: m.rfc_refresh() })).toBeVisible());
  return writer;
}

export const MissingSection = {
  render: missingSection('writer'),
  play: async (context: { canvasElement: HTMLElement }) => {
    const writer = await openSection(context);
    await expect(await writer.findByText(m.rfc_repair_field())).toBeVisible();
    await expect(writer.queryByText('Comparing editions')).toBeNull();
    await expect(writer.getByRole('checkbox', { name: /Editorial updates/ })).toHaveAttribute('aria-disabled', 'true');
  },
};

export const ManagerSection = {
  render: missingSection('manager'),
  play: async (context: { canvasElement: HTMLElement }) => {
    const writer = await openSection(context);
    const choice = writer.getByRole('checkbox', { name: /Editorial updates/ });
    await expect(writer.queryByText(m.rfc_repair_field())).toBeNull();
    await expect(writer.queryByText(m.rfc_repair_manager({ manage: m.rw_realm_manage() }))).toBeNull();
    await userEvent.click(choice);
    await expect(choice).toBeChecked();
  },
};

export const EmptySection = {
  render: missingSection('empty'),
  play: async (context: { canvasElement: HTMLElement }) => {
    const writer = await openSection(context);
    await expect(await writer.findByText(m.rfc_repair_manager({ manage: m.rw_realm_manage() }))).toBeVisible();
  },
};
