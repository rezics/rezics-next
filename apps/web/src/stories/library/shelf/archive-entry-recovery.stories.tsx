import { cataloguePreviews } from '../imports/catalogue';
import { reviewBooks } from '../../../kernel/fixtures/collection-showcase';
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
  title: 'Library/Shelf/Archive recovery',
  id: 'pages-library-archive-recovery',
  parameters: {
    layout: 'fullscreen',
    admitted: ['personal_library', 'library_portability', 'library_export.create', 'reading_progress', 'collections'],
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
const sessionId = '00000000-0000-4000-8000-000000000044';
const incarnationId = '00000000-0000-4000-8000-000000000045';
const keptAnnotation = {
  ordinal: 11,
  kind: 'annotation',
  subjectId: '00000000-0000-4000-8000-000000000046',
  incarnationId: '00000000-0000-4000-8000-000000000047',
  fields: { note: 'preserve', priority: 'preserve' },
} satisfies ArchiveReviewItem;
function keepsAnnotation(choice: ArchiveReviewItem) {
  return (
    choice.kind === 'annotation' &&
    choice.ordinal === keptAnnotation.ordinal &&
    choice.subjectId === keptAnnotation.subjectId &&
    choice.incarnationId === keptAnnotation.incarnationId &&
    choice.fields.note === 'preserve' &&
    choice.fields.priority === 'preserve'
  );
}
const archivedNote = 'Compare the two maps after chapter six.';
const localNote = 'Check the handwritten key on the endpaper.';
const book = 'The Atlas of Borrowed Days';
const archiveName = 'Library export — reading notes and annotations — December 2026.json';
type EntryStage = 'entry' | 'upload-unknown' | 'review' | 'unsupported' | 'sparse' | 'unknown' | 'complete' | 'note';
function EntryStory({ stage }: { stage: EntryStage }) {
  useEffect(
    () =>
      stage === 'entry'
        ? cataloguePreviews({ [subjectId]: reviewBooks[0]!, [reviewBooks[1]!.id]: reviewBooks[1]! })
        : undefined,
    [stage],
  );
  const [journey, setJourney] = useState<ArchiveEntryRecoveryJourney | null>(null);
  useEffect(() => {
    let active = true;
    let reviewRevision = 0;
    let attempts = 0;
    let firstConfirmation: string | undefined;
    let reads = 0;
    let savedNote: string | null = localNote;
    let savedPriority: number | null = 9;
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
        evidence: { subjectId, note: archivedNote, priority: 3 },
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
    if (stage === 'entry') {
      status.rows = 1;
      status.coverage = [{ section: 'entries', rows: 1, capture: 'present', treatment: 'requires-explicit-mapping' }];
      rows.splice(0, rows.length, {
        ordinal: 0,
        section: 'entries',
        evidence: { title: 'Atlas of Quiet Harbours', state: 'planned' },
        status: 'unresolved',
        review: null,
        reviewRevision: 0,
      });
    }
    if (stage === 'note') {
      status.rows = 1;
      status.coverage = status.coverage.filter((section) => section.section === 'annotations');
      rows.splice(0, rows.length, { ...rows[1]!, ordinal: 0 });
    }
    if (stage === 'complete') {
      status.rows++;
      status.coverage.find(({ section }) => section === 'annotations')!.rows++;
      rows.splice(3, 0, {
        ...rows[1]!,
        ordinal: keptAnnotation.ordinal,
        evidence: { subjectId: keptAnnotation.subjectId, note: 'Look up the earlier edition.', priority: 3 },
      });
    }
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
          } else if (item.kind === 'entry' && row.section === 'entries') {
            records.push({ ...address, classification: 'conflict', reasons: ['state'] });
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
          if (choice.kind === 'entry') {
            row.status = choice.action === 'preserve' ? 'preserved' : 'current_conflict';
            row.review = { current: { revision: 3, state: 'active' } };
            continue;
          }
          row.status = choice.kind === 'label' ? 'create' : keepsAnnotation(choice) ? 'already_equal' : 'mapped';
          row.review =
            choice.kind === 'label'
              ? { mode: 'create', name: 'Weekend reading' }
              : {
                  fields: 'fields' in choice ? choice.fields : {},
                  current:
                    choice.kind === 'annotation'
                      ? { note: savedNote, priority: savedPriority, annotationRevision: 3 }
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
      apply: async (_id, confirmation) => {
        if (stage === 'unknown' || stage === 'note') {
          if (attempts++ === 0) {
            firstConfirmation = JSON.stringify(confirmation);
            return { kind: 'uncertain' };
          }
          if (firstConfirmation !== JSON.stringify(confirmation)) throw new Error('Expected exact original selection');
        }
        return {
          kind: 'ok',
          value: {
            uploadId,
            applied: choices.map((choice) => {
              const { ordinal } = choice;
              if (choice.kind === 'entry')
                return choice.action === 'preserve'
                  ? { ordinal, status: 'preserved', result: null }
                  : {
                      ordinal,
                      status: 'acknowledged',
                      result: { effect: 'entry.put', subjectId: choice.subjectId, state: choice.stateId },
                    };
              if (choice.kind === 'label')
                return { ordinal, status: 'acknowledged', result: { effect: 'label.create', labelId, revision: 1 } };
              if (choice.kind === 'journal')
                return {
                  ordinal,
                  status: 'accepted',
                  result: {
                    effect: 'progress_session.journal',
                    outcome: 'accepted',
                    sessionId: choice.sessionId,
                    journalRevision: 3,
                    fields: {
                      startDate: 'preserved',
                      finishDate: 'preserved',
                      reflection: 'accepted',
                      assessment: 'preserved',
                    },
                  },
                };
              const unchanged = {
                ordinal,
                status: 'unchanged',
                result: { outcome: 'unchanged', fields: { note: 'preserved', priority: 'preserved' } },
              } as const;
              if (keepsAnnotation(choice)) return unchanged;
              if (
                choice.kind !== 'annotation' ||
                choice.subjectId !== subjectId ||
                choice.incarnationId !== incarnationId
              )
                return { ordinal, status: 'stale', result: { outcome: 'stale' } };
              savedNote =
                choice.fields.note === 'clear' ? null : choice.fields.note === 'set' ? archivedNote : savedNote;
              savedPriority =
                choice.fields.priority === 'clear' ? null : choice.fields.priority === 'set' ? 3 : savedPriority;
              const changed = savedNote !== localNote || savedPriority !== 9;
              if (!changed) return unchanged;
              return {
                ordinal,
                status: 'accepted',
                result: {
                  outcome: 'accepted',
                  effect: 'entry.annotations.save',
                  subjectId,
                  incarnationId,
                  annotationRevision: 4,
                  visibility: 'private',
                  fields: {
                    note: savedNote === localNote ? 'preserved' : 'accepted',
                    priority: savedPriority === 9 ? 'preserved' : 'accepted',
                  },
                },
              };
            }),
          },
        };
      },
      results: async () => ({ kind: 'ok', value: { uploadId, state: 'ready', results: [], next: null } }),
      cancel: async () => ({ kind: 'ok', value: { ...status, state: 'cancelled' } }),
      trash: async () => ({ kind: 'ok', value: { uploadId, trashed: true } }),
      entry: async (id) =>
        id === subjectId || (stage === 'entry' && id === reviewBooks[1]!.id)
          ? {
              kind: 'ok',
              value: {
                libraryEntry: {
                  subjectId: id,
                  incarnationId,
                  subject: {
                    id,
                    type: 'schema:Book',
                    label: stage === 'entry' ? reviewBooks[id === subjectId ? 0 : 1]!.labels.en! : book,
                  },
                  state: 'in_progress',
                  audience: 'private',
                  revision: 3,
                  createdAt: '2026-11-04T14:00:00.000Z',
                  updatedAt: '2026-12-02T14:30:00.000Z',
                },
              },
            }
          : { kind: 'refused', status: 404, code: 'not_found' },
      personal: async (id) => {
        if (id !== subjectId) return { kind: 'refused', status: 404, code: 'not_found' };
        if (stage === 'note' && ++reads === 2) return { kind: 'uncertain' };
        return {
          kind: 'ok',
          value: {
            personalEntry: {
              subjectId,
              annotationRevision: 4,
              note: savedNote,
              priority: savedPriority,
              annotationUpdatedAt: '2026-12-04T08:10:00.000Z',
              sourceObservations: [],
            },
          },
        };
      },
      journal: async (id) =>
        id === sessionId
          ? {
              kind: 'ok',
              value: {
                journal: {
                  sessionId,
                  revision: 3,
                  startDate: null,
                  finishDate: null,
                  reflection: 'A second reading',
                  assessment: { meaningRevision: 1, units: 0 },
                },
              },
            }
          : { kind: 'refused', status: 404, code: 'not_found' },
      label: async () => ({
        kind: 'ok',
        value: { label: { id: labelId, name: 'Weekend reading', revision: 1 }, assignments: [], next: null },
      }),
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
      if (
        stage === 'entry' ||
        stage === 'note' ||
        stage === 'upload-unknown' ||
        stage === 'sparse' ||
        stage === 'unsupported'
      )
        return;
      mounted.choose({ ordinal: 2, kind: 'label', target: { mode: 'create' } });
      mounted.choose({
        ordinal: 5,
        kind: 'annotation',
        subjectId,
        incarnationId,
        fields: { note: 'set', priority: 'clear' },
      });
      mounted.choose({
        ordinal: 8,
        kind: 'journal',
        subjectId,
        sessionId,
        fields: { startDate: 'preserve', finishDate: 'preserve', reflection: 'set', assessment: 'preserve' },
      });
      if (stage === 'complete') mounted.choose(keptAnnotation);
      if (stage === 'review') mounted.inspect(mounted.snapshot().state!.page!.rows[3]!);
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
export const ChooseBook: Story = { render: () => <EntryStory stage="entry" /> };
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
    const pages = within(canvas.getByRole('navigation', { name: m.library_archive_entry_records() }));
    await userEvent.click(pages.getByText('2', { selector: 'button' }));
    await expect(await pages.findByText('2', { selector: '[aria-current="page"]' })).toBeVisible();
    const select = await canvas.findByRole('button', { name: m.library_archive_entry_select({ ordinal: 5 }) });
    const mapping = within(select.closest('article')!);
    await userEvent.click(mapping.getByRole('button', { name: m.library_archive_compare_lookup() }));
    const found = await mapping.findByText(new RegExp(book));
    await userEvent.click(canvas.getByRole('button', { name: `3. ${m.library_archive_review_step()}` }));
    await expect(found).not.toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_entry_edit() }));
    await expect(found).toBeVisible();
    await expect(select).toBeEnabled();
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
    const results = within(await canvas.findByRole('region', { name: m.library_archive_results_step() }));
    await expect(await results.findByText(m.library_archive_compare_result())).toBeVisible();
    await expect(canvas.queryByText(m.rwimportsteps_complete())).toBeNull();
    await expect(canvas.queryByText(m.library_archive_recovery_complete_title())).toBeNull();
    await expect(canvas.getByRole('link', { name: m.library_archive_progress_open_session() })).toHaveAttribute(
      'href',
      expect.stringContaining(sessionId),
    );
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_entry_edit() }));
    const records = within(canvas.getByRole('region', { name: m.library_archive_entry_records() }));
    await expect(canvas.getByText(m.rwimportsteps_complete())).toBeVisible();
    await expect(records.getByText(m.library_archive_entry_edit_help())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: `4. ${m.library_archive_results_step()}` }));
    await expect(canvas.queryByText(m.rwimportsteps_complete())).toBeNull();
    const annotation = m.library_archive_present_annotations() + ' · ' + m.library_archive_present_item({ number: 5 });
    const journal = m.library_archive_present_journals() + ' · ' + m.library_archive_present_item({ number: 8 });
    const note = within(results.getByRole('article', { name: annotation }));
    const diary = within(results.getByRole('article', { name: journal }));
    const restored = m.library_archive_receipt_restored({ count: 1 });
    await expect(note.getByText(restored + ' · ' + m.library_archive_receipt_cleared({ count: 1 }))).toBeVisible();
    await expect(note.getByText(m.library_archive_compare_cleared())).toBeVisible();
    await expect(
      note.getByRole('button', { name: m.library_archive_entry_read_current() }),
    ).toHaveAccessibleDescription(annotation);
    await expect(diary.getByText(restored + ' · ' + m.library_archive_receipt_kept({ count: 3 }))).toBeVisible();
    await expect(
      diary.getByRole('link', { name: m.library_archive_progress_open_session() }),
    ).toHaveAccessibleDescription(journal);
    const kept = within(
      results.getByRole('article', {
        name:
          m.library_archive_present_annotations() +
          ' · ' +
          m.library_archive_present_item({ number: keptAnnotation.ordinal }),
      }),
    );
    await expect(kept.getByText(m.library_archive_receipt_kept({ count: 2 }))).toBeVisible();
    await expect(kept.queryByRole('button', { name: m.library_archive_entry_read_current() })).toBeNull();
  },
};

