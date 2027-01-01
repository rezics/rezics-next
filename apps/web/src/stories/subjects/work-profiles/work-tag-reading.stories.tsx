import { visitedPageName } from '../../support/visited-page-name';
import type { SubjectRead } from '@rezics/client';
import {
  disclosedConceptMeaning,
  type ConceptMeaningReader,
} from '../../../features/catalogue/source-concept-explorer';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { useState } from 'react';
import { PatternStory } from '../../page';
import { ClassificationReaderContext } from '../../../features/pages/subject-classification-assessment-view';
import type { ClassificationAssessmentTransport } from '../../../features/pages/subject-classification-assessment-controller';
import type { ClassificationOwnState } from '../../../features/pages/subject-classification-assessment';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Release } from '@rezics/definitions';
import type { Related, Subject } from '../../../subject/read-contract';
import type { Stmt } from '../../../features/pages/shared';
import { pageText } from '../../../features/pages/shared';
import type { ClassificationWindowReader } from '../../../features/pages/subject-classification-window';
import { expect, userEvent, waitFor, within } from 'storybook/test';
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

function statement(index: number, weight?: string, spoiler = index === 14 ? 2 : 0): Stmt {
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
      ...(spoiler ? [snak('rezics:spoilerLevel', 'quantity', { amount: '+' + spoiler, unit: '1' })] : []),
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
    context: PAGE_GLOBAL_CONTEXT,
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
    await expect(canvas.getByRole('link', { name: /^Parallel worlds.*000205$/ })).toBeVisible();
    await expect(canvas.getByRole('link', { name: /^Parallel worlds.*000206$/ })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_window_number({ page: 2 }) }));
    const later = await canvas.findByRole('link', { name: 'Lost letters' });
    await expect(later).toHaveAttribute('href', expect.stringContaining(conceptId(13)));
    await expect(canvas.queryByText(labels[14]!)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_window_number({ page: 1 }) }));
    await expect(await canvas.findByRole('link', { name: 'Time loop' })).toBeVisible();
  },
};

export const SpoilersAllowed: Story = {
  args: { spoilerThreshold: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.library_window_number({ page: 2 }) }));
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

function exampleTransport(pendingChange: boolean, competing: boolean): ClassificationAssessmentTransport {
  const ballots = new Map<string, ClassificationOwnState>();
  const saved = statement(1).id;
  ballots.set(saved, {
    associationId: saved,
    revision: '1',
    assessment: 'oppose',
    falsePositive: true,
    hasBallot: true,
    pending: pendingChange,
  });
  let interrupted: string | undefined;
  return {
    async read({ identity, expectedReader }) {
      const { associationId } = identity;
      if (associationId === saved) await new Promise((resolve) => setTimeout(resolve, 400));
      const ballot = ballots.get(associationId);
      return {
        identity,
        reader: expectedReader,
        own:
          associationId === statement(3).id
            ? { kind: 'denied' }
            : ballot?.hasBallot
              ? { kind: ballot.pending ? 'pending' : 'acknowledged', value: ballot }
              : {
                  kind: 'absent',
                  value: {
                    associationId,
                    revision: ballot?.revision ?? null,
                    assessment: null,
                    falsePositive: false,
                    hasBallot: false,
                    pending: false,
                  },
                },
        aggregate: {
          kind: 'ready',
          value:
            associationId === statement(0).id
              ? {
                  associationId,
                  state: 'published',
                  supportFraction: 0.6,
                  supportCount: 6,
                  opposeCount: 4,
                  falsePositiveCount: 2,
                  asOf: '2026-11-03T23:00:00.000Z',
                  generation: '8',
                  pending: 'unknown',
                }
              : { associationId, state: 'suppressed', pending: 'unknown' },
        },
        cost: { nativeCalls: 0, valuesProcessed: 2, bytesRetained: 0 },
      };
    },
    async write(command) {
      const { associationId } = command.identity;
      if (competing && associationId === saved) {
        competing = false;
        ballots.set(saved, { ...ballots.get(saved)!, revision: '9', falsePositive: false });
        return { kind: 'conflict', command };
      }
      if (associationId === (pendingChange ? saved : statement(2).id)) {
        if (!interrupted) {
          interrupted = command.idempotencyKey;
          return { kind: 'uncertain', command };
        }
        if (command.idempotencyKey !== interrupted) return { kind: 'conflict', command };
        interrupted = undefined;
      }
      const revision = String(Number(ballots.get(associationId)?.revision ?? 0) + 1);
      const value = command.operands;
      ballots.set(associationId, {
        associationId,
        revision,
        hasBallot: value.kind === 'set',
        pending: false,
        assessment: value.kind === 'set' ? value.assessment : null,
        falsePositive: value.kind === 'set' && value.falsePositive,
      });
      return {
        kind: 'accepted',
        command,
        result: value.kind === 'set' ? { associationId, revision, delivery: 'enqueued' } : null,
      };
    },
  };
}

