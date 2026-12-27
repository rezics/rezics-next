import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ClassificationReaderContext } from '../../../features/pages/subject-classification-assessment-view';
import { SubjectConceptTags } from '../../../features/pages/subject-slots';
import type { Related, Subject } from '../../../subject/read-contract';
import type { Release } from '@rezics/definitions';
import recordedRelease from '../../../kernel/recorded/definitions-release.json';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageStory, PatternStory, pagePaths, pageReady } from '../../page';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { BookStory, bookReady } from '../../support/book-showcase-story';
import { changeBookRatingElsewhere } from '../../../kernel/fake/book-showcase';
import { expectSubjectPointerTarget } from '../subject-pointer-target';
import { RatingControlView } from '../../../features/pages/rating-control';
import { RatingRecoveryView, type RatingAnswerRecovery } from '../../../ratings/answer-recovery';
import type { QuestionBoundRatingInput } from '../../../features/pages/rating-actions';
import { RatingsView } from '../../../features/pages/subject-ratings-view';
import { GLOBAL, type PublicFigure, type Ratings } from '../../../features/pages/subject-ratings';
import {
  independentSourceStatistics,
  ratingPopulationRealms,
  selectRatingsFixture,
  ratingsFixtures,
  standardRatingQuestion,
} from '../../../kernel/fake/ratings';
import { subjectRatingQuery } from '../../../features/pages/subject-queries';
import { useSubjectPersonalReader } from '../../../features/pages/subject-personal-reader';
import { useSession } from '../../../session/query';
import recordedSubject from '../../../kernel/recorded/subject.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';

const ready = ratingsFixtures['subject-ratings-global'].preview;
const subject = '00000000-0000-4000-8000-000000000001';

function Figures({
  figure,
  imported = false,
  data = ready,
}: {
  figure?: PublicFigure;
  imported?: boolean;
  data?: Ratings;
}) {
  const locale = getLocale();
  return (
    <main className="mx-auto max-w-3xl space-y-8 p-4 sm:p-6">
      <RatingsView
        id="ratings"
        subject={subject}
        locale={locale}
        data={{
          ...data,
          figure: figure ?? data.figure,
          statistics: imported ? ratingsFixtures['subject-ratings-imported'].preview.statistics : data.statistics,
        }}
      />
    </main>
  );
}

function Vote({ failed = false, pending = false }: { failed?: boolean; pending?: boolean }) {
  const [units, setUnits] = useState<number | null>(pending ? 15 : null);
  const [audience, setAudience] = useState<'private' | 'public'>('private');
  const [failure, setFailure] = useState<string | null>(null);
  const locale = getLocale();
  return (
    <div className="mx-auto max-w-lg p-4 sm:p-6">
      <RatingControlView
        question={standardRatingQuestion}
        subjectId={subject}
        locale={locale}
        returnTo={`/${locale}/subjects/${subject}/kokoro`}
        state={{ kind: 'ready', units, audience }}
        pending={pending}
        failure={failure}
        onSet={(value, nextAudience) => {
          if (failed) setFailure(m.subject_rating_control_error());
          else {
            setUnits(value);
            setAudience(nextAudience);
          }
        }}
        onClear={() => setUnits(null)}
      />
    </div>
  );
}

async function expectComfortableAction(action: HTMLElement) {
  const bounds = action.getBoundingClientRect();
  await expect(bounds.height).toBeGreaterThanOrEqual(28);
  if (!action.matches(':disabled')) await expectSubjectPointerTarget(action);
  await expect(getComputedStyle(action).whiteSpace).toBe('normal');

  // Exercise the current translated copy in a narrow column without replacing its accessible name.
  const maxWidth = action.style.maxWidth;
  try {
    action.style.maxWidth = '4rem';
    const box = action.getBoundingClientRect();
    const label = action.ownerDocument.createRange();
    label.selectNodeContents(action);
    const text = label.getBoundingClientRect();
    await expect(text.left).toBeGreaterThanOrEqual(box.left);
    await expect(text.right).toBeLessThanOrEqual(box.right);
    await expect(text.top).toBeGreaterThanOrEqual(box.top);
    await expect(text.bottom).toBeLessThanOrEqual(box.bottom);
    await expect(box.height).toBeGreaterThanOrEqual(28);
  } finally {
    action.style.maxWidth = maxWidth;
  }
}