export const MatchPrivateNote: Story = {
  render: () => <EntryStory stage="note" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_archive_compare_lookup() }));
    await expect(await canvas.findByText(new RegExp(book))).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_archive_entry_select({ ordinal: 0 }) })).toBeEnabled();
    await expect(canvas.queryByDisplayValue(incarnationId)).toBeNull();
    await expect(canvas.getByRole('combobox', { name: m.library_archive_personal_priority() })).toHaveTextContent(
      m.library_archive_entry_preserve(),
    );
  },
};

export const RestorePrivateNote: Story = {
  render: () => <EntryStory stage="note" />,
  play: async (context) => {
    await MatchPrivateNote.play!(context);
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    const press = async (name: string) => userEvent.click(await canvas.findByRole('button', { name }));
    await userEvent.click(canvas.getByRole('combobox', { name: m.library_archive_personal_note() }));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('option', { name: m.library_archive_personal_set() }),
    );
    await press(m.library_archive_entry_select({ ordinal: 0 }));
    await press(m.library_archive_entry_selected({ count: 1 }));
    await press(m.library_archive_preflight_run());
    await press(m.library_archive_entry_review());
    const selection = within(canvas.getByRole('region', { name: m.library_archive_entry_selected({ count: 1 }) }));
    await expect(await selection.findByText(localNote)).toBeVisible();
    await userEvent.click(canvas.getByRole('checkbox', { name: m.library_archive_entry_confirm() }));
    await press(m.library_archive_entry_apply());
    await expect(await canvas.findByText(m.rwimportsteps_apply_unknown())).toBeVisible();
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: m.library_archive_recovery_retry_original() })).toHaveFocus(),
    );
    await expect(canvas.queryByRole('link', { name: m.library_archive_entry_subject() })).toBeNull();
    await press(m.library_archive_recovery_retry_original());
    const results = within(await canvas.findByRole('region', { name: m.library_archive_results_step() }));
    const link = results.getByRole('link', { name: m.library_archive_entry_subject() });
    await expect(link).toHaveAttribute('href', expect.stringContaining(subjectId));
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(results.getByText(m.library_archive_compare_preserved())).toBeVisible();
    await press(m.library_archive_entry_read_current());
    await expect(await results.findByText(archivedNote)).toBeVisible();
    await press(m.library_archive_entry_read_current());
    await expect(await results.findByRole('alert')).toHaveTextContent(m.library_archive_compare_failed());
    await expect(results.queryByText(archivedNote)).toBeNull();
    await expect(
      results.getByText(
        m.library_archive_receipt_restored({ count: 1 }) + ' · ' + m.library_archive_receipt_kept({ count: 1 }),
      ),
    ).toBeVisible();
    await press(m.library_archive_entry_read_current());
    await expect(await results.findByText(archivedNote)).toBeVisible();
    await expect(results.getByText('9')).toBeVisible();
  },
};
