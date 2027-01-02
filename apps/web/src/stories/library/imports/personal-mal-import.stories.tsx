import { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PersonalMalImportPage } from '../../../library/personal-mal-import/page';
import { MalImportPortContext } from '../../../library/personal-mal-import/port';
import { labelReviewRow } from '../../../library/personal-mal-import/labels.fixture';
import {
  MAL_STANDARD_QUESTION_ID,
  type MalDeliveryCustody,
  type MalImportPort,
  type MalPreviewRow,
  type MalQuestion,
  type MalReview,
} from '../../../library/personal-mal-import/contract';
import type { MalVisit } from '../../../library/personal-mal-import/visit';
import { getLocale } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';

type NavigationState = 'observed' | 'failed-previous' | 'retained-edge';

const id = '0192f3a0-6c1e-7b2a-9d4e-00000000cccc';
const target = '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb';
const question: MalQuestion = {
  id: MAL_STANDARD_QUESTION_ID,
  realmId: target,
  revision: 1,
  meaning: 'Personal enjoyment of this work.',
  lifecycle: { state: 'active', revision: 1 },
  label: 'Enjoyment',
  canonicalLabel: 'Enjoyment',
  labelRevision: 1,
  grain: 'work',
  scale: { min: 0, max: 20, displayStep: 1 },
};
const xml =
  '<myanimelist><anime><series_animedb_id>42</series_animedb_id><series_title>The Lantern Keeper’s Almanac</series_title><my_status>Watching</my_status><my_score>8</my_score><my_tags> A &amp; B,second,A &amp; B</my_tags><my_privacy>1</my_privacy><my_last_updated>2025-06-09</my_last_updated></anime><anime><series_animedb_id>43</series_animedb_id><series_title>Cloud Harbor — festival screening with commentary and restored subtitles</series_title><my_status>Completed</my_status><my_score>0</my_score></anime></myanimelist>';

