import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { useEffect, useState } from 'react';
import { getLocale } from '../../../paraglide/runtime.js';
import { ArchiveEntryRecoveryJourney } from '../../../library/archive-entry-recovery/controller';
import { ArchiveEntryRecoveryView } from '../../../library/archive-entry-recovery/page';
import type {
  ArchiveRecoveryPort,
  ArchiveReviewItem,
  ArchiveRow,
  NativeArchivePreflight,
  NativeArchiveStatus,
} from '../../../library/archive-entry-recovery/native';
import { m } from '../../../paraglide/messages.js';
import { PageStory, PatternStory } from '../../page';

const meta = {
  title: 'Library/Personal Library/Archive Recovery',
  id: 'pages-library-archive-recovery',
  parameters: {
    layout: 'fullscreen',
    admitted: ['personal_library', 'library_portability', 'reading_progress', 'collections'],
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const UploadReady: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path="/library/recover-archive"
      prepareSessionOnEntry
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.library_archive_title() })).toBeVisible();
    const main = within(canvas.getByRole('main'));
    // The field exists during sender capture. Re-query after each render until this visit can upload.
    const file = () => main.getByLabelText(m.library_archive_choose_file());
    await waitFor(() => expect(file()).toBeEnabled());
    await expect(file()).toHaveAttribute('accept', 'application/json,.json');
    await expect(main.getByText(m.library_archive_entry_scope())).toBeVisible();
    await expect(main.getByText(m.library_archive_entry_upload_help())).toBeVisible();
    await expect(main.getByRole('link', { name: m.library_archive_return() })).toBeVisible();
    await expect(await main.findByRole('link', { name: m.library_export_title() })).toBeVisible();
    await expect(
      main.getByRole('list', { name: m.library_archive_steps() }).querySelector('[aria-current=step]'),
    ).toHaveTextContent(m.library_archive_upload_step());
    await expect(main.queryByRole('button', { name: `2. ${m.library_archive_entry_map_step()}` })).toBeNull();
    const scope = main.getByText(m.library_archive_scope_title());
    await userEvent.click(scope);
    await expect(main.getByText(m.library_archive_deliberate())).toBeVisible();
    await expect(scope).toHaveFocus();
    await userEvent.tab({ shift: true });
    await userEvent.tab();
    await expect(scope).toHaveFocus();
    await userEvent.click(scope);
    await expect(scope.closest('details')).not.toHaveAttribute('open');
    await expect(file()).toBeVisible();
    await expect(file()).toBeEnabled();
  },
};