const meanings = [
  ['A character relives the same stretch of time, often remembering earlier attempts.', 'Plot devices'],
  ['The story ends where it began. The characters may experience the events only once.', 'Narrative structure'],
] as const;
const exampleMeaning: ConceptMeaningReader = async (request) => {
  const index = request.id === conceptId(0) ? 0 : request.id === conceptId(1) ? 1 : -1;
  const meaning = meanings.at(index);
  if (index < 0 || !meaning) return null;
  if (index === 1) await new Promise((resolve) => setTimeout(resolve, 1600));
  const scheme = conceptId(40 + index);
  const restricted = conceptId(42);
  function inScheme(target: string, level: string) {
    return {
      ...snak('skos:inScheme', 'wikibase-item', target),
      rank: 'normal',
      id: target,
      qualifiers: [snak('rezics:spoilerLevel', 'quantity', { amount: level, unit: '1' })],
      references: [],
    };
  }
  return disclosedConceptMeaning(
    {
      subject: {
        id: request.id,
        type: 'skos:Concept',
        context: PAGE_GLOBAL_CONTEXT,
        descriptions: { en: meaning[0] },
        statements: { 'skos:inScheme': [inScheme(restricted, '+2'), inScheme(scheme, '+0')] },
      },
      related: {
        [scheme]: { type: 'skos:ConceptScheme', labels: { en: meaning[1] } },
        [restricted]: { type: 'skos:ConceptScheme', labels: { en: 'Hidden endings' } },
      },
    } as unknown as SubjectRead,
    request,
  );
};

