import { CollectionSaveReview } from '../../../library/collections/editor/collection-save-review/review';
import { buildCollectionSaveReviewPlan } from '../../../library/collections/editor/collection-member-edit-plan';
import { readingGroupMembers } from '../../../kernel/fixtures/collection-showcase';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, expect, userEvent, within } from 'storybook/test';
import { useState } from 'react';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareRemovalReport, restoredReportEntries } from '../../../kernel/fake/library-entry-undo';
import subject from '../../../kernel/recorded/subject.json';
import { PageStory, PatternStory } from '../../page';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { BulkOccurrenceRemoveJourneyControls } from '../../../library/bulk-occurrence-remove-review';
import { LibraryBulkOperationRecoveryView } from '../../../library/bulk-operation-recovery-view';
import type { BulkOperation } from '../../../library/bulk-operation-recovery-native';
import type { LibraryBulkOutcome, LibraryBulkRecoveryRead } from '../../../library/bulk-operation-recovery';

const meta = {
  title: 'Library/Entries/Bulk Operation Recovery',
  id: 'pages-library-bulk-operation-recovery',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const operationId = '01b5b3de-6ad2-7fc8-a604-e058df922001';
const sourceId = '01b5b3de-6ad2-7fc8-a604-e058df922002';
const retiredAddressId = '01b5b3de-6ad2-7fc8-a604-e058df922099';

const workingCounts: BulkOperation['counts'] = {
  scannedCandidates: 3,
  selectedSubjects: 3,
  scannedOccurrences: 0,
  capturedOccurrences: 0,
  targets: 3,
  pending: 1,
  reconciling: 1,
  applied: 1,
  no_effect: 0,
  conflict: 0,
  denied: 0,
  failed: 0,
  cancelled: 0,
};

const mixedCounts: BulkOperation['counts'] = {
  ...workingCounts,
  pending: 0,
  reconciling: 0,
  conflict: 1,
  failed: 1,
};

const oneCompletedCount: BulkOperation['counts'] = {
  ...workingCounts,
  scannedCandidates: 1,
  selectedSubjects: 1,
  targets: 1,
  pending: 0,
  reconciling: 0,
  applied: 1,
};

const pagedCounts: BulkOperation['counts'] = {
  ...oneCompletedCount,
  scannedCandidates: 21,
  selectedSubjects: 21,
  targets: 21,
  applied: 21,
};

function operation(phase: BulkOperation['phase'], counts: BulkOperation['counts'] = workingCounts): BulkOperation {
  return {
    id: operationId,
    route: 1,
    action: 'set_status',
    state: 'planned',
    collectionId: null,
    selectionKind: 'explicit',
    selectionSource: null,
    phase,
    selectionComplete: true,
    occurrencesComplete: true,
    cancelRequested: false,
    counts,
    summary: null,
    admittedAt: '2026-11-03T01:00:00.000Z',
    targetBoundAt: null,
    expiresAt: '2026-11-04T01:00:00.000Z',
    resultsExpireAt: '2026-11-05T01:00:00.000Z',
    finishedAt: phase === 'applying' ? null : '2026-11-03T02:00:00.000Z',
    reason: null,
  };
}

function outcome(
  state: LibraryBulkOutcome['state'],
  ordinal: string,
  subjectId: string,
  reason: LibraryBulkOutcome['reason'] = null,
): LibraryBulkOutcome {
  return {
    ordinal,
    target: { family: 'subject' as const, id: subjectId },
    subjectId,
    memberId: null,
    resultingMemberId: null,
    state,
    reason,
    deletion: null,
    memberDeletion: null,
  };
}

function fixture({
  label,
  read,
  addressOperationId = operationId,
  authorized = true,
}: {
  label: string;
  read: LibraryBulkRecoveryRead;
  addressOperationId?: string;
  authorized?: boolean;
}): Story {
  return {
    name: `Constructed fixture / ${label}`,
    parameters: {
      docs: { description: { story: 'Constructed UI fixture; not a native recording or passing interface evidence.' } },
    },
    render: () => (
      <LibraryBulkOperationRecoveryView
        addressOperationId={addressOperationId}
        authorized={authorized}
        read={read}
        readAgain={fn()}
        readPage={fn()}
        cancel={fn()}
      />
    ),
  };
}

export const WorkingAdmittedOperation = fixture({
  label: 'working admitted operation',
  read: {
    state: 'available',
    operation: operation('applying'),
    outcomes: [
      outcome('applied', '0', '0192f3a0-6c1e-7b2a-9d4e-000000000001'),
      outcome('pending', '1', '0192f3a0-6c1e-7b2a-9d4e-000000000002'),
      outcome('reconciling', '2', '0192f3a0-6c1e-7b2a-9d4e-000000000003'),
    ],
    next: null,
  },
});

export const CompletedMixedResults = fixture({
  label: 'completed mixed per-target results',
  read: {
    state: 'available',
    operation: operation('completed_with_errors', mixedCounts),
    outcomes: [
      outcome('applied', '0', '0192f3a0-6c1e-7b2a-9d4e-000000000001'),
      outcome('conflict', '1', '0192f3a0-6c1e-7b2a-9d4e-000000000002', 'missing_target'),
      outcome('failed', '2', '0192f3a0-6c1e-7b2a-9d4e-000000000003', 'dependency_unavailable'),
    ],
    next: null,
  },
});

export const ReadUnavailableRetry = fixture({
  label: 'read unavailable and retry',
  read: { state: 'unavailable', operationId },
});

export const ForbiddenAddress = fixture({
  label: 'forbidden address',
  authorized: false,
  read: { state: 'forbidden', operationId },
});

export const RetiredAddress = fixture({
  label: 'retired address',
  read: {
    state: 'available',
    operation: operation('completed', oneCompletedCount),
    outcomes: [outcome('applied', '0', '0192f3a0-6c1e-7b2a-9d4e-000000000001')],
    next: null,
  },
  addressOperationId: retiredAddressId,
});

export const ExpiredReport = fixture({
  label: 'expired report',
  read: { state: 'expired', operationId },
});

export const PagedResults = fixture({
  label: 'paged results',
  read: {
    state: 'available',
    operation: operation('completed', pagedCounts),
    outcomes: Array.from({ length: 20 }, (_, index) =>
      outcome('applied', String(index), `0192f3a0-6c1e-7b2a-9d4e-${String(index + 1).padStart(12, '0')}`),
    ),
    next: 'native-cursor-fixture',
  },
});

const mixedPage = Array.from({ length: 20 }, (_, index): LibraryBulkOutcome => {
  const subject = `0192f3a0-6c1e-7b2a-9d4e-${String(index + 1).padStart(12, '0')}`;
  if (index === 12) return { ...outcome('conflict', '12', subject), reason: 'missing_target' };
  if (index === 15) return outcome('denied', '15', subject);
  if (index === 18) return outcome('failed', '18', subject);
  return outcome('applied', String(index), subject);
});

function MixedPageJourney() {
  const [page, setPage] = useState<'start' | 'sparse' | 'last'>('start');
  const [failed, setFailed] = useState(false);
  const report = operation('completed_with_errors', { ...pagedCounts, applied: 18, denied: 1, conflict: 1, failed: 1 });
  const outcomes =
    page === 'start'
      ? mixedPage
      : page === 'last'
        ? [outcome('applied', '20', '0192f3a0-6c1e-7b2a-9d4e-000000000021')]
        : [];
  const next = page === 'start' ? 'sparse' : page === 'sparse' ? 'last' : null;
  return (
    <PatternStory path={`/library/operations/${operationId}`} visitor="Signed In">
      <LibraryBulkOperationRecoveryView
        addressOperationId={operationId}
        authorized
        read={{ state: 'available', operation: report, outcomes, next }}
        readAgain={() => setFailed(false)}
        cursor={page === 'start' ? undefined : page}
        trail={
          page === 'last'
            ? { page: 3, prior: [undefined, 'sparse'] }
            : page === 'sparse'
              ? { page: 2, prior: [undefined] }
              : { page: 1, prior: [] }
        }
        readPage={(id, cursor, move) => {
          if (move === 'first') return setPage('start');
          if (move === 'previous' && cursor === 'sparse') return setPage(cursor);
          if (id !== operationId || cursor !== next) throw new Error('Unexpected report page');
          if (cursor === 'sparse' && !failed) setFailed(true);
          else {
            setFailed(false);
            setPage(cursor === 'sparse' ? 'sparse' : 'last');
          }
        }}
        readFailed={failed}
        readRetry={() => {
          if (!failed) throw new Error('Unexpected read retry');
          setFailed(false);
          setPage('sparse');
        }}
      />
    </PatternStory>
  );
}

export const MixedPageReview: Story = {
  render: () => <MixedPageJourney />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const click = async (name: string) => userEvent.click(await canvas.findByRole('button', { name }));
    const filter = async (status: string) => {
      await userEvent.click(canvas.getByRole('combobox', { name: m.rwmultiresult_filter() }));
      const name = m.library_bulk_status_result_count({ status, count: 1 });
      await userEvent.click(await page.findByRole('option', { name }));
    };
    await click(m.rwmultiresult_first_issue());
    await expect(canvas.getByText(m.library_bulk_recovery_reason_missing()).closest('li')).toHaveFocus();
    await click(m.rwmultiresult_window());
    await expect(canvas.getByRole('heading', { name: m.bulk_operation_results() })).toHaveFocus();
    await filter(m.library_bulk_status_denied());
    await expect(canvas.getByText(m.rwmultiresult_shown({ shown: 1, total: 20 }))).toBeVisible();
    await userEvent.click(canvas.getByText(m.library_archive_present_item({ number: 16 })));
    await expect(canvas.getByText('denied', { selector: 'code' })).toBeVisible();
    await expect(canvas.getByText(m.rwmultiresult_no_reason())).toBeVisible();
    await click(m.rwmultiresult_reset());
    await expect(canvas.getByRole('combobox', { name: m.rwmultiresult_filter() })).toHaveFocus();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(20);
    await filter(m.library_bulk_status_conflict());
    await userEvent.click(canvas.getByText('2', { selector: 'nav button' }));
    await expect(canvas.getByText(m.rwshelfoperation_read_retry())).toBeVisible();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(1);
    await expect(canvas.getByText(m.library_bulk_recovery_reason_missing())).toBeVisible();
    await userEvent.click(canvas.getByText(m.library_archive_present_item({ number: 13 })));
    await expect(canvas.getByText('missing_target')).toBeVisible();
    await click(m.library_bulk_recovery_read_again());
    await expect(canvas.getByText(m.public_read_sparse())).toBeVisible();
    await expect(canvas.queryByRole('combobox', { name: m.rwmultiresult_filter() })).toBeNull();
    await userEvent.click(canvas.getByText('3', { selector: 'nav button' }));
    await userEvent.click(canvas.getByText(m.library_archive_present_item({ number: 21 })));
    await expect(canvas.getByText('0192f3a0-6c1e-7b2a-9d4e-000000000021')).toBeVisible();
    await userEvent.click(canvas.getByText('1', { selector: 'nav button' }));
    await expect(canvas.getAllByRole('listitem')).toHaveLength(20);
    await click(m.rwmultiresult_controls());
    await expect(canvas.getByRole('heading', { name: m.library_bulk_recovery_heading() })).toHaveFocus();
  },
};

