import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import { useMemo } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PersonalAniListImportPage } from '../../../library/personal-anilist-import/page';
import { AniListImportPortContext } from '../../../library/personal-anilist-import/port';
import type {
  AniListApplyCallResult,
  AniListImportPort,
  AniListJson,
  AniListLabelReview,
  AniListPage,
  AniListQuestion,
  AniListReview,
  AniListRow,
} from '../../../library/personal-anilist-import/contract';
import { QUESTION } from '../../../features/pages/subject-ratings';
import { reviewMedia } from '../../../kernel/fixtures/collection-showcase';
import { cataloguePreviews } from './catalogue';
import { PageStory, PatternStory } from '../../page';

type CleanupState = 'unknown' | 'unavailable';

type NavigationState = 'observed' | 'failed-previous' | 'retained-edge';

const owner = '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa';
const subject = '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb';
const importId = '0192f3a0-6c1e-7b2a-9d4e-00000000cccc';
const reviewIds = Array.from(
  { length: 11 },
  (_, index) => `0192f3a0-6c1e-7b2a-9d4e-${String(index + 1).padStart(12, '0')}`,
);
const titles = [reviewMedia[2]!.labels.en!, reviewMedia[3]!.labels.en!, 'Beyond the breakwater', 'The Last Crossing'];
function targetFor(ordinal: number) {
  return reviewMedia[ordinal + 2]?.id ?? subject;
}
function prepareCatalogue() {
  return cataloguePreviews({ [targetFor(0)]: reviewMedia[2]!, [targetFor(1)]: reviewMedia[3]! });
}
const sourceScores = [0, 8, 6, 0];
const existingVotes: (number | null)[] = [5, 9, null, null];

function makeSource(ordinal: number): AniListRow['source'] {
  return {
    evidence: {
      mediaId: ordinal + 1,
      status: 'CURRENT',
      score: sourceScores[ordinal % sourceScores.length]!,
      progress: 0,
      customLists: { 'Private favourites': true },
      media: { id: ordinal + 1, type: 'ANIME', title: { userPreferred: titles[ordinal % titles.length]! } },
    },
    group: null,
    identifiers: [{ source: 'anilist', externalId: String(ordinal + 1) }],
    fields: [
      { field: 'status', validity: 'valid', reason: 'Current list state.' },
      { field: 'score', validity: 'valid', reason: 'Exact imported score evidence.' },
    ],
  };
}

function row(ordinal: number, score?: AniListJson): AniListRow {
  return {
    ordinal,
    source: makeSource(ordinal),
    ...(ordinal === 0 ? { scoreLexeme: '0.00' } : {}),
    match: {
      state: ordinal === 3 ? 'unmatched' : 'matched',
      candidates: ordinal === 3 ? [] : [targetFor(ordinal)],
      fingerprint: `match-${ordinal}`,
    },
    proposal:
      ordinal === 3
        ? null
        : {
            subjectId: targetFor(ordinal),
            epoch: '1',
            pin: null,
            proposedState: 'active',
            current: { state: 'active', revision: 3, incarnationId: null },
            states: [{ id: 'active', role: 'active' }],
          },
    labelEvidence: {
      membership: 'available',
      grouping: 'custom',
      tags: 'missing',
      values: [{ key: 'customLists:Private', value: 'Private favourites', member: true, origin: 'customLists' }],
      selectable: [{ key: 'customLists:Private', value: 'Private favourites', member: true, origin: 'customLists' }],
      tagEvidence: { entry: 'missing', media: 'missing', membership: 'unavailable' },
      reason: 'Illustrative retained native label evidence',
    },
    review: null,
    started: false,
    outcome: null,
    ...(score === undefined ? {} : { currentScore: score }),
  };
}

function question(revision: number): AniListQuestion {
  return {
    id: QUESTION,
    revision,
    label: 'Overall',
    meaning: 'How strong is this work overall?',
    grain: 'work',
    scale: { min: 0, max: 20, displayStep: 1 },
  };
}

