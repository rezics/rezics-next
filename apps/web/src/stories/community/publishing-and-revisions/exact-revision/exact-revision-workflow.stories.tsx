import type { Meta, StoryObj } from '@storybook/react-vite';
import { BOOK_REVIEW_QUESTION_ID } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { threadLocation } from '../../../../threads/thread-href';
import { ExactRevisionExample } from './example';
import { exactRevisionViewports, id, ready, selected } from './fixture';

const meta = {
  title: 'Community/Publishing and Revisions/Exact Revision Workflow',
  id: 'patterns-community-exact-revision',
  component: ExactRevisionExample,
  parameters: { layout: 'fullscreen', viewport: { options: exactRevisionViewports } },
  args: { initial: ready },
} satisfies Meta<typeof ExactRevisionExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SelectedRevision: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = await canvas.findByRole('heading', { level: 1, name: m.exact_revision_heading() });
    await expect(heading).toBeVisible();
    await expect(heading.closest('article')).toHaveAttribute('data-slot', 'content-item-frame');
    await expect(canvas.getByText(selected.licence, { exact: true })).toBeVisible();
    await expect(canvas.getByText('The original edition leaves room for the reader to pause.')).toBeVisible();
    const link = canvas.getByRole('link', { name: m.exact_revision_back() });
    link.focus();
    await userEvent.tab();
    await expect(link).not.toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect(link).toHaveFocus();
    await expect(link).toHaveAttribute('href', threadLocation(getLocale(), ready.thread, undefined, selected.id));
  },
};
const longRevisionEnding = 'The final canonical revision paragraph remains visible in the exact edition.';
const longRevisionBody = fromPlainText(
  [
    ...Array.from(
      { length: 24 },
      (_, index) =>
        `Immutable revision paragraph ${index + 1}: the complete selected edition stays available with its original document structure.`,
    ),
    longRevisionEnding,
  ].join('\n\n'),
  'blocks',
);
export const LongDocument: Story = {
  args: { initial: { ...ready, revision: { ...ready.revision, body: longRevisionBody } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(longRevisionEnding);
    await expect(canvas.getByRole('heading', { level: 1, name: m.exact_revision_heading() })).toBeVisible();
    const frame = canvasElement.querySelector('[data-slot="content-item-frame"]');
    await expect(frame).not.toBeNull();
    await expect(frame?.className).not.toContain('line-clamp');
  },
};
export const Unavailable: Story = {
  args: { initial: { state: 'unavailable', status: 404 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.exact_revision_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.exact_revision_back() })).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="document-body"]')).toBeNull();
  },
};
export const Loading: Story = { args: { initial: { state: 'loading' } } };
export const NativeRetry: Story = {
  args: { initial: { state: 'problem', status: 503, code: 'dependency_unavailable' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.exact_revision_retry() }));
    await canvas.findByText('The original edition leaves room for the reader to pause.');
    await expect(canvas.queryByRole('alert')).toBeNull();
    await expect(await canvas.findByText(m.exact_revision_different_head())).toBeVisible();
    const number = new Intl.NumberFormat(getLocale());
    await expect(canvasElement.querySelector('[data-slot="review-score"]')).toHaveTextContent(
      number.format(0) + ' / ' + number.format(10),
    );
  },
};
export const DifferentCurrentHead: Story = {
  args: {
    initial: {
      ...ready,
      revision: {
        ...selected,
        voteCitations: [selected.voteCitation!, { questionId: BOOK_REVIEW_QUESTION_ID, units: 0, revision: 1 }],
      },
      thread: { ...ready.thread, differentHead: true },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.exact_revision_different_head())).toBeVisible();
    await expect(canvas.queryByText('The later edition makes the ending more explicit.')).toBeNull();
  },
};

const rulesRealm = { id: id(52), title: 'Quiet Novel Club', adopted: true };
const rulesText = 'Mark spoilers beyond chapter six. Start each reading group with the last chapter you have read.';
const rulesRevision = { ...selected, voteCitation: null };
export const AdoptedRealmRules: Story = {
  args: {
    initial: {
      ...ready,
      revision: { ...rulesRevision, subjectIds: [], body: fromPlainText(rulesText) },
      thread: { id: selected.threadId, title: 'Reading group rules', differentHead: true },
      rulesRealm,
    },
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const home = `/${getLocale()}/realms/${rulesRealm.id}`;
    await expect(view.getByText(rulesText)).toBeVisible();
    await expect(view.getByText(m.rwrulesread_current())).toBeVisible();
    await expect(view.getByText(m.exact_revision_different_head())).toBeVisible();
    const realm = view.getByRole('link', { name: rulesRealm.title });
    await expect(realm).toHaveAttribute('href', home);
    realm.focus();
    await userEvent.tab();
    const rules = view.getByRole('link', { name: m.rwrulesread_view() });
    await expect(rules).toHaveFocus();
    await expect(rules).toHaveAttribute('href', `${home}?view=about#realm-rules`);
  },
};