function CancellationJourney() {
  const [stage, setStage] = useState<'uncertain' | 'requested' | 'cancelled'>('uncertain');
  const stopped = stage === 'cancelled';
  const counts = stopped ? { ...workingCounts, pending: 0, reconciling: 0, applied: 2, cancelled: 1 } : workingCounts;
  return (
    <LibraryBulkOperationRecoveryView
      addressOperationId={operationId}
      authorized
      read={{
        state: 'available',
        operation: { ...operation(stopped ? 'cancelled' : 'applying', counts), cancelRequested: stage !== 'uncertain' },
        outcomes: [
          outcome('applied', '0', '0192f3a0-6c1e-7b2a-9d4e-000000000001'),
          outcome(stopped ? 'cancelled' : 'pending', '1', '0192f3a0-6c1e-7b2a-9d4e-000000000002'),
          outcome(stopped ? 'applied' : 'reconciling', '2', '0192f3a0-6c1e-7b2a-9d4e-000000000003'),
        ],
        next: null,
      }}
      readAgain={() => {
        if (stage === 'requested') setStage('cancelled');
      }}
      readPage={fn()}
      cancelState={stage === 'uncertain' ? 'uncertain' : 'accepted'}
      retryCancel={() => setStage('requested')}
    />
  );
}

export const UncertainCancellation: Story = {
  name: 'Constructed fixture / uncertain original cancellation',
  render: () => <CancellationJourney />,
};