function makePort(navigation?: NavigationState): MalImportPort {
  let lastAfter = 0;
  let failPrevious = navigation === 'failed-previous';
  let firstApply = true;
  let cancelled = false;
  const rows: MalPreviewRow[] = [
    {
      ...structuredClone(labelReviewRow),
      title: 'The Lantern Keeper’s Almanac',
      status: { kind: 'value', value: 'Watching' },
      identifier: { namespace: 'mal_anime', source: 'mal_anime', value: '42' },
      score: { kind: 'value', raw: '8', value: 8, scale: { min: 1, max: 10, step: 1 } },
      fields: { my_privacy: '1', my_last_updated: '2025-06-09' },
      privacy: { kind: 'value', value: '1' },
      timestamps: { my_last_updated: { kind: 'value', value: '2025-06-09' } },
      role: 'active',
      state: 'in_progress',
      current: { state: 'planned', revision: 3, incarnationId: null },
      currentScoreVote: { units: 0, revision: 3, at: '2026-10-01T12:00:00.000Z' },
      review: null,
    },
    {
      ...structuredClone(labelReviewRow),
      index: 1,
      title: 'Cloud Harbor — festival screening with commentary and restored subtitles',
      status: { kind: 'value', value: 'Completed' },
      role: 'completed',
      state: 'completed',
      identifier: { namespace: 'mal_anime', source: 'mal_anime', value: '43' },
      target: null,
      candidates: [],
      match: 'unmatched',
      review: null,
      tagEvidence: { grammar: 'mal-comma-v1', kind: 'missing', values: [], reason: null },
    },
  ];
  if (navigation === 'retained-edge') {
    for (let index = rows.length; index < 11; index += 1)
      rows.push({
        ...structuredClone(rows[0]!),
        index,
        title: `Illustrative item ${index + 1}`,
        identifier: { namespace: 'mal_anime', source: 'mal_anime', value: String(42 + index) },
      });
  }
  return {
    async preview() {
      return { kind: 'previewed', id };
    },
    async page(command) {
      if (failPrevious && command.after < lastAfter) {
        failPrevious = false;
        return { kind: 'unavailable' };
      }
      lastAfter = command.after;
      const current = navigation ? rows.filter((row) => row.index >= command.after).slice(0, 1) : rows;
      const last = current.at(-1)?.index;
      return {
        kind: 'page',
        page: {
          id,
          canceled: cancelled,
          total: rows.length,
          rows: structuredClone(current),
          next: navigation && last !== undefined && last < rows.length - 1 ? last + 1 : null,
          sourcePath: `/v1/libraryImports/mal/${id}/source`,
          limits: {
            bytes: 2097152,
            wireBytes: 4194304,
            evidenceBytes: 50331648,
            rows: 500,
            page: 20,
            depth: 16,
            uploads: 3,
          },
          labelLimits: {
            rows: 20,
            values: 32,
            newLabels: 32,
            sourceBytes: 8192,
            selectionBytes: 16384,
            outputBytes: 524288,
          },
        },
      };
    },
    async readQuestion() {
      return { kind: 'question', question };
    },
    async readVote() {
      return {
        kind: 'vote',
        value: { kind: 'current', audience: 'private', units: 0, revision: 3, at: '2026-10-01T12:00:00.000Z' },
      };
    },
    async review(command) {
      const input = command.input;
      const row = rows[input.row]!;
      const review: MalReview = {
        version: command.key,
        fingerprint: `illustrative-review-${input.row}`,
        target: input.target,
        skip: input.skip,
        replace: input.replace,
        state: row.state,
        current: row.current,
        binding: row.binding,
        source: row.source,
        conflict: !!row.current,
        unsupported: null,
        ...(input.labels
          ? {
              labels: {
                ...labelReviewRow.review!.labels!,
                selections: input.labels.map((selection) => ({
                  ...selection,
                  sourceValue: row.tagEvidence!.values[selection.value]!.value,
                  status: 'ready' as const,
                  reason: null,
                })),
              },
            }
          : {}),
      };
      if (input.score) {
        if (input.target === null) return { kind: 'not-found' };
        review.score = {
          action: input.score.action,
          source: row.score,
          sourceSupport: {
            status: 'owner-selection-required',
            reason: 'native-units-require-explicit-selection',
          },
          conversion: 'owner-selected-not-exact',
          question: {
            id: question.id,
            revision: 1,
            label: question.label,
            meaning: question.meaning ?? null,
            grain: 'work',
            lifecycleState: 'active',
            scale: { minimumUnits: 0, maximumUnits: 20, stepUnits: 1 },
          },
          units: input.score.action === 'adopt' ? input.score.units : null,
          replaceCurrent: input.score.action === 'adopt' && input.score.replaceCurrent === true,
          support: { status: 'supported', reason: null },
          baseline: { state: 'present', units: 0, revision: 3, at: '2026-10-01T12:00:00.000Z' },
          admission: { status: 'conditional', reason: null },
          guard: {
            version: 1,
            question: { revision: 1, lifecycleRevision: 1 },
            subject: { canonicalId: input.target, epochs: [] },
            ownVote: { state: 'present', observation: 'illustrative-revision-3' },
          },
        };
      }
      row.review = review;
      row.scoreReviewState = input.score ? 'observations-match' : null;
      return { kind: 'reviewed', id };
    },
    async apply(command) {
      if (firstApply) {
        firstApply = false;
        return { kind: 'unknown', command };
      }
      const outcomes = command.body.rows.map((choice) => ({
        row: choice.row,
        status: choice.row === 1 ? ('failed' as const) : ('applied' as const),
        applied: choice.row === 1 ? [] : choice.fields.filter((field) => field !== 'score'),
        retained: ['my_score', 'my_tags'],
        reason: choice.row === 1 ? 'illustrative-target-conflict' : null,
        ...(choice.fields.includes('score') && rows[choice.row]!.review?.score
          ? {
              score: {
                action: rows[choice.row]!.review!.score!.action,
                status: 'unavailable' as const,
                reason: 'illustrative-conditional-admission',
                vote: null,
              },
            }
          : {}),
        ...(choice.row === 0 && choice.fields.includes('tags')
          ? {
              labels: (rows[choice.row]!.review?.labels?.selections ?? []).map((selection) => ({
                value: selection.value,
                status: 'accepted' as const,
                labelId: target,
                assignment: { id, revision: 1 },
                reason: null,
              })),
            }
          : {}),
      }));
      for (const outcome of outcomes) rows[outcome.row]!.outcome = outcome;
      return { kind: 'applied', result: { id, stopped: false, remaining: [], outcomes } };
    },
    async admitSource() {
      return { kind: 'admitted' };
    },
    async cancel() {
      cancelled = true;
      return { kind: 'done', id };
    },
    async delete() {
      return { kind: 'done', id };
    },
    async source() {
      return { kind: 'source', xml };
    },
    async assignments(subjectId) {
      return {
        kind: 'assignments',
        assignments: [{ id, labelId: target, name: 'Winter reading', subjectId, revision: 1 }],
      };
    },
  };
}