async function expectKeyboardFocus(action: HTMLElement) {
  await expect(action).toHaveFocus();
  await expect(action.matches(':focus-visible')).toBe(true);
  const style = getComputedStyle(action);
  await expect(Number.parseFloat(style.outlineWidth)).toBeGreaterThanOrEqual(2);
  await expect(style.outlineStyle).toBe('solid');
}

const meta = {
  title: 'Subjects/Library and Rating/Subject Rating',
  id: 'patterns-subjects-subject-rating',
  component: Figures,
  parameters: { layout: 'fullscreen' },
  render: () => <Figures />,
} satisfies Meta<typeof Figures>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {
  render: () => <PageStory visitor="Signed Out" path={pagePaths.subject} ratingsFixture="subject-ratings-global" />,
  play: async (context) => {
    await pageReady(context);
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-slot="work-rating-headline"]')).toHaveTextContent(/8[.,]40/),
    );
  },
};

export const RealmReviews: Story = {
  render: () => <BookStory realm member={false} />,
};

export const Pending: Story = {
  tags: ['!dev'],
  render: () => <Figures figure={{ ...ready.figure, count: 0, state: 'updating', mean: null, score: null }} />,
};
export const BelowThreshold: Story = {
  render: () => (
    <PageStory visitor="Signed Out" path={pagePaths.subject} ratingsFixture="subject-ratings-below-threshold" />
  ),
};
export const Empty: Story = {
  tags: ['!dev'],
  render: () => <Figures figure={{ ...ready.figure, count: 0, state: 'insufficient_data', mean: null, score: null }} />,
};
export const PublishedZero: Story = {
  tags: ['!dev'],
  render: () => <Figures figure={{ ...ready.figure, mean: 0, score: null }} />,
};
export const FirstRating: Story = {
  render: () => (
    <Figures
      data={{
        ...ratingsFixtures['subject-ratings-below-threshold'].preview,
        figure: { ...ready.figure, count: 1, state: 'insufficient_data', mean: null, score: null },
        figures: [{ population: GLOBAL, count: 1, remaining: 4 }],
        statistics: [{ ...independentSourceStatistics[0]!, count: 1, mean: 8 }, independentSourceStatistics[1]!],
      }}
    />
  ),
};

export const Imported: Story = {
  tags: ['!dev'],
  render: () => <Figures imported />,
};
const observation = { kind: 'unversioned', digest: 'ab'.repeat(32) } as const;
const record = { ...independentSourceStatistics[0]!, observation };
export const ImportedRecord: Story = {
  render: () => <Figures data={{ ...ready, statistics: [record] }} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: m.rating_source_details() }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(
      dialog.getByRole('link', { name: m.subject_classification_source_record({ record: record.sourceRecordId }) }),
    ).toHaveAttribute('href', expect.stringContaining(observation.digest));
    await waitFor(() => expect(dialog.getByText(observation.digest)).toBeVisible());
  },
};