const removedOperationId = '01b5b3de-6ad2-7fc8-a604-e058df922011';
const reportPath = `/library/operations/${removedOperationId}`;

function prepareRemovedEntries() {
  const requests = prepareStoryServerRequests();
  const removedAt = Date.now() - 3_600_000;
  const atHour = (hours: number) => new Date(removedAt + hours * 3_600_000).toISOString();
  const release = prepareRemovalReport(
    {
      ...operation('completed_with_errors', mixedCounts),
      id: removedOperationId,
      action: 'remove_from_library',
      state: null,
      admittedAt: atHour(-1),
      finishedAt: atHour(0),
      expiresAt: atHour(23),
      resultsExpireAt: atHour(47),
    },
    {
      outcomes: [
        {
          ...outcome('applied', '0', subject.subject.id),
          deletion: { deletionId: 'undo-ok', revision: 12, restoreUntil: atHour(720) },
        },
        outcome('conflict', '1', '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb', 'revision_mismatch'),
        outcome('failed', '2', '0192f3a0-6c1e-7b2a-9d4e-00000000cccc', 'dependency_unavailable'),
      ],
      next: null,
    },
  );
  return () => {
    release();
    requests();
  };
}

export const EligibleRemoval: Story = {
  name: 'One restorable removal in a mixed report',
  parameters: {
    admitted: ['personal_library', 'library_operation.get', 'library_operation.outcomes', 'library_entry.restore'],
  },
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={reportPath} prepareFixture={prepareRemovedEntries} />
  ),
};

