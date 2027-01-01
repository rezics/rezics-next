import { matchesPageFilter, pageFilterGroups, type PageClassification, type PageFilter } from '@rezics/blog';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { PatternStory } from '../../stories/page';
import { ArticleChoices, ArticleFilters, PageFieldSettings } from './index';

const meta = {
  title: 'Blog/Page classification',
  id: 'patterns-blog-page-classification',
  decorators: [
    (Story) => (
      <PatternStory>
        <main className="mx-auto grid w-full min-w-0 max-w-2xl gap-4 px-4 py-6">
          <Story />
        </main>
      </PatternStory>
    ),
  ],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const id = (number: number) => '0197ac30-26e1-72a7-9b6d-' + String(number).padStart(12, '0');
const policy: PageClassification = {
  revision: 7,
  fields: [
    {
      id: id(1),
      name: 'Section',
      required: true,
      maximum: 1,
      options: [
        { id: id(2), label: 'Essays', managerOnly: false },
        { id: id(3), label: 'Reading diary', managerOnly: false },
        { id: id(4), label: 'From the editors', managerOnly: true },
      ],
    },
    {
      id: id(5),
      name: 'Topics',
      required: false,
      maximum: 2,
      options: [
        {
          id: id(6),
          label: 'Translation',
          description: 'Notes on translating a work into another language.',
          managerOnly: false,
        },
        { id: id(7), label: 'Poetry', parentId: id(6), managerOnly: false },
        { id: id(8), label: 'Book design', managerOnly: false },
        { id: id(9), label: 'Interviews', managerOnly: false },
        { id: id(10), label: 'Award shortlist', managerOnly: true },
        { id: id(11), label: 'Debut works', parentId: id(10), managerOnly: false },
      ],
    },
  ],
};

function Manager() {
  const [current, set] = useState(policy);
  return <PageFieldSettings policy={current} onSave={async (next) => set({ ...next, revision: next.revision + 1 })} />;
}

function WriterChoices() {
  const previous = [id(3), id(11)];
  const [draft, set] = useState({ policyRevision: policy.revision, choices: previous });
  return (
    <ArticleChoices kind="article" policy={policy} value={draft} manager={false} previous={previous} onChange={set} />
  );
}

const records = [
  { title: 'Translating the last line of a sonnet', choices: [id(3), id(7), id(11)] },
  { title: 'Why we kept the original cover', choices: [id(2), id(8)] },
  { title: 'A conversation with the translator', choices: [id(4), id(6), id(9)] },
];

function ReaderFilters() {
  const [value, select] = useState<PageFilter>({});
  const groups = pageFilterGroups(policy, value);
  const items = groups ? records.filter((record) => matchesPageFilter(record.choices, groups)) : [];
  const href = (filters: PageFilter) => '/blogs/' + id(12) + '?' + new URLSearchParams(filters);
  return (
    <div
      className="grid min-w-0 gap-4"
      onClick={(event) => {
        const link = event.target instanceof Element ? event.target.closest('a') : null;
        if (!link) return;
        event.preventDefault();
        select(Object.fromEntries(new URL(link.href).searchParams));
      }}
    >
      <div className="flex flex-wrap items-center justify-between">
        <h1 className="text-xl font-semibold">The weekly reader</h1>
        <ArticleFilters policy={policy} value={value} href={href} />
      </div>
      {items.map((item) => (
        <article key={item.title} className="space-y-2">
          <h2 className="font-medium">{item.title}</h2>
          <p className="text-sm text-muted-foreground">
            {policy.fields
              .flatMap((field) =>
                field.options.filter((option) => item.choices.includes(option.id)).map((option) => option.label),
              )
              .join(' · ')}
          </p>
        </article>
      ))}
      {!items.length && <p>{m.blog_reader_no_results()}</p>}
    </div>
  );
}

export const Settings: Story = { render: () => <Manager /> };
export const Writer: Story = { render: () => <WriterChoices /> };
export const Visitor: Story = { render: () => <ReaderFilters /> };