const associationIds = ['00000000-0000-8000-8000-000000000031', '00000000-0000-8000-8000-000000000032'];
const targets = associationIds.map((_, index) => '00000000-0000-8000-8000-00000000004' + index);
const taggedWork = {
  id: subject,
  type: 'schema:Book',
  context: PAGE_GLOBAL_CONTEXT,
  revision: 1,
  release: 'example',
  labels: { en: 'The Left Hand of Darkness' },
  statements: {
    'schema:keywords': associationIds.map((id, index) => ({
      id,
      rank: 'normal',
      property: { id: 'schema:keywords', data_type: 'wikibase-item' },
      value: { type: 'value', content: targets[index] },
      qualifiers: [],
      references: [],
      rezics: { release: 'example', revision: 1 },
    })),
  },
} as unknown as Subject;
const concepts = Object.fromEntries(
  targets.map((target) => [target, { type: 'skos:Concept', labels: { en: 'Science fiction' } }]),
) as Related;
export const SimilarClassifications: Story = {
  render: () => (
    <main className="mx-auto max-w-3xl p-4 sm:p-6">
      <ClassificationReaderContext.Provider
        value={{
          session: 'signed-out',
          reader: null,
          csrfToken: null,
          transport: {
            read: async ({ identity }) => ({
              reader: null,
              identity,
              own: { kind: 'signed-out' },
              aggregate: {
                kind: 'ready',
                value: {
                  associationId: identity.associationId,
                  state: 'suppressed',
                  pending: 'unknown',
                },
              },
              cost: { nativeCalls: 0, valuesProcessed: 1, bytesRetained: 0 },
            }),
            write: async () => {
              throw new Error('Signed-out readers cannot vote');
            },
          },
        }}
      >
        <SubjectConceptTags
          subject={taggedWork}
          related={concepts}
          definitions={recordedRelease.release as unknown as Release}
          locale={getLocale()}
          spoilerThreshold={0}
          standalone
        />
      </ClassificationReaderContext.Provider>
    </main>
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const links = view.getAllByRole('link', { name: /Science fiction/ });
    await expect(links).toHaveLength(2);
    await expect(links[1]).toHaveTextContent(shortenIdentifier(targets[1]!));
    await userEvent.click(view.getByRole('button', { name: m.subject_classification_assessment() }));
    const choice = view.getAllByRole('button', { name: /Science fiction/ })[1]!;
    await userEvent.click(choice);
    await expect(choice).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(view.getByText(m.subject_classification_assessment_provenance()));
    await expect(view.getByText(associationIds[1]!)).toBeVisible();
    await expect(view.queryByText(associationIds[0]!)).toBeNull();
    await expect(view.getByText(m.subject_classification_assessment_signed_out())).toHaveAttribute(
      'href',
      expect.stringContaining(associationIds[1]!),
    );
  },
};

