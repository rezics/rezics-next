import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { workbenchCopy } from '../../../studio/workbench-copy';
import { StudioWorkbenchReview } from './studio-workbench-review';

const meta = {
  title: 'Studio/Editor/Workbench interactions',
  id: 'walks-studio-workbench',
  tags: ['interaction'],
  component: StudioWorkbenchReview,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof StudioWorkbenchReview>;
export default meta;
type Story = StoryObj<typeof meta>;

async function openNavigation(canvasElement: HTMLElement) {
  const page = within(canvasElement.ownerDocument.body);
  const trigger = page.queryByRole('button', {
    name: `${m.studio_book_outline_heading()} · The coast between tides`,
  }) ?? page.queryByRole('button', { name: m.shell_open_navigation() });
  if (trigger && trigger.getAttribute('aria-expanded') !== 'true') await userEvent.click(trigger);
}

export const DirtySwitchKeepsWorkingText: Story = {
  args: { profile: 'book', scenario: 'dirty' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = await canvas.findByRole('textbox', { name: m.studio_workspace_title() });
    await openNavigation(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    let outline = page.getByRole('region', { name: m.studio_book_outline_label() });
    await userEvent.click(within(outline).getByRole('button', { name: 'A map drawn from memory' }));
    const review = canvas.getByRole('region', { name: m.studio_workspace_switch_region() });
    await expect(within(review).getByRole('heading', {
      name: m.studio_book_switch_to({ title: 'A map drawn from memory' }),
    })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.studio_workspace_keep_editing() }));
    await expect(title).toHaveValue('The lighthouse before dawn · working draft');
    await openNavigation(canvasElement);
    outline = page.getByRole('region', { name: m.studio_book_outline_label() });
    await userEvent.click(within(outline).getByRole('button', { name: 'A map drawn from memory' }));
    await userEvent.click(canvas.getByRole('button', { name: m.studio_workspace_save_switch() }));
    await expect(await canvas.findByRole('heading', { name: 'A map drawn from memory' })).toBeVisible();
  },
};

export const ComparisonSurvivesPreview: Story = {
  args: { profile: 'column', scenario: 'comparison' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.studio_revision_selected() });
    await userEvent.click(canvas.getByRole('button', { name: m.studio_revision_use() }));
    await userEvent.click(canvas.getByRole('button', { name: workbenchCopy[getLocale()].closeHistory }));
    await userEvent.click(canvas.getByRole('button', { name: m.studio_workspace_preview() }));
    await expect(canvas.getByRole('region', { name: m.studio_workspace_preview_region() })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('textbox', { name: m.studio_workspace_title() })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.studio_workspace_versions() }));
    await expect(canvas.getByRole('group', { name: m.studio_revision_copy_review() })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: m.studio_revision_selected() })).toBeVisible();
  },
};

export const UnavailablePreparationKeepsWritingAvailable: Story = {
  args: { profile: 'book', scenario: 'preparation-unavailable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = await canvas.findByRole('textbox', { name: m.studio_workspace_title() });
    await expect(canvas.getByText(m.studio_release_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.studio_release_review() })).toBeNull();
    const save = canvas.getByRole('button', { name: m.studio_workspace_save() });
    await expect(save).toBeDisabled();
    await userEvent.type(title, '!');
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(canvas.getByText(m.studio_workspace_saved())).toBeVisible());
    await expect(save).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.studio_workspace_preview() }));
    await expect(canvas.getByRole('region', { name: m.studio_workspace_preview_region() })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.studio_workspace_write() }));
    await expect(title).toBeEnabled();
  },
};

