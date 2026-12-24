import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory, libraryEntriesReady, pagePaths } from '../../page';
import { chapterReaderId } from '../../../kernel/fake/library-checkpoint-story';
import { setContinueStorySize } from '../../../kernel/fake/library-continue';
import { setLibraryEntriesStoryMode } from '../../../kernel/fake/library-entries-story';

const meta = {
  title: 'Library/Entries/Selection Review',
  id: 'pages-library-selection-review',
  parameters: {
    layout: 'fullscreen',
    admitted: ['personal_library', 'reading_progress', 'library_operation.preview', 'library_operation.confirm'],
  },
  beforeEach: () => {
    setLibraryEntriesStoryMode('recorded');
    setContinueStorySize(0);
    return () => setContinueStorySize(6);
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      path={pagePaths['library-entries']}
    />
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function selectedReview(context: { canvasElement: HTMLElement }, unavailable = false) {
  await libraryEntriesReady(context);
  const canvas = within(context.canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: m.library_selection_start() }));
  const selectPage = await canvas.findByRole('button', { name: m.library_selection_page() });
  await waitFor(() => expect(selectPage).toBeEnabled());
  await userEvent.click(selectPage);
  const tray = await canvas.findByRole('region', { name: m.library_selection_heading() });
  await expect(tray).toBeVisible();
  await expect(tray).toHaveTextContent(m.library_selection_count({ count: 5 }));
  const opener = within(tray).getByRole('button', { name: m.library_selection_review() });
  const open = async () => {
    await userEvent.click(opener);
    const dialog = await within(document.body).findByRole('dialog', { name: m.library_selection_review_title() });
    await waitFor(() => {
      expect(dialog).toBeVisible();
      expect(dialog.querySelectorAll('[data-selection-review-entry]')).toHaveLength(5);
    });
    return dialog;
  };
  const dialog = await open();
  const review = within(dialog);
  if (unavailable) {
    await waitFor(() => expect(review.getByText(m.library_selection_status_unavailable())).toBeVisible());
    expect(review.queryByRole('combobox')).toBeNull();
    expect(review.queryByRole('button', { name: m.library_bulk_status_review() })).toBeNull();
  } else {
    const state = review.getByRole('combobox', { name: m.library_selection_state() });
    await expect(state).toBeEnabled();
    await userEvent.click(state);
    const choices = await within(document.body).findAllByRole('option');
    const chosen = choices.find((choice) => choice.textContent !== m.library_selection_choose());
    if (!chosen?.textContent) throw new Error('The selected rows have no common status choice.');
    await userEvent.click(chosen);
    await expect(dialog).toHaveTextContent(
      m.library_bulk_status_review_summary({ count: 5, status: chosen.textContent }),
    );
    await expect(review.getByRole('button', { name: m.library_bulk_status_review() })).toBeEnabled();
  }
  await userEvent.click(review.getByRole('button', { name: m.library_entry_reading_close() }));
  await waitFor(() => expect(opener).toHaveFocus());
  await open();
}

export const SelectedReview: Story = {
  globals: { locale: 'en' },
  play: (context) => selectedReview(context),
};

export const TraditionalChineseSelectionReview: Story = {
  globals: { locale: 'zh-Hant' },
  play: (context) => selectedReview(context),
};
export const JapaneseSelectionReview: Story = {
  globals: { locale: 'ja' },
  play: (context) => selectedReview(context),
};

export const StatusUnavailable: Story = {
  parameters: { admitted: ['personal_library', 'reading_progress', 'library_label.list', 'library_label.assign'] },
  play: (context) => selectedReview(context, true),
};