const homonyms = { ...related, [conceptId(1)]: { type: 'skos:Concept', labels: { en: 'Time loop' } } } as Related;
function AssessmentReading({
  args,
  pendingChange = false,
  competing = false,
}: {
  args: Parameters<typeof SubjectConceptTags>[0];
  pendingChange?: boolean;
  competing?: boolean;
}) {
  const [transport] = useState(() => exampleTransport(pendingChange, competing));
  return (
    <PatternStory visitor="Signed In">
      <main className="mx-auto max-w-3xl space-y-4 p-4">
        <h1 className="text-2xl font-semibold">{args.subject.labels.en}</h1>
        <ClassificationReaderContext.Provider
          value={{
            session: 'signed-in',
            reader: 'sample-reader',
            csrfToken: 'example',
            transport,
            inventory: true,
            meaning: exampleMeaning,
          }}
        >
          <SubjectConceptTags
            {...args}
            currentHref={args.currentHref?.replace(/^\/en\//, `/${getLocale()}/`)}
            locale={getLocale()}
            related={args.readWindow ? args.related : homonyms}
            classification
          />
        </ClassificationReaderContext.Provider>
      </main>
    </PatternStory>
  );
}

// The two Concepts have different definitions. Parallel worlds has one Concept and two statements.
export const PublicTagChoices: Story = {
  args: {
    subject: work([
      statement(0),
      statement(1),
      statement(3),
      statement(4),
      statement(5, '1.8', 1),
      statement(6),
      { ...statement(2, '2.7'), references: [] },
      statement(99),
      statement(14, '2.9'),
    ]),
    related: homonyms,
    spoilerThreshold: 1,
    classification: true,
  },
  render: (args) => (
    <PatternStory>
      <main className="mx-auto max-w-3xl space-y-4 p-4">
        <h1 className="text-2xl font-semibold">{args.subject.labels.en}</h1>
        <ClassificationReaderContext.Provider
          value={{ session: 'signed-out', reader: null, csrfToken: null, meaning: exampleMeaning }}
        >
          <SubjectConceptTags {...args} locale={getLocale()} />
        </ClassificationReaderContext.Provider>
      </main>
    </PatternStory>
  ),
};

export const InspectNamesake: Story = {
  ...PublicTagChoices,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = await canvas.findByRole('link', { name: /^Parallel worlds.*000205$/ });
    await expect(first).toHaveAccessibleDescription(
      [m.subject_work_tag_spoiler_level({ level: 1 }), m.subject_source_tag_weight_value({ value: '1.8' })].join(' '),
    );
    const other = canvas.getByRole('link', { name: /^Parallel worlds.*000206$/ });
    await expect(other).not.toHaveAccessibleDescription();
    await expect(other).toHaveAttribute('href', expect.stringContaining(statement(6).id));
    const inspect = canvas.getByRole('link', {
      name: (name) => name.startsWith(m.subject_classification_statement()) && name.endsWith('000206'),
    });
    await expect(inspect).toHaveAttribute('href', expect.stringContaining('statement=' + statement(6).id));
    const meaningsForTags = canvas.getAllByRole('button', { name: m.subject_classification_meaning_show() });
    await expect(meaningsForTags).toHaveLength(2);
    const opener = meaningsForTags[1]!;
    await expect(opener).toHaveAccessibleDescription(/Time loop.*000101$/);
    await userEvent.click(meaningsForTags[0]!);
    await userEvent.click(opener);
    await expect(await canvas.findByText(meanings[1][1], {}, { timeout: 4000 })).toBeVisible();
    await expect(canvas.getByText(meanings[0][0])).toBeVisible();
    await expect(canvas.queryByText('Hidden endings')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(opener).toHaveFocus());
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByText(meanings[0][0])).toBeVisible();
  },
};

export const AssessTags: Story = {
  render: (args) => <AssessmentReading args={args} />,
};

const hidden = work(Array.from({ length: 12 }, (_, index) => statement(index + 2, undefined, 2)));
const laterCursor = 'genre +/=%13';
const browseWindow: ClassificationWindowReader = async ({ property, cursor }) => {
  if (property !== 'schema:genre') return { statements: [], related: {}, next: null };
  const assertions = cursor === null ? hidden : work([statement(0), statement(1), statement(15)]);
  return {
    statements: assertions.statements[property]!,
    related: homonyms,
    next: cursor === null ? laterCursor : null,
  };
};

/** The current Subject has only the first twelve genre assertions. No other page is in the reading. */
export const BrowseByCategory: Story = {
  ...AssessTags,
  args: {
    subject: { ...hidden, relationCounts: {} },
    related: {},
    currentHref: `/en/subjects/${subjectId}/the-summer-we-remember/details#work-tags`,
    readWindow: browseWindow,
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const browse = await canvas.findByRole('combobox', { name: m.subject_work_tag_browse() });
    await expect(canvas.queryAllByRole('link', { name: /^Time loop/ })).toHaveLength(0);
    await userEvent.click(browse);
    const genre = pageText(args.definitions!.properties['schema:genre']!.labels, getLocale()).text;
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: genre }));
    await expect((await canvas.findAllByRole('link', { name: /^Time loop/ }))[0]).toBeVisible();
    await expect(canvas.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_classification_assessment() }));
    await userEvent.click(canvas.getByRole('button', { name: /Time loop.*000101$/ }));
    await expect(
      await canvas.findByRole('radio', { name: m.subject_classification_assessment_oppose() }),
    ).toBeChecked();
    await expect(canvas.getByRole('checkbox')).toBeChecked();
  },
};

