import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { openPrivateLabels } from '../../support/book-shelf';
import { likeVisit } from '../../support/like-visit';
import { prepareSubjectCollections } from '../../../kernel/fake/collection-subject-choice';
import { setLibraryProgressStoryMode } from '../../../kernel/fake/library-progress-story';
import { setFakeAdmitted } from '../../../kernel/fake';
import { setLibraryLabelStorySizes } from '../../../kernel/fake/library-label-assignments';
import { m } from '../../../paraglide/messages.js';
import { PageStory, pagePaths, pageReady } from '../../page';

const meta = {
  title: 'Subjects/Library and Rating/Personal Labels',
  id: 'pages-subject-personal-labels',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const member = likeVisit(false);

function prepareLibraryVisit() {
  const releaseLike = member.prepareFixture();
  const releaseCollections = prepareSubjectCollections(false, 'first');
  // A completed shelf state alone does not create a progress session.
  setLibraryProgressStoryMode('none');
  return () => {
    setLibraryProgressStoryMode('recorded');
    releaseCollections();
    releaseLike();
  };
}

function SubjectLabelsStory({ count = 3, prefix }: { count?: number; prefix?: boolean }) {
  setFakeAdmitted([
    'personal_library',
    'collections',
    'reading_progress',
    'library_label.assignment_list',
    'library_label.list',
    'library_label.create',
    'library_label.assign',
    'library_label.unassign',
  ]);
  setLibraryLabelStorySizes({ subject: count, scenario: prefix ? 'prefix' : 'subject' });
  return <PageStory visitor="Signed In" {...member} prepareFixture={prepareLibraryVisit} path={pagePaths.subject} />;
}

async function labelsReady(context: { canvasElement: HTMLElement }, count: number) {
  await pageReady(context);
  const { menu: canvas, controls } = await openPrivateLabels(context);
  await canvas.findByRole('button', { name: m.library_subject_label_add() });
  await expect(controls.querySelectorAll('[data-subject-label-chip]')).toHaveLength(count);
  return canvas;
}

export const NoLabels: Story = {
  name: 'No labels',
  render: () => <SubjectLabelsStory count={0} />,
  play: async (context) => {
    await labelsReady(context, 0);
  },
};

export const ThreeLabels: Story = {
  name: 'Three labels',
  render: () => <SubjectLabelsStory count={3} />,
  play: async (context) => {
    await labelsReady(context, 3);
  },
};

export const ThirtyTwoLabels: Story = {
  name: 'Thirty-two labels',
  render: () => <SubjectLabelsStory count={32} />,
  play: async (context) => {
    await labelsReady(context, 32);
  },
};

export const PickerOpen: Story = {
  name: 'Picker open',
  render: () => <SubjectLabelsStory count={3} />,
  play: async (context) => {
    const canvas = await labelsReady(context, 3);
    await userEvent.click(canvas.getByRole('button', { name: m.library_subject_label_add() }));
    const input = await canvas.findByRole('textbox', { name: m.library_subject_label_name() });
    await userEvent.type(input, 'New shelf label');
    await canvas.findByRole('button', { name: m.library_subject_label_create({ name: 'New shelf label' }) });
  },
};

export const ExactNameAcrossPages: Story = {
  name: 'Keep an exact match across multilingual prefix pages',
  render: () => <SubjectLabelsStory count={1} prefix />,
  play: async (context) => {
    const canvas = await labelsReady(context, 1);
    await userEvent.click(canvas.getByRole('button', { name: m.library_subject_label_add() }));
    const input = await canvas.findByRole('textbox', { name: m.library_subject_label_name() });
    const draft = '  Cafe\u0301\u3000 读  ';
    await userEvent.type(input, draft);
    await userEvent.click(
      await canvas.findByRole('button', { name: (name) => name.startsWith(m.search_window_next()) }),
    );
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Café 读 20' })).toHaveFocus());
    await expect(input).toHaveValue(draft);
    await expect(canvas.getByRole('button', { name: 'Café 读' })).toBeInTheDocument();
    await expect(
      canvas.queryByRole('button', { name: m.library_subject_label_create({ name: 'Café 读' }) }),
    ).toBeNull();
  },
};

export const UndoVisible: Story = {
  name: 'Undo visible',
  render: () => <SubjectLabelsStory count={3} />,
  play: async (context) => {
    const canvas = await labelsReady(context, 3);
    const name = 'Reading list';
    const shelf = canvas.getByRole('link', { name }).getAttribute('href')!;
    await expect(shelf).toContain('/library?label=0192f3a0-6c1e-7b2a-9d4e-000000000801');
    await userEvent.click(canvas.getByRole('button', { name: m.library_subject_label_add() }));
    const choice = await canvas.findByRole('button', { name });
    choice.focus();
    await userEvent.keyboard('{Enter}');
    const review = within(await canvas.findByRole('region', { name: m.library_subject_label_review_heading() }));
    await expect(review.getByRole('link', { name: m.library_labels_view_members() })).toHaveAttribute('href', shelf);
    await expect(review.queryByRole('button', { name: m.library_subject_label_review_apply() })).toBeNull();
    const remove = review.getByRole('button', { name: m.library_subject_label_unassign_review_heading() });
    await userEvent.click(remove);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_subject_label_review_keep() }));
    await waitFor(() => expect(remove).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    const confirm = await canvas.findByRole('button', { name: m.library_subject_label_review_remove() });
    await expect(confirm).toHaveFocus();
    await userEvent.click(confirm);
    const undo = await canvas.findByRole('button', { name: m.library_subject_label_undo() });
    await expect(undo).toHaveAccessibleDescription(m.library_subject_label_removed({ name }));
    await expect(canvas.queryByRole('link', { name })).toBeNull();
    await expect(canvas.getByRole('link', { name: 'Read later' })).toBeVisible();
  },
};