function MalImportStory({ navigation }: { navigation?: NavigationState } = {}) {
  const port = useMemo(() => makePort(navigation), [navigation]);
  const sample =
    navigation === 'retained-edge'
      ? `<myanimelist>${Array.from({ length: 11 }, (_, index) => `<anime><series_animedb_id>${42 + index}</series_animedb_id><series_title>Illustrative item ${index + 1}</series_title><my_status>Watching</my_status><my_score>8</my_score></anime>`).join('')}</myanimelist>`
      : xml;
  const visit = useMemo<MalVisit>(() => {
    const controller = new AbortController();
    let custody: MalDeliveryCustody | null = null;
    return {
      subject: target,
      csrfToken: 'story-csrf',
      locale: getLocale(),
      controller,
      current: () => !controller.signal.aborted,
      retire: () => controller.abort(),
      delivery: () => custody,
      retainDelivery: (value) => {
        custody = value;
      },
      resolveDelivery: () => {
        custody = null;
      },
    };
  }, [navigation]);
  return (
    <PatternStory path="/library/import-mal" visitor="Signed In">
      <aside className="mx-auto max-w-5xl space-y-2 border-b p-4 text-sm">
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
          Illustrative contract-shaped fixtures. Upload the sample, inspect matched and unmatched items, choose a target
          and review state, labels and score independently. Replacement needs consent. The first apply loses its
          acknowledgement. Retry shows mixed results. The score question loads with the review.
        </p>
        <a
          className="underline"
          download="mal-illustrative.xml"
          href={`data:application/xml,${encodeURIComponent(sample)}`}
        >
          Download illustrative export
        </a>
      </aside>
      <MalImportPortContext.Provider value={port}>
        <PersonalMalImportPage key={navigation} visit={visit} />
      </MalImportPortContext.Provider>
    </PatternStory>
  );
}
const meta = {
  title: 'Library/Imports/Personal MAL Import',
  id: 'families-library-personal-mal-import',
  component: MalImportStory,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof MalImportStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ScoreConsent: Story = {};

export const ReviewSelectedChanges: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.upload(
      await canvas.findByLabelText(m.library_mal_file_label()),
      new File([xml], 'animelist.xml', { type: 'text/xml' }),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.library_mal_upload() }));
    const first = await canvas.findByRole('heading', { level: 3, name: 'The Lantern Keeper’s Almanac' });
    const row = within(first.closest('li')!);
    await expect(await row.findByRole('radio', { name: m.library_mal_score_keep() })).toBeChecked();
    await userEvent.click(row.getByRole('checkbox', { name: m.library_mal_select_status() }));
    await userEvent.click(row.getByRole('checkbox', { name: m.library_mal_label_select({ index: 1 }) }));
    await userEvent.type(row.getByLabelText(m.library_mal_label_name()), 'Firefly Club');
    await userEvent.click(row.getByRole('button', { name: m.library_mal_save_review() }));
    const next = canvas.getByRole('button', { name: m.library_mal_continue_confirm() });
    await waitFor(() => expect(next).toBeEnabled());
    next.focus();
    await userEvent.keyboard('{Enter}');
    const review = await canvas.findByRole('region', { name: m.library_import_confirm() });
    await waitFor(() => expect(review).toHaveFocus());
    await expect(within(review).getByText('2025-06-09')).toBeVisible();
    await expect(within(review).getByText('Firefly Club')).toBeVisible();
  },
};

