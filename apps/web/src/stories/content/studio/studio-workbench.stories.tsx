import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { workbenchCopy } from '../../../studio/workbench-copy';
import { StudioWorkbenchReview } from './studio-workbench-review';

const meta = {
  title: 'Studio/Editor/Workbench',
  id: 'pages-studio-workbench',
  component: StudioWorkbenchReview,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Stable manual review entries using the installed workbench and real controller in the routed signed-in shell. Constructed responses support local saves, bounded saved-version history, exact inspection, comparison and draft-only copy review. Native publication is unavailable in every scenario; no release is invented. Use all eight locale globals, both themes and phone390/desktop1280. Dirty reviews retain working text after a supplied stale save: choose another draft, then save, discard or keep editing. Comparison starts with one explicitly selected saved version. Open Studio → Home for the signed-in route and Studio → Editor → Workbench interactions for scripted checks.',
      },
    },
  },
} satisfies Meta<typeof StudioWorkbenchReview>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Book: Story = {
  name: 'Edit a book chapter',
  args: { profile: 'book', scenario: 'populated' },
  parameters: {
    docs: {
      description: {
        story:
          'Edit and save a Book chapter, open Saved versions, inspect an earlier exact version, compare it with the current saved draft, review a copy into the working draft, then return to editing. The local fixture supports save and history; native Book publication is unavailable and the publication panel explains that limit.',
      },
    },
  },
};
export const LongBook: Story = {
  name: 'Change chapters mid-book after a stale save',
  args: { profile: 'book', scenario: 'long-book' },
};

export const BookReadOnly: Story = {
  args: { profile: 'book', scenario: 'read-only' },
};

export const Column: Story = {
  name: 'Edit a column',
  args: { profile: 'column', scenario: 'populated' },
  parameters: {
    docs: {
      description: {
        story:
          'Inspect the exact UTC save time, then edit a Column draft. At phone width, use Preview and Write to check the return to the same text. Save the draft, open Version history and compare a previous version before reviewing a copy. The local fixture supports save and history. The publication panel explains why native article publication is unavailable.',
      },
    },
  },
};
const newDraft: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const copy = workbenchCopy[getLocale()];
  const selected = await canvas.findByRole('textbox', { name: m.studio_workspace_title() });
  await userEvent.click(canvas.getByRole('button', { name: copy.newDraft }));
  const form = canvas.getByRole('form', { name: copy.newDraft });
  const title = within(form).getByRole('textbox', { name: m.studio_workspace_new_title() });
  await userEvent.type(title, 'An unsent opening');
  await expect(selected).not.toBeVisible();
  await userEvent.click(canvas.getByRole('button', { name: copy.returnToDocument }));
  await expect(selected).toBeVisible();
  await expect(form).not.toBeVisible();
  await userEvent.click(canvas.getByRole('button', { name: copy.newDraft }));
  await expect(title).toHaveValue('An unsent opening');
  await expect(title).toHaveFocus();
};
export const BookNewDraft: Story = {
  args: { profile: 'book', scenario: 'populated' },
  tags: ['interaction'],
  play: newDraft,
};
export const ColumnNewDraft: Story = {
  args: { profile: 'column', scenario: 'populated' },
  tags: ['interaction'],
  play: newDraft,
};
export const BookDirtyReview: Story = { args: { profile: 'book', scenario: 'dirty' } };
export const ConcurrentDraft: Story = {
  name: 'Edit a column after a phone save',
  args: { profile: 'column', scenario: 'concurrent' },
};
export const ColumnDirtyReview: Story = { args: { profile: 'column', scenario: 'dirty' } };
export const BookRevisionComparison: Story = { args: { profile: 'book', scenario: 'comparison' } };
export const ColumnRevisionComparison: Story = { args: { profile: 'column', scenario: 'comparison' } };
export const BookPreparationUnavailable: Story = { args: { profile: 'book', scenario: 'preparation-unavailable' } };
export const ColumnPreparationUnavailable: Story = { args: { profile: 'column', scenario: 'preparation-unavailable' } };

const workingPreview: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const preview = await canvas.findByRole('button', { name: m.studio_workspace_preview() });
  await waitFor(() => expect(preview).toBeEnabled());
  await userEvent.click(preview);
  await canvas.findByRole('heading', { name: 'Harbour observations' });
};
const previewDescription =
  'Illustrative native-format working snapshot in the ordinary workbench: headings, lists, quote, concealed note, footnote, long code, wide table and an unavailable attachment. Inspect code/table, use References and return to Write. Supplied mention presentation is illustrative; no media admission or publication is invented. Review phone/desktop, both themes and eight locale globals.';

export const BookWorkingPreview: Story = {
  args: { profile: 'book', scenario: 'working-preview' },
  parameters: { docs: { description: { story: previewDescription } } },
  play: workingPreview,
};
export const ColumnWorkingPreview: Story = {
  args: { profile: 'column', scenario: 'working-preview' },
  parameters: { docs: { description: { story: previewDescription } } },
  play: workingPreview,
};
export const BookWorkingPreviewUnsaved: Story = {
  args: { profile: 'book', scenario: 'working-preview-dirty' },
  parameters: {
    docs: {
      description: {
        story: `${previewDescription} A supplied stale save retains rich unsaved edits for inspection. Current saved provenance remains separate; the working body is not a saved revision.`,
      },
    },
  },
  play: workingPreview,
};
export const ColumnPreviewMissingOperands: Story = {
  args: { profile: 'column', scenario: 'working-preview-missing' },
  parameters: {
    docs: {
      description: {
        story:
          'Illustrative structured draft without supplied links, mention presentation or attachment admission. The reader offers no References control and keeps the image unavailable; it makes no lookup from an ID. Wide inspection and return to the same editor remain available.',
      },
    },
  },
  play: workingPreview,
};
