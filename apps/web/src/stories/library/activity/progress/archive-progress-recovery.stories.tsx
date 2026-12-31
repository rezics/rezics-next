import { cataloguePreviews } from '../../imports/catalogue';
import { reviewBooks } from '../../../../kernel/fixtures/collection-showcase';
import { openResourceDetails } from '../../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useReducer, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../../paraglide/messages.js';
import { PageStory, PatternStory } from '../../../page';
import { RecoveryJourney } from '../../../../library/archive-progress-recovery/page';
import { ProgressRecoveryJourney } from '../../../../library/archive-progress-recovery/controller';
import type { ProgressChoices } from '../../../../library/activity/progress/progress-profile';
import {
  EXPORT_COMPLETENESS,
  EXPORT_COVERAGE,
  EXPORT_FORMAT,
  EXPORT_PRIVACY,
  EXPORT_SECTIONS,
  EXPORT_VERSION,
} from '../../../../library/private-export/contract';
import type {
  Application,
  Holdings,
  Occurrences,
  ProgressRecoveryPort,
  Result,
  Review,
  ReviewInput,
} from '../../../../library/archive-progress-recovery/native';

const id = '00000000-0000-4000-8000-000000000031';
const subjectId = '00000000-0000-4000-8000-000000000032';
const sourceId = '00000000-0000-4000-8000-000000000033';
const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
const sessionTotal = { rows: 1, recordBytes: 500 };
const manifest: Holdings['manifest'] = {
  format: EXPORT_FORMAT,
  version: EXPORT_VERSION,
  coverage: EXPORT_COVERAGE,
  exportId: id,
  capturedAt: '2024-02-01T00:00:00.000Z',
  expiresAt,
  privacy: EXPORT_PRIVACY,
  completeness: EXPORT_COMPLETENESS,
  sections: [...EXPORT_SECTIONS],
  omissions: {
    trash: 'excluded; current live facts and retained session history only',
    providerIdentifiers:
      'only explicitly reviewed owner observations and retained import evidence; no shared custody scan or inferred identifiers',
    personalImportEvidence:
      'retained Bangumi, unexpired MAL and VNDB, and retained AniList parsed rows; raw uploads, wrapper documents, credentials and review/apply capabilities excluded',
    commerce: 'excluded; orders and financial evidence use Commerce retention/export policy',
    publication: 'excluded; stored rules only, no dynamic evaluation or working publication output',
    reimport: 'reviewed recovery of supported native facts only; unsupported evidence never authorizes execution',
  },
  fullExport: false,
  ...sessionTotal,
  sectionTotals: Object.fromEntries(
    EXPORT_SECTIONS.map((section) => [section, section === 'sessions' ? sessionTotal : { rows: 0, recordBytes: 0 }]),
  ) as Holdings['manifest']['sectionTotals'],
};
const operands: ReviewInput = {
  sessionId: sourceId,
  subjectId,
  mode: 'scalar_amount',
  unit: 'page',
  additionalMeasures: [],
  unitIds: [],
};
const occurrence: Occurrences['occurrences'][number]['evidence'] = {
  section: 'sessions',
  session_id: sourceId,
  subject_id: subjectId,
  subject_id_reference: { id: subjectId, href: `/subjects/${subjectId}` },
  version_subject_id: null,
  mode: 'scalar_amount',
  unit: 'page',
  total: '300',
  amount: '0',
  additional_measures: [],
  locator: null,
  position: null,
  completed_unit_count: 0,
  episode_completed_count: 0,
  state: 'active',
  revision: 4,
  library_profile_pin: null,
  started_at: '2024-02-01T00:00:00.000Z',
  completed_at: null,
  last_changed_at: '2024-03-01T00:00:00.000Z',
};
const review: Review = {
  uploadId: id,
  reviewId: '00000000-0000-4000-8000-000000000034',
  sourceSessionId: sourceId,
  sourceSubjectId: subjectId,
  subjectId,
  historical: {
    mode: 'scalar_amount',
    unit: 'page',
    total: '300',
    amount: '0',
    additionalMeasures: [],
    completedUnitCount: 0,
    episodeCompletedCount: 0,
    state: 'active',
    sourceRevision: 4,
    versionSubjectId: null,
    profilePin: null,
    sourceTimes: { startedAt: occurrence.started_at, completedAt: null, lastChangedAt: occurrence.last_changed_at },
  },
  current: {
    profile: { kind: 'supported', subjectId, acceptingType: 'schema:Book' },
    mode: 'scalar_amount',
    unit: 'page',
  },
  measures: [
    {
      sourceUnit: 'page',
      sourceAmount: '0',
      sourceTotal: '300',
      currentUnit: 'page',
      currentMeaning: {
        id: 'page',
        labels: {
          en: 'Pages',
          de: 'Seiten',
          es: 'Páginas',
          fr: 'Pages',
          ja: 'ページ',
          ko: '쪽',
          'zh-Hans': '页',
          'zh-Hant': '頁',
        },
        identity: { kind: 'none' },
        structure: { kind: 'none' },
      },
      amount: 'supported',
      total: 'supported',
    },
  ],
  completedUnits: [],
  unsupportedHistoricalDates: ['started_at', 'completed_at', 'last_changed_at'],
  unsupported: [],
  applicable: true,
  recovery: 'complete',
  expiresAt,
};
const application: Application = {
  uploadId: id,
  reviewId: review.reviewId,
  state: 'applied',
  sessionId: id,
  acceptedSteps: 2,
  totalSteps: 2,
  error: null,
};
const result: Result = {
  uploadId: id,
  review,
  application,
  progressSession: {
    id,
    accountId: id,
    subjectId,
    versionSubjectId: null,
    mode: 'scalar_amount',
    unit: 'page',
    total: '300',
    amount: '0',
    locator: null,
    position: null,
    completedUnitCount: 0,
    state: 'active',
    revision: 2,
    startedAt: '2026-11-14T00:00:00.000Z',
    completedAt: null,
    transactionId: id,
  },
  completedEpisodes: null,
  expiresAt,
};
type Stage = 'mapping' | 'review' | 'unsupported' | 'sparse' | 'unknown' | 'complete' | 'removal';

