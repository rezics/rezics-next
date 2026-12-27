import type { DiscussionClassificationsPage } from '@rezics/client';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { classificationLabels } from '../../../community/realm-community/classification-labels';
import { DiscussionChoicePicker } from '../../../community/realm-community/discussion-choice-picker';
import { m } from '../../../paraglide/messages.js';

const id = (n: number) => '01a1a800-0000-7000-8000-' + String(4000 + n).padStart(12, '0');
const selected = [id(3), id(5), id(7)];

function authorPage(long: boolean): DiscussionClassificationsPage {
  return {
    realmId: id(99),
    canManage: false,
    supportsAnswerStatus: false,
    coverage: 'current',
    policyRevision: 4,
    fields: [
      {
        id: id(1),
        name: 'Section',
        source: 'assignment',
        required: true,
        maximum: 2,
        options: [
          { id: id(2), label: 'Bugs', managerOnly: false },
          { id: id(3), label: 'Title layout', parentId: id(2), managerOnly: false },
          {
            id: id(4),
            label: 'Line wrapping',
            parentId: id(2),
            managerOnly: false,
            description: 'Words or lines break in the wrong place.',
          },
          { id: id(5), label: 'Release notes', managerOnly: true },
          ...(long
            ? Array.from({ length: 59 }, (_, n) => ({
                id: id(10 + n),
                parentId: id(2),
                label: 'Reader version 2.' + (n + 1),
                managerOnly: false,
              }))
            : []),
        ],
      },
      {
        id: id(6),
        name: 'Status',
        source: 'assignment',
        required: false,
        maximum: 1,
        options: [{ id: id(7), label: 'Confirmed', managerOnly: false, restrictedWith: [id(2)] }],
      },
    ],
    subjects: [],
    thread: {
      id: id(8),
      boardId: id(9),
      title: 'A translated title overlaps the cover',
      revision: 2,
      openingRevisionId: id(98),
      filingAs: 'author',
      approvable: [],
      choices: selected,
    },
    discussions: [],
    nextCursor: null,
  };
}

function editionsPage() {
  const page = authorPage(false);
  page.subjects = [id(81), id(82)].map((id) => ({ id, name: 'Snow Country', type: 'bf:Instance' }));
  page.fields[0] = {
    ...page.fields[0]!,
    name: 'Edition',
    options: [
      { id: id(2), label: 'Translations', managerOnly: false },
      { id: id(3), subjectId: id(81), parentId: id(2), managerOnly: false },
      { id: id(4), subjectId: id(82), parentId: id(2), managerOnly: false },
      { id: id(5), label: 'Original', managerOnly: true },
    ],
  };
  page.fields[1] = {
    ...page.fields[1]!,
    name: 'Reading group selection',
    options: [{ id: id(7), subjectId: id(81), managerOnly: false, restrictedWith: [id(2)] }],
  };
  return page;
}

function Author({ page = authorPage(false) }: { page?: DiscussionClassificationsPage }) {
  const [choices, change] = useState(selected);
  const typeLabels = { 'bf:Instance': m.realm_reading_schedule_edition() };
  const labels = classificationLabels({ ...page, typeLabels });
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-3 py-6">
      <h1 className="text-lg font-medium">{page.thread?.title}</h1>
      <h2 className="border-t pt-4 font-semibold">{m.rfm_title()}</h2>
      <DiscussionChoicePicker page={page} labels={labels} choices={choices} onChange={change} />
    </main>
  );
}

const meta = {
  title: 'Realms/Realm - Readers Across Languages/Replace a discussion choice',
  id: 'realms-readers-across-languages-replace-choice',
  parameters: { layout: 'fullscreen' },
  render: () => <Author />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const ParticipatingAuthor: Story = {};
export const ManyBranches: Story = { render: () => <Author page={authorPage(true)} /> };
export const SameTitle: Story = { render: () => <Author page={editionsPage()} /> };

export const KeepCombination: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const replace = (name: string) =>
      view.findByRole('button', {
        name: m.rfc_replace_choice({ name: 'Section › Bugs › ' + name }),
      });
    await userEvent.click(await replace('Title layout'));
    const menu = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await menu.findByText('Bugs › Line wrapping', { selector: '[data-slot="menu-entry-label"]' }),
    );
    await expect(await replace('Line wrapping')).toHaveFocus();
    await expect(view.getByRole('checkbox', { name: /Title layout/ })).not.toBeChecked();
    for (const name of [/Line wrapping/, /Release notes/, /Confirmed/]) {
      const choice = view.getByRole('checkbox', { name });
      await expect(choice).toBeChecked();
      await expect(choice).toHaveAttribute('aria-disabled', 'true');
    }
  },
};