function makeJourneyPort(navigation?: NavigationState, cleanup?: CleanupState) {
  const count = navigation === 'retained-edge' ? 11 : titles.length;
  let cleanupAttempts = 0;
  let lastAfter = -1;
  let failPrevious = navigation === 'failed-previous';
  const reviews = new Map<number, AniListReview>();
  const readbacks = new Map<number, AniListJson>();
  let applyAttempts = 0;
  const questionRevision = 17;
  const labelReviews = new Map<number, AniListLabelReview>();
  const port: AniListImportPort = {
    async reviewLabels(command) {
      const ordinal = command.body.ordinal;
      const review: AniListLabelReview = {
        id: reviewIds[ordinal]!,
        subjectId: command.body.subjectId!,
        identityEpoch: '1',
        sourceDigest: 'illustrative-digest',
        matchFingerprint: `match-${ordinal}`,
        clientId: 'story-client',
        requestedBy: null,
        items: command.body.selections.map((selection, index) => ({
          key: selection.key,
          value: 'Private favourites',
          origin: 'customLists',
          member: true,
          createKey: `create-${index}`,
          assignKey: `assign-${index}`,
          target:
            'name' in selection.target
              ? { name: selection.target.name, primary: 0 }
              : { label: { id: selection.target.labelId, revision: 1 } },
        })),
      };
      labelReviews.set(ordinal, review);
      return { kind: 'labels-reviewed', ordinal, review };
    },
    async applyLabels(command) {
      return {
        kind: 'labels-applied',
        result: {
          complete: true,
          outcomes: command.body.confirmations.map(({ ordinal, reviewId }) => ({
            ordinal,
            reviewId,
            complete: true,
            items: labelReviews.get(ordinal)!.items.map((item) => ({
              key: item.key,
              status: 'applied' as const,
              label: { id: subject, revision: 1 },
              assignment: { id: importId, revision: 1 },
            })),
          })),
        },
      };
    },
    async readLabels() {
      return { kind: 'labels-read', labels: [] };
    },
    async labelTargets() {
      return { kind: 'label-targets', labels: [{ id: subject, name: 'Private favourites', revision: 1 }], next: null };
    },
    async preview() {
      return { kind: 'previewed', importId, count };
    },
    async page(command) {
      if (failPrevious && command.after < lastAfter) {
        failPrevious = false;
        return { kind: 'unavailable' };
      }
      lastAfter = command.after;
      const ordinals = Array.from({ length: count }, (_, index) => index)
        .filter((ordinal) => !navigation || ordinal > command.after)
        .slice(0, navigation === 'retained-edge' ? 1 : navigation ? 2 : count);
      const last = ordinals.at(-1);
      const page: AniListPage = {
        importId,
        header: { document: null, rawUpload: '', scoreFormat: 'POINT_10', count, cancelled: false },
        completeness: { wrapper: 'array', hasNextChunk: false, listedGroups: 0 },
        rows: ordinals.map((ordinal) => ({
          ...row(ordinal, readbacks.get(ordinal)),
          review: reviews.get(ordinal) ?? null,
          ...(labelReviews.has(ordinal) ? { labelReview: labelReviews.get(ordinal)! } : {}),
        })),
        next: navigation && last !== undefined && last < count - 1 ? last : null,
      };
      return { kind: 'page', page };
    },
    async review(command) {
      const selectedSubject = command.subjectId ?? targetFor(command.ordinal);
      const existingVote = existingVotes[command.ordinal % existingVotes.length]!;
      const rawScore = command.score
        ? {
            source: {
              present: true,
              value: sourceScores[command.ordinal % sourceScores.length]!,
              lexeme: command.ordinal === 0 ? '0.00' : null,
              scale: 'POINT_10',
              validity: 'valid',
              reason: 'Exact imported score evidence.',
            },
            action: command.score.action,
            units: command.score.action === 'vote' ? command.score.units : null,
            conversion: 'owner-selected-native-units',
            native: {
              availability: command.ordinal === 2 ? 'unavailable' : 'available',
              ...(command.ordinal === 2 ? { reason: 'atomic_guard_unavailable' } : { guard: { version: 1 } }),
              question: {
                id: QUESTION,
                revision: questionRevision,
                label: 'Overall',
                meaning: 'How strong is this work overall?',
                grain: 'work',
                minimumUnits: 0,
                maximumUnits: 20,
                stepUnits: 1,
                lifecycleState: 'active',
                lifecycleRevision: 1,
              },
              target: { subjectId: selectedSubject, identityEpoch: '1', matchFingerprint: `match-${command.ordinal}` },
              currentVote:
                command.ordinal === 2
                  ? { status: 'unavailable', reason: 'atomic_guard_unavailable' }
                  : {
                      status: 'current',
                      vote: existingVote === null ? null : { units: existingVote, revision: 2 },
                    },
              commandKey: `score-command-${command.ordinal}`,
              consentKey: `score-consent-${command.ordinal}`,
              consented: false,
            },
          }
        : undefined;
      const review: AniListReview = {
        id: reviewIds[command.ordinal]!,
        commandKey: command.key,
        clientId: 'story-client',
        requestedBy: null,
        sourceFingerprint: `source-${command.ordinal}`,
        match: { state: 'matched', candidates: [selectedSubject], fingerprint: `match-${command.ordinal}` },
        observation: {
          subjectId: selectedSubject,
          epoch: '1',
          pin: null,
          proposedState: 'active',
          current: { state: 'active', revision: 3, incarnationId: null },
          states: [{ id: 'active', role: 'active' }],
        },
        input: {
          fields: command.fields,
          replace: command.replace,
          subjectId: selectedSubject,
          ...(command.skip ? { skip: true } : {}),
          ...(command.score ? { score: command.score } : {}),
        },
        ...(rawScore ? { score: rawScore } : {}),
      };
      reviews.set(command.ordinal, review);
      return { kind: 'reviewed', ordinal: command.ordinal, review };
    },
    async apply(command): Promise<AniListApplyCallResult> {
      applyAttempts += 1;
      if (applyAttempts === 1) return { kind: 'unknown', command };
      const outcomes = command.body.confirmations.map(({ ordinal, confirmNativeVoteEffects }) => {
        const reviewed = reviews.get(ordinal);
        const hasScore = !!reviewed?.score;
        const score = reviewed?.score;
        const scoreAction = score?.action;
        const scoreUnits = score?.units;
        const scoreStatus = ordinal === 2 ? 'unavailable' : 'applied';
        if (hasScore && confirmNativeVoteEffects) {
          readbacks.set(
            ordinal,
            ordinal === 2
              ? { status: 'unavailable', reason: 'atomic_guard_unavailable' }
              : {
                  status: 'current',
                  question: { id: QUESTION, revision: questionRevision, label: 'Overall' },
                  vote: scoreAction === 'clear' ? null : { units: scoreUnits!, revision: 4 },
                },
          );
        }
        return {
          ordinal,
          status: reviewed?.input.skip
            ? ('skipped' as const)
            : ordinal === 1
              ? ('failed' as const)
              : ('applied' as const),
          retained: ['score', 'progress'],
          ...(hasScore
            ? { score: { status: scoreStatus, ...(ordinal === 2 ? { reason: 'atomic_guard_unavailable' } : {}) } }
            : {}),
        };
      });
      return { kind: 'applied', result: { outcomes, complete: true } };
    },
    async admitSource() {
      return { kind: 'admitted' };
    },
    async cancel(command) {
      if (command.remove) {
        cleanupAttempts += 1;
        if (cleanup && cleanupAttempts === 1)
          return cleanup === 'unknown' ? { kind: 'unknown', command } : { kind: 'unavailable' };
        reviews.clear();
        readbacks.clear();
        labelReviews.clear();
      }
      return { kind: 'cancelled', removed: command.remove };
    },
    async question() {
      return { kind: 'question', question: question(questionRevision) };
    },
  };
  return { port };
}

