import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import recorded from '../../../kernel/recorded/library-collection.json';
import page from '../../../kernel/recorded/library-collection-members.json';
import { CollectionApplicationFilter } from '../../../library/collection-applications';
import { copyCollectionMemberReference } from '../../../library/collection-member-details';
import { CollectionReadMembers } from '../../../library/collection-reading';
import { subjectOf } from '../../../library/reads';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';

const book = page.members[0]!;
const title = book.subject.label.value;
const first = {
  id: book.id,
  subjectId: book.subjectId,
  note: 'Start with the reflection in the train window.',
  addedAt: book.addedAt,
};
const second = {
  ...first,
  id: '01a17a3b-6ea0-7370-82d5-f4ccb3199f5d',
  note: 'Reread alongside the translation. Compare the opening image of the train in both versions.',
};
const outside = { ...first, id: '01a17a3b-6ea0-7370-82d5-f4ccb3199f5e' };
const members = [first, second].map((item) => ({ ...item, subject: subjectOf(book.subject) }));
const titles = new Map([[book.subjectId, title]]);
const applied = {
  id: '01a17a3b-6bc3-764f-8727-7872d197bd95',
  title: 'Winter · 冬の旅と雪国の物語 — Stories from the northern railway',
  typeLabel: 'Book',
  types: ['schema:Book'],
  year: 2017,
  cover: null,
};
const other = { ...applied, id: '01a17a3b-6bc3-764f-8727-7872d197bd96', year: 2020 };

function AppliedMembers({ layout }: { layout: 'list' | 'grid' }) {
  const failedOnce = useRef(false);
  return (
    <article className="mx-auto min-w-0 max-w-4xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">{recorded.collection.title}</h1>
      <CollectionApplicationFilter
        collectionId={recorded.collection.id}
        positions={new Map(members.map((member, index) => [member.id, index + 1]))}
        titles={titles}
        search={async (text) =>
          [applied, other].filter((item) => item.title.toLowerCase().includes(text.trim().toLowerCase()))
        }
        readPage={async ({ collectionId, appliedSubjectId, cursor }) => {
          if (collectionId !== recorded.collection.id) return null;
          if (appliedSubjectId === other.id && !cursor) return { members: [], next: null };
          if (appliedSubjectId !== applied.id) return null;
          if (!cursor) {
            failedOnce.current = false;
            return { members: [first], next: 'sparse' };
          }
          if (cursor === 'sparse') return { members: [], next: 'continued' };
          if (cursor !== 'continued') return null;
          if (!failedOnce.current) {
            failedOnce.current = true;
            return null;
          }
          return { members: [second, outside], next: null };
        }}
      />
      <section data-collection-member-canvas>
        <CollectionReadMembers members={members} layout={layout} onCopy={copyCollectionMemberReference} />
      </section>
    </article>
  );
}

const meta = {
  title: 'Library/Collections/Applied subject results',
  id: 'patterns-library-collection-applications',
  component: AppliedMembers,
  args: { layout: 'list' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Recorded Collection and book with illustrative repeated occurrences, equal-title applied Subjects and a recoverable failure between result pages.',
      },
    },
  },
} satisfies Meta<typeof AppliedMembers>;
export default meta;
type Story = StoryObj<typeof meta>;

async function chooseWinter(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const popup = within(canvasElement.ownerDocument.body);
  await userEvent.click(canvas.getByText(m.collection_application_filter(), { selector: 'summary' }));
  const picker = canvas.getByRole('combobox', { name: m.library_collection_find_subject() });
  await userEvent.type(picker, 'Win');
  await userEvent.click(await popup.findByRole('option', { name: /Winter.*2017/ }));
  const name = m.rwappdetails_matches({ title: applied.title });
  const heading = await canvas.findByRole('heading', { name });
  const results = within(canvas.getByRole('region', { name }));
  await expect(await results.findByText(first.note)).toBeVisible();
  return { canvas, popup, picker, heading, results };
}

export const ContinuedMatches = {
  name: 'Find a matching entry',
  play: async ({ canvasElement }) => {
    await chooseWinter(canvasElement);
  },
} satisfies Story;

export const RecoverLaterMatch = {
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const { canvas, popup, picker, heading, results } = await chooseWinter(canvasElement);
    await userEvent.click(results.getByRole('button', { name: m.library_selection_show_ids() }));
    await expect(results.getByText(m.rwappdetails_occurrence({ id: first.id }))).toBeVisible();
    await userEvent.click(results.getByRole('button', { name: m.library_next_page() }));
    await expect(heading).toHaveFocus();
    await expect(await results.findByText(m.rwappdetails_sparse())).toBeVisible();
    await expect(results.queryByText(m.collection_application_empty())).toBeNull();
    await userEvent.click(results.getByRole('button', { name: m.library_next_page() }));
    await userEvent.click(await results.findByRole('button', { name: m.collection_discovery_retry() }));
    await expect(await results.findByText(second.note)).toBeVisible();
    const links = results.getAllByRole('link', { name: title });
    await expect(links).toHaveLength(2);
    for (const link of links) {
      await expect(link).toHaveAttribute('href', subjectHref({ id: book.subjectId, label: title }, getLocale()).href);
      await expect(link).toHaveAttribute('referrerpolicy', 'no-referrer');
    }
    const locate = results.getByRole('button', { name: m.rwappdetails_find() });
    await expect(locate).toHaveAccessibleDescription(m.rwappdetails_occurrence({ id: second.id }));
    await expect(results.getByText(m.library_collection_return_missing_occurrence())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.rwappdetails_back() })).toBeNull();
    locate.focus();
    await userEvent.keyboard('{Enter}');
    const row = canvasElement.querySelector<HTMLElement>(`[data-collection-member-id="${second.id}"]`)!;
    await expect(row).toHaveFocus();
    within(row).getByRole('button', { name: m.rwappdetails_back() }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(locate).toHaveFocus();
    await userEvent.click(results.getByRole('button', { name: m.library_label_previous_page() }));
    await expect(await results.findByText(m.rwappdetails_sparse())).toBeVisible();
    await userEvent.click(results.getByRole('button', { name: m.library_next_page() }));
    await expect(await results.findByText(m.subject_connections_page_status({ page: 3 }))).toBeVisible();
    await userEvent.click(results.getByRole('button', { name: m.library_collections_first_page() }));
    await expect(await results.findByText(m.rwappdetails_occurrence({ id: first.id }))).toBeVisible();
    await userEvent.click(results.getByRole('button', { name: m.rwappdetails_filter() }));
    await expect(picker).toHaveFocus();
    await userEvent.clear(picker);
    await userEvent.type(picker, 'Wint');
    const replacement = await popup.findByRole('option', { name: /Winter.*2020/ });
    await expect(results.getByText(m.rwappdetails_occurrence({ id: first.id }))).toBeVisible();
    await userEvent.click(replacement);
    await expect(await canvas.findByText(m.collection_application_empty())).toBeVisible();
    await expect(canvas.queryByText(m.rwappdetails_occurrence({ id: first.id }))).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.collection_workbench_clear_selection() }));
    await expect(picker).toHaveFocus();
    await expect(picker).toHaveValue('');
  },
} satisfies Story;

export const Grid: Story = {
  args: { layout: 'grid' },
  play: async ({ canvasElement }) => {
    const { canvas } = await chooseWinter(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.rwappdetails_find() }));
    const row = canvasElement.querySelector<HTMLElement>(`[data-collection-member-id="${first.id}"]`)!;
    await expect(row).toHaveFocus();
    await expect(within(row).getByRole('button', { name: m.rwappdetails_back() })).toBeVisible();
  },
};