export const Unavailable: Story = {
  tags: ['!dev'],
  render: () => (
    <div className="p-4">
      <RatingsView data={null} id="ratings" subject={subject} locale={getLocale()} />
    </div>
  ),
};
export const SaveClearZero: Story = {
  render: () => <Vote />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const save = view.getByRole('button', { name: m.subject_rating_control_save() });
    const clear = view.getByRole('button', { name: m.subject_rating_control_clear() });
    await expectComfortableAction(save);
    await expectComfortableAction(clear);
    await expect(save).toBeDisabled();
    await expect(clear).toBeDisabled();
    const slider = await view.findByRole('slider', { name: standardRatingQuestion.label });
    await userEvent.tab();
    await expect(slider).toHaveFocus();
    await userEvent.keyboard('{Home}');
    await expect(slider).toHaveAttribute('aria-valuenow', '0');
    await userEvent.keyboard('{ArrowRight}');
    await expect(slider).toHaveAttribute('aria-valuenow', '1');
    await expect(slider).toHaveAttribute('aria-valuetext', `${new Intl.NumberFormat(getLocale()).format(0.5)} / 10`);
    await userEvent.keyboard('{Home}');
    await userEvent.tab();
    await expect(view.getByRole('button', { name: /^0\s*\/10$/ })).toHaveFocus();
    await userEvent.tab();
    const audience = view.getByRole('combobox', { name: m.rating_visibility() });
    await expect(audience).toHaveFocus();
    await userEvent.tab();
    await expectKeyboardFocus(save);
    await expectSubjectPointerTarget(save);
    await userEvent.keyboard('{Enter}');
    await expect(clear).toBeEnabled();
    await expect(slider).toHaveAttribute('aria-valuenow', '0');
    await expect(save).toBeDisabled();
    // Simulated Tab needs a starting node after the browser blurs the disabled Save button.
    audience.focus();
    await expect(audience).toHaveFocus();
    await userEvent.keyboard('{Backspace}');
    await expect(clear).toBeEnabled();
    await userEvent.tab();
    await expectKeyboardFocus(clear);
    await expectSubjectPointerTarget(clear);
    await userEvent.keyboard('{Enter}');
    await expect(view.getByText(m.subject_rating_control_unrated())).toBeVisible();
  },
};
export const SignedOut: Story = {
  render: () => (
    <div className="mx-auto max-w-lg p-4 sm:p-6">
      <RatingControlView
        question={standardRatingQuestion}
        subjectId={subject}
        locale={getLocale()}
        returnTo={`/${getLocale()}/subjects/${subject}/kokoro`}
        state={{ kind: 'signed-out' }}
        pending={false}
        failure={null}
        onSet={() => {}}
        onClear={() => {}}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const signIn = within(canvasElement).getByRole('link', { name: m.work_rating_rate() });
    await expect(signIn).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/subjects/${subject}/kokoro`)}`,
    );
    await expectComfortableAction(signIn);
    await userEvent.tab();
    await expectKeyboardFocus(signIn);
  },
};
export const Saving: Story = {
  render: () => <Vote pending />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(canvasElement.querySelector('[data-slot="rating-control-reserved"]')).toHaveAttribute(
      'aria-busy',
      'true',
    );
    await expect(view.getByRole('slider')).toBeDisabled();
    await expect(view.getByRole('slider')).toHaveAttribute('aria-valuenow', '15');
    for (const name of [m.subject_rating_control_save(), m.subject_rating_control_clear()]) {
      const action = view.getByRole('button', { name });
      await expect(action).toBeDisabled();
      await expectComfortableAction(action);
    }
  },
};
export const SaveFailure: Story = {
  render: () => <Vote failed />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    view.getByRole('slider').focus();
    await userEvent.keyboard('{Home}');
    await userEvent.click(view.getByRole('button', { name: m.subject_rating_control_save() }));
    await expect(view.getByText(m.subject_rating_control_error())).toHaveAttribute('role', 'status');
    await expect(view.getByRole('button', { name: m.subject_rating_control_clear() })).toBeDisabled();
  },
};
// Illustrative native-format command and own-answer payloads; these states make no connected-delivery claim.
function UncertainVote({
  units = 15,
  initialReading = { kind: 'idle' },
}: {
  units?: number | null;
  initialReading?: RatingAnswerRecovery;
}) {
  const locale = getLocale();
  const [original] = useState<QuestionBoundRatingInput>(() => ({
    subjectId: subject,
    units,
    ...(units === null ? {} : { audience: 'private' }),
    idempotencyKey: '00000000-0000-4000-8000-000000000002',
    expectedReader: 'illustrative-reader',
    expectedCredential: 'illustrative-credential',
    question: {
      id: standardRatingQuestion.id,
      revision: standardRatingQuestion.revision,
      grain: standardRatingQuestion.grain,
      meaning: standardRatingQuestion.meaning ?? standardRatingQuestion.label,
      scale: standardRatingQuestion.scale,
    },
  }));
  const [own, setOwn] = useState({ reader: original.expectedReader, kind: 'ready' as const, units });
  const [unresolved, setUnresolved] = useState(true);
  const [reading, setReading] = useState(initialReading);
  return (
    <div className="mx-auto max-w-lg space-y-3 p-4 sm:p-6">
      <RatingControlView
        question={standardRatingQuestion}
        subjectId={subject}
        locale={locale}
        returnTo={`/${locale}/subjects/${subject}/kokoro`}
        state={own}
        pending={reading.kind === 'loading'}
        preserveDraft={unresolved}
        recovering={unresolved}
        failure={null}
        onSet={(value) => {
          setOwn({ ...own, units: value });
          setUnresolved(false);
        }}
        onClear={() => {
          setOwn({ ...own, units: null });
          setUnresolved(false);
        }}
      />
      {unresolved && (
        <RatingRecoveryView
          original={original}
          currentScale={standardRatingQuestion.scale}
          locale={locale}
          pending={false}
          reading={reading}
          onRetry={() => setUnresolved(false)}
          onRead={() =>
            setReading({ kind: 'ready', units: own.units, ...(own.units === null ? {} : { audience: 'private' }) })
          }
        />
      )}
    </div>
  );
}