const workingPreviewReturnsToDraft: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const title = await canvas.findByRole('textbox', { name: m.studio_workspace_title() });
  const editor = canvasElement.querySelector<HTMLElement>('.tiptap')!;
  await waitFor(() => expect(canvas.getByRole('button', { name: m.studio_workspace_preview() })).toBeEnabled());
  await userEvent.click(canvas.getByRole('button', { name: m.studio_workspace_preview() }));
  const preview = canvas.getByRole('region', { name: m.studio_workspace_preview_region() });
  const reading = within(preview);
  await expect(reading.getByRole('heading', { name: 'Harbour observations' })).toBeVisible();
  await userEvent.click(reading.getByRole('button', { name: m.thread_reveal_spoiler() }));
  await userEvent.click(reading.getByRole('button', { name: m.wide_document_code_inspect() }));
  const page = within(canvasElement.ownerDocument.body);
  let dialog = page.getByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: m.wide_document_code_wrap() }));
  await expect(dialog.querySelector('code')).toHaveTextContent('const readings');
  await userEvent.click(within(dialog).getByRole('button', { name: m.wide_document_inspector_close() }));
  await waitFor(() => expect(page.queryByRole('dialog')).not.toBeInTheDocument());
  await userEvent.click(reading.getByRole('button', { name: m.wide_document_table_inspect() }));
  dialog = page.getByRole('dialog');
  await expect(within(dialog).getByRole('cell', { name: 'East harbour' })).toBeVisible();
  await userEvent.click(within(dialog).getByRole('button', { name: m.wide_document_inspector_close() }));
  await waitFor(() => expect(page.queryByRole('dialog')).not.toBeInTheDocument());
  await userEvent.click(reading.getByRole('button', { name: m.post_references_title() }));
  dialog = page.getByRole('dialog');
  await userEvent.click(
    within(dialog).getByRole('button', {
      name: m.post_references_entry({ number: 1, label: 'field source' }),
    }),
  );
  await expect(within(dialog).getByRole('textbox', { name: m.post_references_destination() })).toHaveValue(
    'https://example.org/harbour?edition=1#notes',
  );
  await userEvent.click(within(dialog).getByRole('button', { name: m.post_references_return() }));
  await waitFor(() => expect(reading.getByRole('link', { name: 'field source' })).toHaveFocus());
  await userEvent.click(canvas.getByRole('button', { name: m.studio_workspace_write() }));
  await expect(title).toBeVisible();
  await expect(canvasElement.querySelector('.tiptap')).toBe(editor);
  await userEvent.click(canvas.getByRole('button', { name: m.studio_workspace_versions() }));
  await canvas.findByRole('heading', { name: m.studio_revision_heading() });
  await userEvent.click(canvas.getByRole('button', { name: workbenchCopy[getLocale()].closeHistory }));
  await expect(title).toBeVisible();
  await expect(canvasElement.querySelector('.tiptap')).toBe(editor);
  await userEvent.click(canvas.getByRole('button', { name: m.studio_workspace_preview() }));
  await expect(canvas.getByRole('button', { name: m.thread_reveal_spoiler() })).toBeVisible();
};

export const WorkingPreviewReturnsToDraft: Story = {
  args: { profile: 'book', scenario: 'working-preview' },
  play: workingPreviewReturnsToDraft,
};
export const ColumnWorkingPreviewReturnsToDraft: Story = {
  args: { profile: 'column', scenario: 'working-preview' },
  play: workingPreviewReturnsToDraft,
};

export const BookOrganizationDraft: Story = {
  args: { profile: 'book', scenario: 'populated' },
  parameters: {
    docs: {
      description: {
        story:
          'Retained central Book organization with the same selected editor. Review add, rename, move and removal from the nested outline on phone and desktop; this fixture does not prove native acknowledgement.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = workbenchCopy[getLocale()];
    const title = await canvas.findByRole('textbox', { name: m.studio_workspace_title() });
    const editor = canvasElement.querySelector('.tiptap');
    await openNavigation(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const outline = page.getByRole('region', { name: m.studio_book_outline_label() });
    await userEvent.click(within(outline).getByRole('button', { name: m.studio_book_add_heading() }));
    const form = canvas.getByRole('form', { name: m.studio_book_add_heading() });
    const placement = within(form).getByRole('textbox', { name: m.studio_book_placement_title() });
    await userEvent.type(placement, 'A retained chapter placement');
    await expect(title).not.toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: copy.returnToDocument }));
    await expect(title).toBeVisible();
    await expect(canvasElement.querySelector('.tiptap')).toBe(editor);
    await userEvent.click(canvas.getByRole('button', { name: m.studio_book_organize() }));
    await expect(canvas.getByRole('form', { name: m.studio_book_add_heading() })).toBe(form);
    await expect(placement).toHaveValue('A retained chapter placement');
  },
};