/** Synthetic contract-shaped replies exercise the real visit; native export-to-restore proof is separate. */
function ProgressStory({ stage }: { stage: Stage }) {
  useEffect(() => cataloguePreviews({ [subjectId]: reviewBooks[0]! }), []);
  const [, update] = useReducer((n) => n + 1, 0);
  const [journey, setJourney] = useState<ProgressRecoveryJourney<ProgressChoices> | null>(null);
  useEffect(() => {
    let active = true;
    let applies = 0;
    let removals = 0;
    const shownReview: Review =
      stage === 'unsupported'
        ? {
            ...review,
            recovery: 'partial',
            unsupported: ['amount:page', 'version-subject-mapping-not-supported'],
            measures: [{ ...review.measures[0]!, amount: 'unsupported', sourceAmount: '999' }],
          }
        : review;
    const port: ProgressRecoveryPort<ProgressChoices> = {
      upload: async () => ({ kind: 'ok', value: { uploadId: id, holdings: 0, progressRecords: 1, expiresAt } }),
      holdings: async () => ({
        kind: 'ok',
        value: {
          uploadId: id,
          state: 'inspecting',
          expiresAt,
          fullRestoration: false,
          effectsSupported: false,
          holdings: 0,
          rows: [],
          next: null,
          coverage: [],
          manifest,
        },
      }),
      occurrences: async (_id, after) => ({
        kind: 'ok',
        value: {
          uploadId: id,
          state: 'inspecting',
          expiresAt,
          manifest,
          coverage: [],
          occurrences: stage === 'sparse' && (after ?? -1) === -1 ? [] : [{ ordinal: 7, evidence: occurrence }],
          next: stage === 'sparse' && (after ?? -1) === -1 ? 7 : null,
        },
      }),
      units: async () => ({
        kind: 'ok',
        value: { uploadId: id, sourceSessionId: sourceId, state: 'inspecting', units: [], next: null },
      }),
      choices: async (selected) =>
        selected !== subjectId
          ? { kind: 'refused', status: 404 }
          : {
              kind: 'ok',
              value: { subjectId, choices: [{ mode: 'scalar_amount', units: [{ id: 'page', label: '' }] }] },
            },
      review: async () => ({ kind: 'ok', value: shownReview }),
      apply: async () =>
        stage === 'unknown' && applies++ === 0 ? { kind: 'uncertain' } : { kind: 'ok', value: application },
      result: async () => ({ kind: 'ok', value: { ...result, review: shownReview } }),
      cancel: async () => ({ kind: 'ok', value: { uploadId: id, cancelled: true } }),
      remove: async () => {
        if (stage === 'removal' && ++removals === 1) return { kind: 'uncertain' };
        return { kind: 'ok', value: { uploadId: id, trashed: true } };
      },
    };
    const mounted = new ProgressRecoveryJourney(port, crypto.randomUUID(), () => active, update);
    setJourney(mounted);
    void (async () => {
      await mounted.upload(new File(['synthetic story archive'], 'library.json'));
      if (stage === 'sparse' || stage === 'mapping') return;
      await mounted.select(occurrence);
      await mounted.mapSubject(subjectId);
      await mounted.review(operands);
      if (stage === 'complete' || stage === 'unknown' || stage === 'removal') await mounted.confirm(review.reviewId);
    })();
    return () => {
      const retire = () => {
        active = false;
        mounted.retire();
      };
      // A fixture can acknowledge its synthetic original before releasing unknown-command custody.
      if (mounted.snapshot().pending) void mounted.retry().finally(retire);
      else retire();
    };
  }, [stage]);
  return journey ? (
    <PatternStory visitor="Signed In" path="/library/recover-progress">
      <RecoveryJourney journey={journey} snap={journey.snapshot()} owner={id} />
    </PatternStory>
  ) : null;
}
const meta = {
  title: 'Library/Progress/Archive Progress Recovery',
  id: 'pages-library-archive-progress-recovery',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const UploadReady: Story = { render: () => <PageStory visitor="Signed In" path="/library/recover-progress" /> };
export const PopulatedReview: Story = {
  render: () => <ProgressStory stage="review" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.library_archive_present_review_complete())).toBeVisible();
    const confirm = canvas.getByRole('button', { name: m.library_archive_progress_confirm() });
    await expect(confirm).toBeDisabled();
    const exact = await openResourceDetails(canvasElement, m.library_archive_progress_exact());
    await expect(exact.getByRole('heading', { name: m.library_archive_progress_exact() })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(canvas.getByRole('checkbox', { name: m.library_archive_progress_consent() }));
    await expect(confirm).toBeEnabled();
  },
};
export const UnsupportedEvidence: Story = {
  render: () => <ProgressStory stage="unsupported" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.library_archive_present_review_partial())).toBeVisible();
    const amount = within(canvas.getByRole('region', { name: m.library_progress_mode_amount() }));
    await expect(amount.getByText('999')).toBeVisible();
    await expect(amount.getByText(m.library_archive_entry_retained())).toBeVisible();
    await expect(amount.getByText(m.library_archive_present_will_apply())).toBeVisible();
  },
};
export const ChooseBook: Story = { render: () => <ProgressStory stage="mapping" /> };
export const SparseContinuation: Story = {
  render: () => <ProgressStory stage="sparse" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.library_archive_progress_empty())).toBeVisible();
    const next = canvas.getByRole('button', {
      name: (name) =>
        name.includes(m.library_window_number({ page: 2 })) && name.includes(m.library_archive_progress_occurrences()),
    });
    await expect(next).toBeEnabled();
    await userEvent.click(next);
    const select = await canvas.findByRole('button', { name: m.library_archive_progress_select() });
    const occurrences = within(canvas.getByRole('region', { name: m.library_archive_progress_occurrences() }));
    await expect(occurrences.getByText('2024-02-01')).toBeVisible();
    await expect(occurrences.getByText(m.library_progress_mode_amount() + ' · 0 / 300')).toBeVisible();
    await userEvent.click(select);
    await expect(await canvas.findByRole('region', { name: m.library_archive_progress_mapping() })).toHaveFocus();
    const subject = canvas.getByRole('combobox', { name: m.library_copy_edition() });
    await userEvent.type(subject, subjectId);
    await userEvent.tab();
    await userEvent.click(await canvas.findByRole('button', { name: m.library_archive_progress_profile() }));
    await userEvent.click(await canvas.findByRole('combobox', { name: m.library_archive_progress_pair() }));
    const page = within(canvasElement.ownerDocument.body);
    const option = m.library_progress_mode_amount() + ' · ' + m.library_progress_unit_unspecified();
    await userEvent.click(await page.findByRole('option', { name: option }));
    const review = canvas.getByRole('button', { name: m.library_archive_progress_review() });
    await expect(review).toBeEnabled();
    // The picker clears a pasted identifier on blur. A new search invalidates the chosen mapping.
    await userEvent.type(subject, 'Another title');
    await userEvent.tab();
    await expect(canvas.queryByRole('combobox', { name: m.library_archive_progress_pair() })).toBeNull();
    await expect(review).toBeDisabled();
    await expect(canvas.getByRole('link', { name: m.library_archive_return() })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/library$/),
    );
  },
};
export const UnknownApplicationRecovery: Story = {
  render: () => <ProgressStory stage="unknown" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.library_archive_progress_retry() })).toBeEnabled();
    await expect(canvas.queryByRole('link', { name: m.library_archive_progress_open_session() })).toBeNull();
  },
};
export const CompletedResult: Story = {
  render: () => <ProgressStory stage="complete" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const outcome = within(await canvas.findByRole('region', { name: m.library_archive_progress_result() }));
    await expect(outcome.getByRole('status')).toHaveTextContent(m.library_archive_progress_restored());
    await expect(outcome.getByText('0')).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.library_archive_progress_open_session() })).toHaveAttribute(
      'href',
      expect.stringContaining(id),
    );
  },
};

export const InterruptedRemoval: Story = {
  render: () => <ProgressStory stage="removal" />,
};