export const UncertainSave: Story = {
  render: () => <UncertainVote />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText(m.subject_rating_control_uncertain())).toHaveAttribute('role', 'status');
    const retry = view.getByRole('button', { name: m.subject_rating_control_retry_save() });
    const read = view.getByRole('button', { name: m.subject_rating_control_read_current() });
    await expectComfortableAction(retry);
    await expectComfortableAction(read);
    await expect(view.queryByRole('button', { name: m.subject_rating_control_save() })).toBeNull();
    read.focus();
    await expectKeyboardFocus(read);
    await userEvent.keyboard('{Enter}');
    await expect(view.getByText(m.subject_rating_control_read_separate())).toBeVisible();
    await expect(retry).toBeEnabled();
    await expect(view.getByText(m.subject_rating_control_uncertain())).toHaveAttribute('role', 'status');
  },
};
export const UncertainClear: Story = {
  render: () => <UncertainVote units={null} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expectComfortableAction(view.getByRole('button', { name: m.subject_rating_control_retry_clear() }));
    await expect(view.queryByRole('button', { name: m.subject_rating_control_clear() })).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.subject_rating_control_read_current() }));
    await expect(view.getByText(m.subject_rating_control_current_clear())).toBeVisible();
    await expect(view.getByRole('button', { name: m.subject_rating_control_retry_clear() })).toBeEnabled();
  },
};
export const CurrentAnswerDiffers: Story = {
  render: () => <UncertainVote initialReading={{ kind: 'ready', units: 0, audience: 'public' }} />,
};
export const CurrentAnswerUnavailable: Story = {
  render: () => <UncertainVote initialReading={{ kind: 'unavailable' }} />,
};
export const ReadingCurrentAnswer: Story = {
  render: () => <UncertainVote initialReading={{ kind: 'loading' }} />,
};
export const StaleReview: Story = {
  name: 'Another tab changed the overall rating',
  render: () => <BookStory />,
  play: async (context) => {
    await bookReady(context);
    const { canvasElement } = context;
    const trigger = await waitFor(() => {
      const button = canvasElement.querySelector<HTMLElement>(
        '[data-slot="subject-primary-actions"] [data-slot="personal-rating-trigger"]',
      );
      expect(button).toBeVisible();
      return button!;
    });
    await userEvent.click(trigger);
    const panel = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.subject_rating_control_label(),
    });
    const editor = within(panel);
    const slider = editor.getByRole('slider');
    await expect(slider).toHaveAttribute('aria-valuenow', '17');
    slider.focus();
    await userEvent.keyboard('{End}');
    const other = changeBookRatingElsewhere(standardRatingQuestion.id, 12);
    await userEvent.click(editor.getByRole('button', { name: m.subject_rating_control_save() }));
    const refresh = await editor.findByRole('button', { name: m.rating_conflict_reload() });
    await expect(refresh).toHaveFocus();
    await expect(editor.queryByRole('button', { name: m.subject_rating_control_retry_save() })).toBeNull();
    await expect(other.writes.map((write) => write.revision)).toEqual([1]);
    await expect(other.current()).toMatchObject({ units: 12, revision: 2, audience: 'public' });
  },
};

