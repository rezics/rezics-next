import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Release } from '@rezics/definitions';
import type { Related, Subject } from '../../../subject/types';
import type { Stmt } from '../../../features/pages/shared';
import { expect, userEvent, within } from 'storybook/test';
import { SubjectConceptTags } from '../../../features/pages/subject-slots';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import recordedRelease from '../../../kernel/recorded/definitions-release.json';

const subjectId = '00000000-0000-4000-8000-000000000001';
const conceptId = (index: number) => `00000000-0000-4000-8000-${String(index + 100).padStart(12, '0')}`;
const snak = (property: string, dataType: string, content: unknown) => ({
  property: { id: property, data_type: dataType },
  value: { type: 'value', content },
});

function statement(index: number, weight?: string): Stmt {
  const duplicate = index === 6;
  const amount = weight ?? (index === 0 ? '2.6' : index === 5 ? '1.8' : undefined);
  return {
    id: `00000000-0000-4000-8000-${String(index + 200).padStart(12, '0')}`,
    rank: 'normal',
    property: { id: 'schema:genre', data_type: 'wikibase-item' },
    value: { type: 'value', content: duplicate ? conceptId(5) : conceptId(index) },
    qualifiers: [
      ...(amount
        ? [
            snak('rezics:sourceTagWeight', 'quantity', { amount, unit: '1' }),
            snak('rezics:sourceTagWeightMetric', 'string', 'vndbTagsRating'),
          ]
        : []),
      ...(index === 14 ? [snak('rezics:spoilerLevel', 'quantity', { amount: '+2', unit: '1' })] : []),
    ],
    references: amount
      ? [
          {
            parts: [
              snak('schema:url', 'url', 'https://vndb.org/v17'),
              snak('rezics:sourceTagId', 'string', `g${index + 1}`),
              snak('rezics:sourceSnapshot', 'string', `unversioned:sha256:${'a'.repeat(64)}`),
            ],
          },
          { parts: [snak('schema:url', 'url', 'https://api.vndb.org/kana#post-vn')] },
        ]
      : [],
    rezics: { release: 'storybook-release', revision: 1 },
  } as unknown as Stmt;
}

const labels = [
  'Time loop',
  'Memory loss',
  'Childhood friends',
  'Coastal town',
  'Reunion',
  'Parallel worlds',
  'Parallel worlds',
  'Coming of age',
  'Family secrets',
  'School festival',
  'Small town',
  'Found family',
  'Summer break',
  'Lost letters',
  'The narrator is the missing sister',
  'Second chances',
  'Unreliable narrator',
  'Sibling rivalry',
  'Photography',
  'Slow burn',
  'Train travel',
  'After school',
  '海辺の町で過ごした夏の思い出と、何度も繰り返される最後の一日',
  'Folk tales',
  'Fireworks',
  'Multiple endings',
  'Time travel',
  'Supernatural mystery',
  'Diary',
];
const related = Object.fromEntries(
  labels.map((name, index) => [
    conceptId(index),
    { type: 'skos:Concept', labels: index === 22 ? { ja: name } : { en: name } },
  ]),
) as unknown as Related;

function work(assertions: Stmt[]): Subject {
  return {
    id: subjectId,
    type: 'schema:Book',
    release: 'storybook-release',
    revision: 1,
    context: 'global',
    labels: { en: 'The Summer We Remember' },
    statements: { 'schema:genre': assertions },
  } as unknown as Subject;
}

const meta = {
  title: 'Subjects/Work Profiles/Work Tag Reading',
  id: 'pages-work-tag-reading',
  component: SubjectConceptTags,
  args: {
    subject: work(labels.map((_, index) => statement(index))),
    related,
    definitions: recordedRelease.release as unknown as Release,
    locale: 'en',
    spoilerThreshold: 0,
  },
  render: (args) => (
    <main className="mx-auto max-w-3xl p-4">
      <SubjectConceptTags {...args} locale={getLocale()} />
    </main>
  ),
} satisfies Meta<typeof SubjectConceptTags>;

export default meta;
type Story = StoryObj<typeof meta>;

export const BoundedReading: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('link', { name: 'Parallel worlds' })).toHaveLength(2);
    await userEvent.click(canvas.getByRole('button', { name: m.subject_work_tag_next() }));
    const later = await canvas.findByRole('link', { name: 'Lost letters' });
    await expect(later).toHaveAttribute('href', expect.stringContaining(conceptId(13)));
    await expect(canvas.queryByText(labels[14]!)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.subject_work_tag_previous() }));
    await expect(await canvas.findByRole('link', { name: 'Time loop' })).toBeVisible();
  },
};

export const SpoilersAllowed: Story = {
  args: { spoilerThreshold: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.subject_work_tag_next() }));
    await expect(await canvas.findByRole('link', { name: labels[14]! })).toHaveAttribute(
      'href',
      expect.stringContaining('spoiler=2'),
    );
  },
};
export const UnavailableMembership: Story = { args: { definitions: undefined } };
export const WeightScaleBounds: Story = {
  args: { subject: work([statement(0, '+0.01'), statement(1, '+3'), statement(2, '+3.000000000000000001')]) },
};
export const SourceAttribution: Story = { args: { subject: work([statement(0)]) } };