function ScoreImportStory({
  navigation,
  cleanup,
  catalogue = false,
}: { catalogue?: boolean; navigation?: NavigationState; cleanup?: CleanupState } = {}) {
  const fixture = useMemo(() => makeJourneyPort(navigation, cleanup), [navigation, cleanup]);
  const visit = useMemo(
    () => ({
      subject: owner,
      csrfToken: 'story-csrf',
      controller: new AbortController(),
      current() {
        return !this.controller.signal.aborted;
      },
      retire() {
        this.controller.abort();
      },
    }),
    [navigation, cleanup],
  );
  if (catalogue)
    return (
      <AniListImportPortContext.Provider value={fixture.port}>
        <PageStory
          visitor="Signed In"
          path="/library/import-anilist"
          prepareSessionOnEntry
          prepareFixture={prepareCatalogue}
        />
      </AniListImportPortContext.Provider>
    );
  return (
    <PatternStory path="/library/import-anilist" visitor="Signed In">
      <aside className="mx-auto max-w-5xl space-y-2 border-b p-4 text-sm">
        {cleanup ? (
          <p>
            Upload the sample, choose Replace upload, then submit a replacement. The first removal
            {cleanup === 'unknown' ? ' loses its acknowledgement' : ' is unavailable'}. Retry the original removal to
            continue, edit the file to withdraw automatic continuation, or continue removal without replacement. Old
            review and score consent stay retired.
          </p>
        ) : null}
        {navigation ? (
          <p>
            {navigation === 'retained-edge'
              ? 'Upload or reopen, move Next ten times, then Previous eight times. At the retained edge, choose First explicitly.'
              : navigation === 'failed-previous'
                ? 'Upload or reopen, choose Next, then Previous. The first return read fails; retry the requested page or deliberately choose First.'
                : 'Upload or reopen, review an item, then choose Next, Previous and First. Navigation sends page reads and preserves independent confirmation.'}
          </p>
        ) : null}
        <p>
          Illustrative contract-shaped fixtures. Upload the sample, review a matched item or choose a target for the
          unmatched title, and review labels independently. The first confirmation loses its acknowledgement; retry
          preserves the original command and shows mixed results. Current readback is separate.
        </p>
        <a
          className="underline"
          download="anilist-illustrative.json"
          href={`data:application/json,${encodeURIComponent(JSON.stringify(Array.from({ length: navigation === 'retained-edge' ? 11 : titles.length }, (_, ordinal) => makeSource(ordinal).evidence)))}`}
        >
          Download illustrative export
        </a>
      </aside>
      <AniListImportPortContext.Provider value={fixture.port}>
        <PersonalAniListImportPage key={`${navigation}:${cleanup}`} visit={visit} />
      </AniListImportPortContext.Provider>
    </PatternStory>
  );
}

