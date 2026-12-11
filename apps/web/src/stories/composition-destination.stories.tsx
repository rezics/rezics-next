import type { Meta } from '@storybook/react-vite';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { littlePrinceRealm } from '../kernel/fake/little-prince-readers';
import { communitySubject } from '../kernel/fake/subject-community';
import { m } from '../paraglide/messages.js';
import { writingIndexKey } from '../threads/local-writing-draft';
import { PageStory, newThreadReady } from './page';

const meta = {
  title: 'Community/Authoring/Composition Destination',
  id: 'pages-threads-composition-destination',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

export const Discussion = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={`/discussions/new/${littlePrinceRealm.realmId}`} />
  ),
  play: newThreadReady,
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
    await expect(
      view.getByText(m.thread_review_details_selected_subject({ title: communitySubject.label })),
    ).toBeVisible();
    await expect(view.queryByRole('button', { name: m.thread_poll_add() })).not.toBeInTheDocument();
    await expect(view.getByRole('button', { name: m.thread_write_send() })).toBeDisabled();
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
    const send = view.getByRole('button', { name: m.thread_write_send() });
    await waitFor(() => expect(send).toBeEnabled());
    await userEvent.click(view.getByRole('button', { name: m.thread_inspection_open() }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.thread_inspection_open(),
    });
    const reader = await within(dialog).findByRole('region', { name: m.thread_inspection_reader() });
    await expect(reader).toHaveTextContent(communitySubject.label);
    await expect(reader).toHaveTextContent(m.rating_population_source_global());
    await expect(reader).toHaveTextContent(question);
    await expect(reader).toHaveTextContent(detail);
    await userEvent.click(within(dialog).getByRole('button', { name: m.thread_inspection_return() }));
    await waitFor(() => expect(view.getByRole('textbox', { name: m.thread_new_body_label() })).toHaveFocus());
    await expect(title).toHaveValue(question);
    await expect(send).toBeEnabled();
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
    await userEvent.click(view.getByRole('button', { name: m.thread_poll_add() }));
    const question = view.getByLabelText(m.thread_poll_question());
    await userEvent.type(question, 'Which translation should we read together in January?');
    await expect(view.getByRole('button', { name: m.thread_write_send() })).toBeDisabled();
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
    const subject = canvasElement.querySelector('[data-slot="discussion-root-subject"]');
    await expect(subject).toHaveTextContent(communitySubject.label);
    await userEvent.type(title, 'What did you notice on your second reading?');
    const editor = await view.findByRole('textbox', { name: m.thread_new_body_label() });
    await userEvent.click(editor);
    await userEvent.keyboard('This time I paid more attention to the lamplighter.');
    const send = view.getByRole('button', { name: m.thread_write_send() });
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