// Retained illustrative presentation data; connected directory stories below use the actual route and BFF.
const suppliedContexts: Ratings = {
  ...ready,
  realms: [
    { id: GLOBAL, name: 'Duplicate Global must be omitted' },
    ...[
      'French and English editions reading circle',
      'Children’s books in translation',
      'Night Shift Translators',
      'Hearth and Skillet',
      'The Quiet Novel Club',
      'Weekend Readers',
      'Small Press Discussion',
      'Archive Readers',
    ].map((name, index) => ({ id: `supplied-context-${index}`, name })),
  ],
  figures: [
    ...ready.figures,
    ...[40, 30, 20, 10, 8, 6, 3, 0].map((count, index) => ({
      population: `supplied-context-${index}`,
      count,
      ...(count >= 5 ? { mean: [16, 18, 15, 17, 14, 19][index]! } : count ? { remaining: 5 - count } : {}),
    })),
  ],
};

export const ManySuppliedContexts: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.subject}
      ratings={suppliedContexts}
      ratingsFixture="subject-ratings-global"
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByText(m.rating_source_details()));
    await expect(canvasElement.querySelector('[data-slot="work-rating-headline"]')).toHaveAttribute(
      'href',
      expect.stringContaining('/reviews'),
    );
    const comparisons = await view.findByText(m.subject_ratings_comparisons());
    await waitFor(() => expect(comparisons).toBeVisible());
    await userEvent.click(comparisons);
    await expect(canvasElement.querySelectorAll('[data-slot="rating-comparison"]')).toHaveLength(5);
    await expect(view.queryByText('Duplicate Global must be omitted')).not.toBeInTheDocument();
    const more = view.getByRole('button', { name: m.subject_ratings_more_comparisons({ count: '3' }) });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    await expect(canvasElement.querySelectorAll('[data-slot="rating-comparison"]')).toHaveLength(8);
    await expect(view.getByText('Archive Readers')).toBeVisible();
    await expect(view.getByText(m.subject_ratings_remaining({ count: '2' }))).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.subject_ratings_fewer_comparisons() }));
    await expect(canvasElement.querySelectorAll('[data-slot="rating-comparison"]')).toHaveLength(5);
  },
};

export const ContextStates: Story = {
  render: () => (
    <Figures
      data={{
        ...ready,
        realms: [
          { id: 'missing', name: 'Archive Readers' },
          { id: 'empty', name: 'The Quiet Novel Club' },
          { id: 'first', name: 'Small Press Discussion' },
          { id: 'threshold', name: 'Night Shift Translators' },
          { id: 'almost', name: 'Weekend Readers' },
          { id: 'updating', name: 'Hearth and Skillet' },
        ],
        figures: [
          ...ready.figures,
          { population: 'empty', count: 0 },
          { population: 'first', count: 1, remaining: 4 },
          { population: 'threshold', count: 3, remaining: 2 },
          { population: 'almost', count: 4, remaining: 1 },
          { population: 'updating', count: 12, mean: 17, freshness: { asOf: null, updating: true } },
        ],
      }}
    />
  ),
};

export const AllZeroDistribution: Story = {
  tags: ['!dev'],
  render: () => (
    <Figures
      data={{
        ...ready,
        figures: ready.figures.map((item) => ({ ...item, histogram: Array.from({ length: 21 }, () => 0) })),
      }}
    />
  ),
};

export const UpdatingDistribution: Story = {
  tags: ['!dev'],
  render: () => (
    <Figures
      data={{
        ...ready,
        figures: ready.figures.map((item) => ({ ...item, freshness: { asOf: null, updating: true } })),
      }}
    />
  ),
};

export const MissingDistribution: Story = {
  tags: ['!dev'],
  render: () => <Figures data={{ ...ready, figures: [] }} />,
};