const meta = {
  title: 'Library/Imports/AniList Import',
  id: 'pages-library-anilist-import',
  component: ScoreImportStory,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ScoreImportStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ScoreReviewConsentAndReadback: Story = {};

export const ObservedPreviousAndFirst: Story = { args: { navigation: 'observed' } };
export const FailedPreviousExactRetry: Story = { args: { navigation: 'failed-previous' } };
export const RetainedEdgeFirst: Story = { args: { navigation: 'retained-edge' } };

export const ReplacementCleanupUnknown: Story = { args: { cleanup: 'unknown' } };
export const ReplacementCleanupUnavailable: Story = { args: { cleanup: 'unavailable' } };

async function previewSample(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const sample = JSON.stringify(titles.map((_, index) => makeSource(index).evidence));
  await userEvent.upload(
    await canvas.findByLabelText(m.library_anilist_file_label()),
    new File([sample], 'list.json', { type: 'application/json' }),
  );
  const scale = canvas.getByRole('combobox', { name: m.library_anilist_score_format() });
  await expectSelectValue(scale, '');
  await chooseSelectValue(scale, 'POINT_10');
  await expectSelectValue(scale, 'POINT_10');
  await userEvent.click(canvas.getByRole('button', { name: m.library_anilist_upload() }));
  await expect(await canvas.findByText(m.rw_portability_reviewed({ count: 0 }))).toBeVisible();
  return canvas;
}

export const CatalogueReview: Story = {
  parameters: {
    admitted: [
      'personal_library',
      'library_portability',
      'library_import_anilist.preview',
      'reading_progress',
      'collections',
    ],
  },
  args: { catalogue: true },
  play: async ({ canvasElement }) => {
    await previewSample(canvasElement);
  },
};
export const ScoreScaleAndPreview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await previewSample(canvasElement);
    await expect(canvas.getByRole('button', { name: m.library_anilist_continue_confirm() })).toBeDisabled();
    await expect(canvas.getByRole('link', { name: m.library_anilist_return_library() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/library$/),
    );
  },
};

export const JumpToUnreviewedTitle: Story = {
  args: { navigation: 'observed' },
  play: async ({ canvasElement }) => {
    const canvas = await previewSample(canvasElement);
    const jump = async (ordinal: number) => {
      canvas.getByRole('button', { name: m.rwimportjump_next() }).focus();
      await userEvent.keyboard('{Enter}');
      await expect(canvas.getByRole('heading', { level: 3, name: titles[ordinal]! })).toHaveFocus();
    };
    const first = within(canvas.getByRole('heading', { level: 3, name: titles[0]! }).closest('article')!);
    const skip = first.getByRole('checkbox', { name: m.library_anilist_skip_row() });
    await userEvent.click(skip);
    await jump(0);
    await expect(skip).toBeChecked();
    await userEvent.click(first.getByRole('button', { name: m.library_anilist_save_review() }));
    await expect(await canvas.findByText(m.rw_portability_reviewed({ count: 1 }))).toBeVisible();
    await jump(1);

    const search = () => canvas.getByRole('searchbox', { name: m.rwimportjump_find() });
    await userEvent.type(search(), 'Lanterns');
    await userEvent.click(skip);
    await expect(search()).toHaveValue('Lanterns');
    await expect(canvas.getByText(m.rw_portability_reviewed({ count: 0 }))).toBeVisible();
    await userEvent.clear(search());
    await jump(0);
    await userEvent.type(search(), 'Lanterns');
    await userEvent.click(
      canvas.getByRole('button', {
        name: (name) => name.includes(m.prq_next()) && name.includes(m.library_import_page_navigation()),
      }),
    );
    await expect(await canvas.findByRole('heading', { level: 3, name: titles[2]! })).toBeVisible();
    await expect(search()).toHaveValue('');
    await jump(2);
  },
};
