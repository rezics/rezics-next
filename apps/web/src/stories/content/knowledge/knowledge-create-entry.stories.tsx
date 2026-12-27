import { bookEditions } from '../../../kernel/fixtures/book-showcase';
import { subjectViewHref } from '../../../subject/subject-href';
import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  knowledgeCreateAccount,
  knowledgeCreateAdmission,
  knowledgeCreateCalls,
  knowledgeCreateSubject as subject,
  prepareKnowledgeCreateFixture,
} from '../../../kernel/fake/knowledge-create-entry';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { browserPublicOrigin } from '../../../shell/origin';
import { PageStory } from '../../page';

const meta = {
  title: 'Content/Knowledge/Choose a Subject',
  id: 'pages-knowledge-create-entry',
  render: () => <PageStory visitor="Signed Out" path="/knowledge/new?destination=notebook" />,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The installed private-document entry, sign-in return to the selected Subject, and authoring with synthetic admission.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const ChooseSubject: Story = {
  play: async ({ canvas }) => {
    const main = within(await canvas.findByRole('main'));
    await expect(await main.findByRole('heading', { level: 1, name: m.knowledge_private_create_kind() })).toBeVisible();
    await expect(main.getByRole('button', { name: m.knowledge_private_choose_notebook() })).toBeDisabled();
  },
};

export const SignedOutHandoff: Story = {
  tags: ['!dev'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    const picker = await main.findByRole('combobox', { name: m.search_label() });
    const title = pickText(subject.labels, getLocale()).text;
    await userEvent.type(picker, title);
    const popup = within(
      await within(canvasElement.ownerDocument.body).findByRole('listbox', { name: m.search_label() }),
    );
    await userEvent.click(await popup.findByRole('option', { name: (name) => name.includes(title) }));
    const signIn = await main.findByRole('link', { name: m.knowledge_private_choose_notebook() });
    const href = new URL(signIn.getAttribute('href')!, window.location.origin);
    const returnTo = new URL(href.searchParams.get('return_to')!, window.location.origin);
    await expect(returnTo.pathname).toMatch(/\/knowledge\/new$/);
    await expect(returnTo.searchParams.get('subjectId')).toBe(subject.id);
  },
};

function prepareRoutedAuthoring(admitted: boolean, subjectId?: string) {
  return () => {
    const releaseRequests = prepareStoryServerRequests();
    const releaseFixture = prepareKnowledgeCreateFixture(admitted, subjectId);
    return () => {
      releaseFixture();
      releaseRequests();
    };
  };
}

const admittedAuthoring = prepareRoutedAuthoring(true);
const deniedAuthoring = prepareRoutedAuthoring(false);
const authoringPath = `/knowledge/new?subjectId=${subject.id}`;
const notebookTitle = 'Annotations on memory';
const noteTitle = 'The narrator remembers';
const noteText = 'A memory in the final letter changes how the opening scene reads.';

const hardback = bookEditions[2]!;
const editionAuthoring = prepareRoutedAuthoring(true, hardback.id);

export const CiteEditionCredit: Story = {
  parameters: { admitted: knowledgeCreateAdmission },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path={subjectViewHref({ id: hardback.id, label: hardback.labels.en! }, getLocale(), 'sources')}
      prepareFixture={editionAuthoring}
    />
  ),
};

export const CreateFromSubject: Story = {
  parameters: { admitted: knowledgeCreateAdmission },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path={authoringPath}
      prepareFixture={admittedAuthoring}
    />
  ),
};