// Contract-shaped replies are presentation fixtures, separate from native restore proof.
const uploadId = '00000000-0000-4000-8000-000000000041';
const subjectId = '00000000-0000-4000-8000-000000000042';
const labelId = '00000000-0000-4000-8000-000000000043';
const archiveName = 'Library export — reading notes and annotations — December 2026.json';
type EntryStage = 'upload-unknown' | 'review' | 'unsupported' | 'sparse' | 'unknown' | 'complete';
function EntryStory({ stage }: { stage: EntryStage }) {
  const [journey, setJourney] = useState<ArchiveEntryRecoveryJourney | null>(null);
  useEffect(() => {
    let active = true;
    let reviewRevision = 0;
    let attempts = 0;
    let firstUpload: { base64: string; key: string } | undefined;
    let choices: ArchiveReviewItem[] = [];
    const status: NativeArchiveStatus = {
      uploadId,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      state: 'ready',
      rows: 4,
      recordBytes: 1500,
      coverage: [
        { section: 'labels', rows: 1, capture: 'present', treatment: 'requires-explicit-mapping' },
        { section: 'annotations', rows: 1, capture: 'present', treatment: 'requires-explicit-mapping' },
        { section: 'journals', rows: 1, capture: 'present', treatment: 'requires-explicit-mapping' },
        { section: 'holdings', rows: 1, capture: 'present', treatment: 'retained-unsupported' },
      ],
    };
    const rows: ArchiveRow[] = [
      {
        ordinal: 2,
        section: 'labels',
        evidence: { label_id: labelId, normalized_name: 'Weekend reading' },
        status: 'unresolved',
        review: null,
        reviewRevision: 0,
      },
      {
        ordinal: 5,
        section: 'annotations',
        evidence: { subjectId, note: 'Keep this private note', priority: 0 },
        status: 'unresolved',
        review: null,
        reviewRevision: 0,
      },
      {
        ordinal: 8,
        section: 'journals',
        evidence: {
          subjectId,
          journal: {
            startDate: null,
            finishDate: null,
            reflection: 'A second reading',
            assessment: { meaningRevision: 1, units: 0 },
          },
        },
        status: 'unresolved',
        review: null,
        reviewRevision: 0,
      },
      {
        ordinal: 12,
        section: 'holdings',
        evidence: { copy_id: labelId, note: 'Retained physical copy evidence' },
        status: 'unsupported',
        review: null,
        reviewRevision: 0,
      },
    ];
    const port: ArchiveRecoveryPort = {
      upload: async (archive, key) => {
        if (stage === 'upload-unknown') {
          if (typeof archive === 'string') throw new Error('Expected the original archive bytes');
          const { base64 } = archive;
          if (!firstUpload) {
            firstUpload = { base64, key };
            return { kind: 'uncertain' };
          }
          if (firstUpload.key !== key || firstUpload.base64 !== base64) throw new Error('Expected original upload');
        }
        return { kind: 'ok', value: status };
      },
      status: async () => ({ kind: 'ok', value: status }),
      preview: async (_id, after) => ({
        kind: 'ok',
        value: {
          uploadId,
          state: 'ready',
          coverage: status.coverage,
          records: stage === 'sparse' && (after ?? -1) === -1 ? [] : rows,
          next: stage === 'sparse' && (after ?? -1) === -1 ? 12 : null,
        },
      }),
      preflight: async (_id, items) => {
        const records: NativeArchivePreflight['records'] = [];
        for (const item of items) {
          const row = rows.find(({ ordinal }) => item.ordinal === ordinal);
          if (!row) return { kind: 'refused', status: 404, code: 'not_found' };
          const address = { ordinal: row.ordinal, section: row.section };
          if (row.section === 'holdings') {
            records.push({ ...address, classification: 'unsupported', reasons: ['section-retained-as-evidence'] });
          } else if (!('kind' in item)) {
            records.push({ ...address, classification: 'unbound', reasons: ['mapping-required'] });
          } else if (item.kind === 'label' && row.section === 'labels') {
            records.push(
              item.target.mode === 'create'
                ? { ...address, classification: 'new', reasons: [] }
                : { ...address, classification: 'unbound', reasons: ['target-unavailable'] },
            );
          } else if (item.kind === 'annotation' && row.section === 'annotations') {
            records.push({ ...address, classification: 'conflict', reasons: ['note', 'priority'] });
          } else if (item.kind === 'journal' && row.section === 'journals') {
            records.push({ ...address, classification: 'conflict', reasons: ['reflection'] });
          } else return { kind: 'refused', status: 400, code: 'invalid_request' };
        }
        return { kind: 'ok', value: { uploadId, records } };
      },
      review: async (_id, selected) => {
        choices = selected;
        reviewRevision++;
        for (const choice of selected) {
          const row = rows.find((item) => item.ordinal === choice.ordinal)!;
          row.reviewRevision = reviewRevision;
          row.status = choice.kind === 'label' ? 'create' : 'mapped';
          row.review =
            choice.kind === 'label'
              ? { mode: 'create', name: 'Weekend reading' }
              : {
                  fields: 'fields' in choice ? choice.fields : {},
                  current:
                    choice.kind === 'annotation'
                      ? { note: 'Current note to replace', priority: 9, annotationRevision: 3 }
                      : {
                          startDate: null,
                          finishDate: null,
                          reflection: 'Current reflection',
                          assessment: { meaningRevision: 1, units: 0 },
                          journalRevision: 2,
                        },
                };
        }
        return {
          kind: 'ok',
          value: {
            uploadId,
            reviewed: selected.map(({ ordinal }) => ({
              ordinal,
              status: rows.find((row) => row.ordinal === ordinal)!.status,
              reviewRevision,
            })),
          },
        };
      },
      apply: async () =>
        stage === 'unknown' && attempts++ === 0
          ? { kind: 'uncertain' }
          : {
              kind: 'ok',
              value: {
                uploadId,
                applied: choices.map((choice) => ({
                  ordinal: choice.ordinal,
                  status: 'acknowledged',
                  result:
                    choice.kind === 'label'
                      ? { effect: 'label.create', labelId, revision: 1 }
                      : choice.kind === 'journal'
                        ? { effect: 'progress_session.journal', sessionId: choice.sessionId, journalRevision: 3 }
                        : {
                            effect: 'entry.annotations.save',
                            subjectId,
                            incarnationId: labelId,
                            annotationRevision: 4,
                            visibility: 'private',
                          },
                })),
              },
            },
      results: async () => ({ kind: 'ok', value: { uploadId, state: 'ready', results: [], next: null } }),
      cancel: async () => ({ kind: 'ok', value: { ...status, state: 'cancelled' } }),
      prune: async () => ({ kind: 'ok', value: { uploadId, removed: 4, complete: true } }),
      entry: async () => ({ kind: 'refused', status: 404, code: 'not_found' }),
      personal: async () => ({ kind: 'refused', status: 404, code: 'not_found' }),
      journal: async () => ({ kind: 'refused', status: 404, code: 'not_found' }),
      label: async () => ({ kind: 'refused', status: 404, code: 'not_found' }),
    };
    const mounted = new ArchiveEntryRecoveryJourney(
      port,
      () =>
        active
          ? {
              viewer: uploadId,
              credentialEpoch: 'story-credential',
              csrfEpoch: 'story-credential',
              admission: 'story-admission',
              source: 'synthetic-archive',
              route: '/library/recover-archive',
              locale: getLocale(),
              exposure: 'story-exposure',
            }
          : null,
      Date.now() + 3_600_000,
    );
    setJourney(mounted);
    void (async () => {
      await mounted.upload(new File(['synthetic completed archive'], archiveName));
      if (stage === 'upload-unknown' || stage === 'sparse' || stage === 'unsupported') return;
      mounted.choose({ ordinal: 2, kind: 'label', target: { mode: 'create' } });
      mounted.choose({
        ordinal: 5,
        kind: 'annotation',
        subjectId,
        incarnationId: labelId,
        fields: { note: 'set', priority: 'clear' },
      });
      mounted.choose({
        ordinal: 8,
        kind: 'journal',
        subjectId,
        sessionId: labelId,
        fields: { startDate: 'preserve', finishDate: 'preserve', reflection: 'set', assessment: 'preserve' },
      });
      if (stage === 'review') mounted.inspect(rows[3]!);
      await mounted.preflight();
      await mounted.review();
      if (stage === 'unknown' || stage === 'complete') await mounted.apply();
    })();
    return () => {
      active = false;
      mounted.retire();
    };
  }, [stage]);
  return (
    <PatternStory visitor="Signed In" path="/library/recover-archive">
      <ArchiveEntryRecoveryView journey={journey} />
    </PatternStory>
  );
}
export const InterruptedUpload: Story = {
  render: () => <EntryStory stage="upload-unknown" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.rwimportsteps_upload_unknown())).toBeVisible();
    await expect(canvas.getByText(archiveName)).toBeVisible();
    await expect(canvas.getByLabelText(m.library_archive_choose_file())).toBeDisabled();
    await expect(canvas.queryByRole('button', { name: m.library_archive_recovery_restart_original() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_archive_entry_apply() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_recovery_retry_original() }));
    await expect(await canvas.findByText(m.rwimportsteps_uploaded())).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('heading', { name: m.library_archive_entry_records() })).toHaveFocus());
    await expect(canvas.getByText(archiveName)).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_archive_recovery_retry_original() })).toBeNull();
  },
};
export const PopulatedReview: Story = {
  render: () => <EntryStory stage="review" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const apply = await canvas.findByRole('button', { name: m.library_archive_entry_apply() });
    await expect(apply).toBeDisabled();
    await expect(canvas.getByText(m.rw_portability_eligible_count({ count: 3, total: 4 }))).toBeVisible();
    await expect(canvas.getByText(m.rw_portability_preview_only())).toBeVisible();
    await expect(canvas.getByText(m.library_archive_present_clear_warning())).toBeVisible();
    await userEvent.click(canvas.getByRole('checkbox', { name: m.library_archive_entry_confirm() }));
    await expect(apply).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_entry_edit() }));
    await expect(canvas.getByRole('heading', { name: m.library_archive_entry_records() })).toHaveFocus();
    await expect(canvas.getByText(m.rwimportsteps_reviewed())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: `3. ${m.library_archive_review_step()}` }));
    await expect(apply).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_entry_review() }));
    await expect(canvas.getByRole('button', { name: m.library_archive_entry_apply() })).toBeDisabled();
  },
};
export const UnsupportedEvidence: Story = {
  render: () => <EntryStory stage="unsupported" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        m.library_export_section_holdings() + ' · ' + m.library_archive_recovery_effect_unsupported(),
      ),
    ).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_archive_entry_select({ ordinal: 12 }) })).toBeNull();
  },
};
export const SparseContinuation: Story = {
  render: () => <EntryStory stage="sparse" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.library_archive_entry_empty())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_archive_entry_next() })).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_entry_next() }));
    const select = await canvas.findByRole('button', { name: m.library_archive_entry_select({ ordinal: 5 }) });
    const mapping = within(select.closest('article')!);
    const subject = mapping.getByLabelText(m.library_archive_entry_subject_id());
    const incarnation = mapping.getByLabelText(m.library_archive_personal_incarnation());
    await userEvent.type(subject, subjectId);
    await userEvent.type(incarnation, labelId);
    await userEvent.click(canvas.getByRole('button', { name: `3. ${m.library_archive_review_step()}` }));
    await expect(subject).not.toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_entry_edit() }));
    await expect(subject).toBeVisible();
    await expect(subject).toHaveValue(subjectId);
    await expect(incarnation).toHaveValue(labelId);
    await userEvent.click(select);
    await expect(canvas.getByText(m.rwimportsteps_selected())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_entry_selected({ count: 1 }) }));
    const reviewButton = canvas.getByRole('button', { name: m.library_archive_entry_review() });
    await expect(reviewButton).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_preflight_run() }));
    await expect(await canvas.findByText(m.rw_portability_eligible_count({ count: 1, total: 1 }))).toBeVisible();
    await expect(canvas.getByText(m.rwimportsteps_checked())).toBeVisible();
    await userEvent.click(reviewButton);
    await expect(await canvas.findByRole('button', { name: m.library_archive_entry_apply() })).toBeDisabled();
  },
};
export const UnknownApplicationRecovery: Story = {
  render: () => <EntryStory stage="unknown" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: m.library_archive_recovery_retry_original() }),
    ).toBeEnabled();
    await expect(canvas.queryByRole('link', { name: m.library_archive_entry_subject() })).toBeNull();
    await expect(canvas.getByText(m.library_archive_entry_cancel_help())).toBeVisible();
    await expect(canvas.getByLabelText(m.library_archive_choose_file())).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: `4. ${m.library_archive_results_step()}` }));
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_entry_results_refresh() }));
    await expect(await canvas.findByText(m.library_archive_entry_results_empty())).toBeVisible();
    await expect(canvas.getByText(m.rwimportsteps_apply_unknown())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_archive_entry_apply() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_entry_cancel() }));
    await expect(canvas.getByRole('button', { name: m.library_archive_recovery_retry_original() })).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_recovery_retry_original() }));
    await expect(await canvas.findByText(m.library_archive_entry_cancelled())).toBeVisible();
  },
};
export const CompletedResult: Story = {
  render: () => <EntryStory stage="complete" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.rwimportsteps_complete())).toBeVisible();
    await expect(canvas.queryByText(m.library_archive_recovery_complete_title())).toBeNull();
    await expect(canvas.getByRole('link', { name: m.library_archive_progress_open_session() })).toHaveAttribute(
      'href',
      expect.stringContaining(labelId),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_entry_edit() }));
    const records = within(canvas.getByRole('region', { name: m.library_archive_entry_records() }));
    await expect(records.getByText(m.library_archive_entry_edit_help())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: `4. ${m.library_archive_results_step()}` }));
    await expect(canvas.getByRole('link', { name: m.library_archive_progress_open_session() })).toBeVisible();
  },
};