export const InterruptedApply: Story = {
  tags: ['!dev', 'interaction'],
  play: async (context) => {
    await ReviewSelectedChanges.play!(context);
    const canvas = within(context.canvasElement);
    const privacy = canvas.getByRole('checkbox', { name: m.library_import_source_privacy_confirm() });
    const timestamps = canvas.getByRole('checkbox', { name: m.library_import_source_timestamps_confirm() });
    await userEvent.click(privacy);
    await userEvent.click(timestamps);
    canvas.getByRole('button', { name: m.library_mal_confirm() }).focus();
    await userEvent.keyboard('{Enter}');
    const notice = await canvas.findByText(m.library_mal_uncertain());
    await waitFor(() => expect(notice).toHaveFocus());
    const submitted = canvas.getByRole('region', { name: m.library_mal_submitted_changes() });
    await expect(within(submitted).getByText('Firefly Club')).toBeVisible();
    for (const consent of [privacy, timestamps]) {
      await expect(consent).toBeChecked();
      await expect(consent).toHaveAttribute('aria-disabled', 'true');
    }
    await userEvent.click(within(submitted).getByRole('button', { name: m.library_mal_show_retry() }));
    await expect(notice).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: m.library_mal_retry_command() })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const results = await canvas.findByRole('region', { name: m.library_import_results() });
    await waitFor(() => expect(results).toHaveFocus());
  },
};

export const ObservedPreviousAndFirst: Story = { args: { navigation: 'observed' } };
export const FailedPreviousExactRetry: Story = { args: { navigation: 'failed-previous' } };
export const RetainedEdgeFirst: Story = { args: { navigation: 'retained-edge' } };

export const XmlIntakeAndReview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const preview = await canvas.findByRole('button', { name: m.library_mal_upload() });
    await userEvent.click(preview);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_import_file_choose_or_drop());
    await userEvent.upload(
      canvas.getByLabelText(m.library_mal_file_label()),
      new File([xml], 'animelist.xml', { type: 'text/xml' }),
    );
    await userEvent.click(preview);
    await expect(await canvas.findByText(m.rw_portability_reviewed({ count: 0 }))).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_mal_continue_confirm() })).toBeDisabled();
    await expect(canvas.getByRole('link', { name: m.library_anilist_return_library() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/library$/),
    );
  },
};

export const JumpPastRecordedSkip: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.upload(
      await canvas.findByLabelText(m.library_mal_file_label()),
      new File([xml], 'animelist.xml', { type: 'text/xml' }),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.library_mal_upload() }));
    const first = await canvas.findByRole('heading', { level: 3, name: 'The Lantern Keeper’s Almanac' });
    const second = canvas.getByRole('heading', {
      level: 3,
      name: 'Cloud Harbor — festival screening with commentary and restored subtitles',
    });
    const row = within(first.closest('li')!);
    const find = canvas.getByRole('searchbox', { name: m.rwimportjump_find() });
    await userEvent.type(find, 'Harbor');
    const skip = row.getByRole('checkbox', { name: m.library_mal_skip_row() });
    await userEvent.click(skip);
    await expect(find).toHaveValue('Harbor');
    await expect(canvas.getByText(m.rw_portability_reviewed({ count: 0 }))).toBeVisible();
    await userEvent.clear(find);
    const jump = async () => {
      canvas.getByRole('button', { name: m.rwimportjump_next() }).focus();
      await userEvent.keyboard('{Enter}');
    };
    await jump();
    await waitFor(() => expect(first).toHaveFocus());
    await expect(skip).toBeChecked();
    await userEvent.click(row.getByRole('button', { name: m.library_mal_save_review() }));
    await expect(await canvas.findByText(m.rw_portability_reviewed({ count: 1 }))).toBeVisible();
    await jump();
    await waitFor(() => expect(second).toHaveFocus());
    await expect(skip).toBeChecked();
  },
};
