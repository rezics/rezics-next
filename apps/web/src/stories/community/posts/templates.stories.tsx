import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import {
  changeJournalOnEdit,
  changeJournalOnUse,
  enableTemplateLibrary,
  journalId,
  prepareSparseGallery,
} from '../../../kernel/fake/templates';
import { PageStory } from '../../page';

const meta = {
  title: 'Community/Posts/Templates',
  parameters: { layout: 'fullscreen' },
  beforeEach: enableTemplateLibrary,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const page = (path: string) => <PageStory visitor="Signed In" credentialMode="session" path={path} />;
export const Gallery: Story = { render: () => page('/templates') };
export const FilteredPage: Story = {
  ...Gallery,
  beforeEach: prepareSparseGallery,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(await page.findByRole('link', { name: 'Reading journal' })).toBeVisible();
    await expect(page.queryByText(m.tpl_gallery_empty())).toBeNull();
  },
};
export const ReadingJournal: Story = { render: () => page('/templates/' + journalId + '?revision=3') };
export const WithdrawnVersion: Story = { render: () => page('/templates/' + journalId + '?revision=2') };

const note = 'The empty station reminded me of my first winter away from home.';

async function preparePost(canvasElement: HTMLElement) {
  const page = within(canvasElement);
  const answer = await page.findByRole('textbox', { name: /What stayed with you/ });
  await userEvent.type(answer, note);
  const start = await page.findByRole('button', { name: m.tpl_post_new() });
  await waitFor(() => expect(start).toBeEnabled());
  await userEvent.click(start);
  const dialog = within(
    await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.tpl_gallery_title() }),
  );
  await expect(await dialog.findByText(note)).toBeVisible();
  return dialog;
}

export const WriteFromGallery: Story = {
  ...Gallery,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('link', { name: 'Reading journal' }));
    const dialog = await preparePost(canvasElement);
    await userEvent.click(dialog.getByRole('button', { name: m.tpl_post_edit_answers() }));
    const answer = await dialog.findByRole('textbox', { name: /What stayed with you/ });
    await expect(answer).toHaveFocus();
    await userEvent.type(answer, ' I still remember the snow.');
    await userEvent.keyboard('{Escape}');
    const prompt = within(await within(canvasElement.ownerDocument.body).findByRole('alertdialog'));
    await userEvent.click(prompt.getByRole('button', { name: m.thread_authoring_stay() }));
    const insert = dialog.getByRole('button', { name: m.tpl_post_insert() });
    await waitFor(() => expect(insert).toBeEnabled());
    await userEvent.click(insert);
    await waitFor(() =>
      expect(canvasElement.querySelector('.ProseMirror')).toHaveTextContent(note + ' I still remember the snow.'),
    );
    await userEvent.type(page.getByRole('textbox', { name: m.thread_title_label() }), 'Returning to the station');
  },
};

export const ChangedWhileWriting: Story = {
  ...ReadingJournal,
  beforeEach: changeJournalOnUse,
  play: async ({ canvasElement }) => {
    const dialog = await preparePost(canvasElement);
    const insert = dialog.getByRole('button', { name: m.tpl_post_insert() });
    await waitFor(() => expect(insert).toBeEnabled());
    await userEvent.click(insert);
    const start = await dialog.findByRole('button', { name: m.tpl_post_fresh({ revision: 4 }) });
    await expect(start).toBeVisible();
    await expect(dialog.getByText(note)).toBeVisible();
    await expect(canvasElement.querySelector('.ProseMirror')).not.toHaveTextContent(note);
  },
};

export const ChangedWhileEditing: Story = {
  ...ReadingJournal,
  beforeEach: changeJournalOnEdit,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_collection_edit() }));
    const title = await canvas.findByDisplayValue('Reading journal');
    await userEvent.type(title, ' · East');
    const save = await canvas.findByRole('button', { name: m.studio_workspace_save() });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await expect(await canvas.findByRole('button', { name: m.tpl_gallery_save_after({ revision: 4 }) })).toBeEnabled();
    await expect(title).toHaveValue('Reading journal · East');
  },
};