export const RestoreFromReport: Story = {
  ...EligibleRemoval,
  name: 'Interaction · restore the eligible removal and return to its report',
  tags: ['!dev', 'interaction'],
  play: async ({ canvas }) => {
    const report = `/${getLocale()}${reportPath}`;
    const review = { name: m.library_filtered_entry_remove_restore() };
    const link = await canvas.findByRole('link', review);
    await expect(link).toHaveAttribute('href', report + '/undo');
    await userEvent.click(link);
    const undo = await canvas.findByRole('button', { name: m.editor_undo() });
    await expect(restoredReportEntries()).toEqual([]);
    await userEvent.click(undo);
    await expect(await canvas.findByText(m.library_bulk_undo_restored())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.editor_undo() })).toBeNull();
    await expect(restoredReportEntries()).toEqual([subject.subject.id]);
    const back = canvas.getByRole('link', { name: m.library_bulk_recovery_heading() });
    await expect(back).toHaveAttribute('href', report);
    await userEvent.click(back);
    await expect(await canvas.findByRole('link', review)).toHaveAttribute('href', report + '/undo');
    await expect(restoredReportEntries()).toEqual([subject.subject.id]);
  },
};

export const RemovalReport: Story = {
  render: () => (
    <PatternStory path={`/library/operations/${operationId}`} visitor="Signed In">
      <LibraryBulkOperationRecoveryView
        addressOperationId={operationId}
        authorized
        read={{
          state: 'available',
          operation: {
            ...operation('completed_with_errors', mixedCounts),
            action: 'remove_from_library',
            state: null,
            selectionKind: 'query',
            selectionSource: {
              id: sourceId,
              revision: 12,
              membershipKind: 'curated',
              exposure: 'private',
              sourceDigest: 'a'.repeat(64),
              filter: JSON.stringify({ statement: { property: 'P31', in: ['book'] } }),
              sort: 'id',
              scannedCandidates: 3,
              selectedSubjects: 3,
            },
          },
          next: null,
          outcomes: [
            outcome('applied', '0', '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa'),
            outcome('conflict', '1', '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb', 'revision_mismatch'),
            outcome('failed', '2', '0192f3a0-6c1e-7b2a-9d4e-00000000cccc', 'dependency_unavailable'),
          ],
        }}
        readAgain={fn()}
        readPage={fn()}
      />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText(m.catalogue_technical_details()));
    await expect(await canvas.findByText(operationId)).toBeVisible();
    const source = canvas.getByRole('link', { name: m.library_filtered_add_source() });
    await expect(source).toHaveAttribute('href', `/${getLocale()}/collections/${sourceId}`);
    await expect(await canvas.findByRole('link', { name: m.library_filtered_entry_remove_restore() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/library/operations/${operationId}/undo`),
    );
    await expect(canvas.queryByRole('button', { name: m.editor_undo() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_bulk_recovery_cancel() })).toBeNull();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3);
  },
};

export const CollectionMemberResults: Story = {
  render: () => {
    const removal: BulkOperation = {
      ...operation('completed', {
        ...oneCompletedCount,
        scannedCandidates: 0,
        selectedSubjects: 0,
        targets: 2,
        scannedOccurrences: 2,
        capturedOccurrences: 2,
        applied: 2,
      }),
      action: 'remove_from_collection',
      state: null,
      collectionId: sourceId,
      destinationVisibility: 'private',
      selectionKind: 'occurrences',
    };
    const outcomes = [0, 1].map((index) => ({
      ...outcome('applied', String(index), '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa'),
      memberId: '0192f3a0-6c1e-7b2a-9d4e-00000000bbb' + index,
      memberDeletion: {
        deletionId: '0192f3a0-6c1e-7b2a-9d4e-00000000ccc' + index,
        revision: 3 + index,
        purgeAfter: '2099-11-04T00:00:00.000Z',
      },
    }));
    return (
      <PatternStory path={'/library/operations/' + operationId} visitor="Signed In">
        <div className="mx-auto max-w-3xl px-4 py-6">
          <BulkOccurrenceRemoveJourneyControls
            state={{
              phase: 'confirmed',
              operation: removal,
              read: { state: 'ready', operation: removal, page: { outcomes, next: null } },
            }}
            canRead
            canPreview={false}
            canConfirm={false}
            onPreview={fn()}
            onRetryPreview={fn()}
            onConfirm={fn()}
            onRetryConfirm={fn()}
            onRead={fn()}
            onReadMore={fn()}
          />
        </div>
      </PatternStory>
    );
  },
};

export const SavedCollectionRemovals: Story = {
  render: () => {
    const initial = readingGroupMembers(getLocale()).slice(0, 2);
    const metadata = {
      title: 'Weekend reading',
      description: null,
      visibility: null,
      presentationKind: null,
      capabilities: [],
      coverMediaId: null,
    };
    const plan = buildCollectionSaveReviewPlan({
      collectionId: sourceId,
      revision: 5,
      firstPage: true,
      initial,
      desired: [],
      before: metadata,
      after: metadata,
      batchRemovalIds: new Set(initial.map((item) => item.id)),
    });
    const undo = initial.map((item, i) => ({
      collectionId: sourceId,
      memberId: item.id,
      revision: 6,
      deletionId: '0192f3a0-6c1e-7b2a-9d4e-00000000ccc' + i,
    }));
    return (
      <div className="mx-auto max-w-3xl px-4 py-6">
        <CollectionSaveReview
          plan={plan}
          initial={initial}
          desired={[]}
          complete
          outcomes={[{ stepId: 'remove-batch', status: 'confirmed', revision: 6, undo }]}
        />
      </div>
    );
  },
};