export const TimeLoopVote: Story = {
  ...AssessTags,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const show = await canvas.findByRole('button', {
      name: m.subject_classification_meaning_show(),
      description: /Time loop.*000101$/,
    });
    await userEvent.click(show);
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment() }));
    await userEvent.click(canvas.getByRole('button', { name: /Time loop.*000101$/ }));
    const ballot = within(await canvas.findByRole('region', { name: /Time loop.*000101$/ }));
    await expect(await ballot.findByText(meanings[1][1], {}, { timeout: 4000 })).toBeVisible();
    await expect(
      await ballot.findByRole('radio', { name: m.subject_classification_assessment_oppose() }),
    ).toBeChecked();
    await expect(ballot.getByRole('checkbox')).toBeChecked();
    await expect(canvasElement.querySelector('[data-assessment="draft"]')).toBeNull();
  },
};

export const InterruptedPendingChange: Story = {
  render: (args) => <AssessmentReading args={args} pendingChange />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_classification_assessment() }));
    await userEvent.click(canvas.getAllByRole('button', { name: /Time loop/ })[1]!);
    await expect(await canvas.findByText(m.subject_classification_assessment_pending())).toBeVisible();
    await userEvent.click(canvas.getByRole('radio', { name: m.subject_classification_assessment_support() }));
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_change() }));
    await expect(await canvas.findByText(m.subject_classification_assessment_uncertain())).toBeVisible();
    await expect(canvas.getByText(m.own_classifications_snapshot_pending())).toBeVisible();
    await expect(canvas.queryByText(m.subject_classification_assessment_pending())).toBeNull();
  },
};

export const CompareChangedBallot: Story = {
  render: (args) => <AssessmentReading args={args} competing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_classification_assessment() }));
    await userEvent.click(canvas.getAllByRole('button', { name: /Time loop/ })[1]!);
    await userEvent.click(await canvas.findByRole('radio', { name: m.subject_classification_assessment_support() }));
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_change() }));
    await expect(
      await canvas.findByRole('radio', { name: m.subject_classification_assessment_support() }),
    ).toBeChecked();
    await expect(canvas.getByText(m.subject_classification_assessment_conflict())).toBeVisible();
    await expect(canvasElement.querySelector('[data-assessment="saved"]')).toHaveTextContent(
      m.subject_classification_assessment_no_flag(),
    );
    await expect(canvasElement.querySelector('[data-assessment="draft"]')).toHaveTextContent(
      m.subject_classification_assessment_own_lie(),
    );
  },
};

export const ChangeFlaggedVote: Story = {
  ...AssessTags,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_classification_assessment() }));
    const choices = canvas.getAllByRole('button', { name: /Time loop/ });
    await userEvent.click(choices[1]!);
    await userEvent.click(await canvas.findByRole('radio', { name: m.subject_classification_assessment_support() }));
    const saved = canvasElement.querySelector('[data-assessment="saved"]');
    const draft = canvasElement.querySelector('[data-assessment="draft"]');
    await expect(saved).toHaveTextContent(m.subject_classification_assessment_oppose());
    await expect(draft).toHaveTextContent(m.subject_classification_assessment_support());
    await expect(draft).toHaveTextContent(m.subject_classification_assessment_own_lie());
    await expect(canvas.getByRole('checkbox')).toHaveAccessibleDescription(
      m.subject_classification_assessment_flag_kept(),
    );
    await userEvent.click(canvas.getByRole('checkbox'));
    await expect(canvas.getByRole('checkbox')).toHaveAccessibleDescription(
      m.subject_classification_assessment_flag_help(),
    );
    await expect(draft).toHaveTextContent(m.subject_classification_assessment_no_flag());
    await expect(saved).toHaveTextContent(m.subject_classification_assessment_own_lie());
  },
};