export const FromConnect: Story = {
  parameters: {
    admitted: knowledgeCreateAdmission,
    docs: {
      description: {
        story:
          'Use the notebook link from an unlinked clip. Choose The Little Prince and create a notebook. Paste reviewed Markdown from Connect into the blank note. Compare two copies, select the later mark and save.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path="/knowledge/new?destination=notebook"
      prepareFixture={admittedAuthoring}
    />
  ),
};

export const ChooseMarkdownPage: Story = {
  ...CreateFromSubject,
  parameters: {
    admitted: knowledgeCreateAdmission,
    docs: {
      description: {
        story:
          'A notebook writer without memo access reviews two local pages with the same name and heading. Inspect the second page and compare its image and link with the original. Insert it, edit it, confirm the location and save.',
      },
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    const create = await waitFor(async () => {
      const button = main.getByRole('button', { name: m.knowledge_private_create_notebook() });
      await expect(button).toBeEnabled();
      return button;
    });
    await userEvent.click(create);
    await userEvent.click(await main.findByRole('button', { name: m.knowledge_page_import_open() }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    const input = await dialog.findByLabelText(m.notes_import_choose());
    const page = (text: string) =>
      new File(['# A day on the island\n\n' + text], 'chapter.md', { type: 'text/markdown' });
    await userEvent.upload(input, [
      page('Look for the old boathouse.'),
      page(
        'Choose the **evening ferry** home.\n\n## At the quay\n\n- Check the [timetable](../tickets.md).\n- Buy a ticket.\n\n![View of the pier](assets/pier.png)',
      ),
    ]);
    await expect(await dialog.findByRole('button', { name: /evening ferry/ })).toBeVisible();
    await expect(main.queryByRole('button', { name: m.knowledge_memo_insert_open() })).toBeNull();
    await expect(knowledgeCreateCalls()).toEqual(['create-notebook']);
  },
};

export const SignedInCreate: Story = {
  ...CreateFromSubject,
  play: async ({ canvas, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    // Admission can replace the preparing form. Use the fields owned by the admitted visit.
    const notebook = await waitFor(async () => {
      const field = main.getByRole('textbox', { name: m.knowledge_private_notebook_title() });
      await expect(field).toBeEnabled();
      return field;
    });
    const createNotebook = main.getByRole('button', { name: m.knowledge_private_create_notebook() });
    await expect(knowledgeCreateCalls()).toEqual([]);
    await userEvent.clear(notebook);
    await userEvent.type(notebook, notebookTitle);
    await userEvent.click(createNotebook);

    await expect(await main.findByText(m.knowledge_private_notebook_acknowledged())).toBeVisible();
    await expect(knowledgeCreateCalls()).toEqual(['create-notebook']);
    const note = await main.findByRole('textbox', { name: m.knowledge_private_document_title() });
    await userEvent.clear(note);
    await userEvent.type(note, noteTitle);
    const body = await main.findByRole('textbox', { name: m.knowledge_private_body() });
    await userEvent.type(body, noteText);
    const preview = main.getByText(m.knowledge_private_review());
    await userEvent.click(preview);
    const review = within(preview.closest('details')!);
    await expect(await review.findByText(noteText)).toBeVisible();
    const createDocument = main.getByRole('button', { name: m.knowledge_private_create_document() });
    await waitFor(() => expect(createDocument).toBeEnabled());
    await userEvent.click(createDocument);

    await expect(await main.findByRole('heading', { level: 1, name: noteTitle })).toBeVisible();
    await expect(await main.findByText(m.knowledge_private_current_head())).toBeVisible();
    await expect(await main.findByRole('article', { name: noteTitle })).toHaveTextContent(noteText);
    await expect(main.getByText(m.knowledge_collaboration_read_only())).toBeVisible();
    await expect(main.queryByText(m.knowledge_private_denied())).toBeNull();
    const calls = knowledgeCreateCalls()!;
    await expect(calls.filter((call) => call === 'create-notebook' || call === 'create-document')).toEqual([
      'create-notebook',
      'create-document',
    ]);
    await expect(calls.slice(2)).toEqual(expect.arrayContaining(['read-exact-head', 'read-lifecycle']));
  },
};

export const FromChapter: Story = {
  parameters: { admitted: knowledgeCreateAdmission },
  render: () => {
    const chapter = `/${getLocale()}/books/0192f3a0-6c1e-7b2a-9d4e-000000000101/read?view=chapter&release=0192f3a0-6c1e-7b2a-9d4e-000000000102&occurrence=0192f3a0-6c1e-7b2a-9d4e-000000000103&bodyPost=0192f3a0-6c1e-7b2a-9d4e-000000000104&bodyRevision=0192f3a0-6c1e-7b2a-9d4e-000000000105&bodySha256=${'a'.repeat(64)}`;
    return (
      <PageStory
        visitor="Signed In"
        accountId={knowledgeCreateAccount}
        credentialMode="session"
        path={`${authoringPath}&chapter=${encodeURIComponent(chapter)}`}
        prepareFixture={admittedAuthoring}
      />
    );
  },
  play: async ({ canvas, userEvent }) => {
    const main = within(await canvas.findByRole('main'));
    const create = await waitFor(async () => {
      const button = main.getByRole('button', { name: m.knowledge_private_create_notebook() });
      await expect(button).toBeEnabled();
      return button;
    });
    await userEvent.click(create);
    await userEvent.click(await main.findByRole('button', { name: m.knowledge_chapter_insert() }));
    await userEvent.click(main.getByText(m.knowledge_private_review()));
    const source = main.getByRole('link', { name: m.book_reader_return_chapter() });
    const preview = within(main.getByText(m.knowledge_private_review()).closest('details')!);
    await expect(preview.getByRole('link', { name: m.book_reader_open_chapter() })).toHaveAttribute(
      'href',
      new URL(source.getAttribute('href')!, browserPublicOrigin()).href,
    );
    await expect(knowledgeCreateCalls()).toEqual(['create-notebook']);
  },
};

export const CreateNotGranted: Story = {
  parameters: { admitted: [] },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path={authoringPath}
      prepareFixture={deniedAuthoring}
    />
  ),
  play: async ({ canvas }) => {
    const main = within(await canvas.findByRole('main'));
    await expect(await main.findByText(m.knowledge_private_denied())).toBeVisible();
    await expect(main.getByRole('button', { name: m.knowledge_private_create_notebook() })).toBeDisabled();
    await expect(main.queryByRole('button', { name: m.knowledge_private_create_document() })).toBeNull();
    await expect(knowledgeCreateCalls()).toEqual([]);
  },
};