export const SteppedDistribution: Story = {
  tags: ['!dev'],
  render: () => (
    <Figures
      data={{
        ...ready,
        question: { ...ready.question, revision: 7, scale: { min: 0, max: 40, displayStep: 4 } },
        figure: { ...ready.figure, scale: { min: 0, max: 40, displayStep: 4 } },
        figures: [
          {
            population: GLOBAL,
            count: ready.figure.count,
            mean: 33.6,
            histogram: [0, 0, 0, 0, 0, 0, 0, 100, 600, 500, 3],
          },
        ],
      }}
    />
  ),
};

async function exploreRatings(context: { canvasElement: HTMLElement }) {
  await pageReady(context);
  const details = await waitFor(() => {
    const summary = context.canvasElement.querySelector<HTMLElement>(
      '[data-slot="work-ratings"] [data-slot="work-rating-details"] > summary',
    );
    if (!summary) throw new Error('Waiting for the member rating sources');
    return summary;
  });
  await userEvent.click(details);
}

export const PopulationChooser: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.subject} ratingsFixture="subject-ratings-realms" />,
  play: async (context) => {
    await exploreRatings(context);
    const view = within(context.canvasElement);
    const first = await view.findByRole('checkbox', { name: 'The Quiet Novel Club' });
    await expect(view.getByRole('group', { name: m.rating_population_choose() })).toContainElement(first);
    first.focus();
    await userEvent.keyboard(' ');
    await expect(first).toBeChecked();
    await userEvent.tab();
    await expect(view.getByRole('checkbox', { name: 'Night Shift Translators' })).toHaveFocus();
    await userEvent.click(view.getByRole('checkbox', { name: 'Night Shift Translators' }));
    const twins = view.getAllByRole('checkbox', { name: /Small Press Discussion/ });
    await expect(twins).toHaveLength(2);
    for (const twin of twins) await userEvent.click(twin);
    await waitFor(() =>
      expect(context.canvasElement.querySelectorAll('[data-slot="rating-comparison"]')).toHaveLength(4),
    );
    const last = ratingPopulationRealms[5]!;
    const name = last.name + ' · ' + shortenIdentifier(last.id);
    const remove = view.getByRole('button', { name: m.rating_population_remove({ name }) });
    await userEvent.click(remove);
    await expect(twins[0]).toBeChecked();
    await expect(twins[1]).not.toBeChecked();
    await expect(view.getByText(m.rating_population_choose())).toHaveFocus();
    const next = view.getByRole('button', { name: m.rating_population_next() });
    await expect(next).toBeDisabled();
    await expect(context.canvasElement.querySelector('[data-slot="work-rating-headline"]')).toBeVisible();
    await expect(context.canvasElement.scrollWidth).toBeLessThanOrEqual(context.canvasElement.clientWidth);
  },
};
export const SparsePopulationPage: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.subject} ratingsFixture="subject-ratings-sparse" />,
  play: async (context) => {
    await exploreRatings(context);
    const view = within(context.canvasElement);
    await waitFor(() => expect(view.getByText(m.rating_population_empty_page())).toBeVisible());
    const next = view.getByRole('button', { name: m.rating_population_next() });

    next.focus();
    await userEvent.keyboard('{Enter}');
    const first = await view.findByRole('checkbox', { name: 'The Quiet Novel Club' });
    await expect(first).toHaveFocus();
    await userEvent.click(view.getByRole('button', { name: m.rating_population_restart() }));
    await waitFor(() => expect(view.getByText(m.rating_population_empty_page())).toBeVisible());
  },
};
export const IndependentSources: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={pagePaths.subject} ratingsFixture="subject-ratings-statistics-failed" />
  ),
  play: async (context) => {
    await exploreRatings(context);
    const view = within(context.canvasElement);
    await expect(await view.findByRole('checkbox', { name: 'The Quiet Novel Club' })).toBeEnabled();
    const figure = context.canvasElement.querySelector('[data-slot="work-ratings"]');
    const histogram = context.canvasElement.querySelector('[data-slot="rating-distribution"]');
    await expect(figure).not.toBeNull();
    await expect(histogram).not.toBeNull();

    const failure = within(context.canvasElement.querySelector<HTMLElement>('[data-source="statistics"]')!);
    const retry = failure.getByRole('button', { name: m.subject_section_retry() });
    await userEvent.click(retry);
    await expect(context.canvasElement.querySelector('[data-slot="work-ratings"]')).toBe(figure);
    await expect(context.canvasElement.querySelector('[data-slot="rating-distribution"]')).toBe(histogram);
  },
};