export const CheckMeaningWhileEditing: Story = {
  ...AssessTags,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const show = m.subject_classification_meaning_show();
    await userEvent.click((await canvas.findAllByRole('button', { name: show }))[0]!);
    await expect(await canvas.findByText(meanings[0][0])).toBeVisible();
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_classification_assessment() }));
    const choices = canvas.getAllByRole('button', { name: /Time loop/ });
    await userEvent.click(choices[0]!);
    const oppose = await canvas.findByRole('radio', { name: m.subject_classification_assessment_oppose() });
    await userEvent.click(oppose);
    const ballot = within(canvas.getByRole('region', { name: /Time loop.*000100$/ }));
    await expect(ballot.getByText(meanings[0][0])).toBeVisible();
    await expect(ballot.getByText(meanings[0][1])).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: show }));
    await expect(await canvas.findByText(meanings[1][1], {}, { timeout: 4000 })).toBeVisible();
    await expect(canvas.queryByText('Hidden endings')).toBeNull();
    await expect(oppose).toBeChecked();
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_discard() }));
    await userEvent.click(choices[1]!);
    const second = within(await canvas.findByRole('region', { name: /Time loop.*000101$/ }));
    await expect(second.getByText(meanings[1][1])).toBeVisible();
    await expect(second.queryByText(meanings[0][0])).toBeNull();
    await expect(canvas.getByText(meanings[0][0])).toBeVisible();
  },
};

export const ReturnAfterWithdrawal: Story = {
  ...AssessTags,
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.subject_classification_assessment() }));
    const second = canvas.getByRole('button', { name: /Time loop.*000101$/ });
    await userEvent.click(second);
    const inventory = { name: m.own_classifications_title() };
    const target = await canvas.findByRole('link', inventory);
    await expect(target).toHaveAttribute('href', expect.stringContaining('selectedAssociationId=' + statement(1).id));
    const withdraw = { name: m.subject_classification_assessment_withdraw() };
    await userEvent.click(canvas.getByRole('button', withdraw));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.getByRole('button', withdraw)).toHaveFocus());
    await expect(canvas.getByRole('checkbox')).toBeChecked();
    await userEvent.click(canvas.getByRole('button', withdraw));
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_confirm() }));
    await expect(await canvas.findByText(m.subject_classification_assessment_withdrawn())).toBeVisible();
    await expect(canvas.getByRole('link', inventory)).toHaveAttribute(
      'href',
      `/${getLocale()}/library/classification-assessments`,
    );
    await expect(canvas.queryByRole('radio', { checked: true })).toBeNull();
    await expect(canvas.getByRole('checkbox')).not.toBeChecked();
    await expect(second).toHaveAttribute('aria-expanded', 'true');
  },
};

export const AssessFromLaterPage: Story = {
  ...AssessTags,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tag = await canvas.findByRole('link', { name: 'Lost letters' });
    await expect(tag).toHaveAttribute('href', expect.stringContaining(statement(13).id));
    await expect(canvas.queryByText(labels[14]!)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment() }));
    await userEvent.click(canvas.getByRole('button', { name: /Lost letters/ }));
    const oppose = await canvas.findByRole('radio', { name: m.subject_classification_assessment_oppose() });
    await expect(oppose).not.toBeChecked();
    await userEvent.click(oppose);
    await userEvent.click(canvas.getByRole('button', { name: m.subject_classification_assessment_submit() }));
    await expect(await canvas.findByText(m.subject_classification_assessment_saved())).toBeVisible();
    await expect(canvasElement.querySelector('[data-assessment="saved"]')).toHaveTextContent(
      m.subject_classification_assessment_oppose(),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.library_window_number({ page: 1 }) }));
    const choices = canvas.getAllByRole('button', { name: /Time loop/ });
    await userEvent.click(choices[1]!);
    await expect(await canvas.findByRole('checkbox')).toBeChecked();
    await userEvent.click(choices[0]!);
    await expect(await canvas.findByRole('checkbox')).not.toBeChecked();
    await expect(canvas.queryByRole('radio', { checked: true })).toBeNull();
  },
  args: {
    currentHref:
      '/en/subjects/' +
      subjectId +
      '/the-summer-we-remember/details#work-tags?property=schema%3Agenre&statement=' +
      statement(13).id +
      '&spoiler=0',
  },
};