function RichRatingPanel() {
  const subjectId = recordedSubject.subject.id;
  const locale = getLocale();
  const session = useSession();
  const ratings = useQuery(subjectRatingQuery(subjectId, locale));
  const { ownRating, binding } = useSubjectPersonalReader({
    subjectId,
    locale,
    view: 'overview',
    session,
    includeOwnRating: true,
  });
  if (!ratings.data) return null;
  return (
    <RatingsView
      data={ratings.data}
      id="ratings"
      subject={subjectId}
      locale={locale}
      control={{
        subjectId,
        locale,
        returnTo: `/${locale}${pagePaths.subject}`,
        session: session.state,
        own: ownRating,
        ...(binding ? { binding } : {}),
      }}
    />
  );
}

// Render the detailed panel with the public and current-answer reads used by the subject page.
export const RichRatings: Story = {
  tags: ['!dev'],
  beforeEach: () => {
    selectRatingsFixture('subject-ratings-rich');
    return () => selectRatingsFixture();
  },
  render: () => (
    <PatternStory visitor="Signed In" path={pagePaths.subject}>
      <main className="mx-auto w-full max-w-5xl p-4 sm:p-6">
        <RichRatingPanel />
      </main>
    </PatternStory>
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('slider')).toHaveAttribute('aria-valuenow', '0');
    const sources = await canvas.findByRole('region', { name: m.rating_population_source_statistics() });
    await expect(sources).toBeVisible();
    await expect(within(sources).getByRole('heading', { name: 'VNDB' })).toBeVisible();
    await expect(within(sources).getByRole('heading', { name: 'Bangumi' })).toBeVisible();
    await expect(context.canvasElement.querySelector('[data-slot="rating-personal"]')).toHaveTextContent('0 / 10');
    await expect(context.canvasElement.querySelector('[data-slot="public-rating-figure"]')).toHaveTextContent('8.4');
    await expect(canvas.getByRole('button', { name: m.subject_rating_control_clear() })).toBeEnabled();
  },
};

export const MultipleIndependentSources: Story = {
  tags: ['!dev'],
  render: () => <Figures data={{ ...ready, own: 0, statistics: independentSourceStatistics }} />,
  play: async ({ canvasElement }) => {
    const sources = canvasElement.querySelector<HTMLElement>('[data-slot="rating-imported"]')!;
    await expect(sources.closest('details')).toBeNull();
    await expect(sources.querySelectorAll('[data-slot="imported-score"]')).toHaveLength(2);
    await expect(canvasElement.querySelector('[data-slot="own-rating"]')).toHaveTextContent('0 / 10');
  },
};

export const FigureUnavailableSourcesRemain: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={pagePaths.subject} ratingsFixture="subject-ratings-figure-unavailable" />
  ),
  play: async (context) => {
    await exploreRatings(context);
    await waitFor(() => expect(context.canvasElement.querySelectorAll('[data-slot="imported-score"]')).toHaveLength(2));
    const failed = context.canvasElement.querySelector<HTMLElement>('[data-source="figure"]')!;
    await expect(failed).toHaveAttribute('data-state', 'failed');
    await expect(within(failed).getByRole('button', { name: m.subject_section_retry() })).toBeEnabled();
  },
};
