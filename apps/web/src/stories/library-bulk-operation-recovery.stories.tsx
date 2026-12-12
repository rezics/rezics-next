import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, expect, within } from 'storybook/test';
import { PatternStory } from './page';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { LibraryBulkOperationRecoveryView } from '../library/bulk-operation-recovery-view';
import type { BulkOperation } from '../library/bulk-operation-recovery-native';
import type { LibraryBulkOutcome, LibraryBulkRecoveryRead } from '../library/bulk-operation-recovery';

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

function outcome(state: LibraryBulkOutcome['state'], ordinal: string, subjectId: string): LibraryBulkOutcome {
  return {
    ordinal,
    subjectId,
    memberId: null,
    resultingMemberId: null,
    state,
    reason: null,
    deletion: null,
    memberDeletion: null,
  };
}

function fixture({
  label,
  read,
  addressOperationId = operationId,
  authorized = true,
  cancelState = 'idle',
}: {
  label: string;
  read: LibraryBulkRecoveryRead;
  addressOperationId?: string;
  authorized?: boolean;
  cancelState?: 'idle' | 'capturing' | 'pending' | 'uncertain' | 'refused' | 'accepted';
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
        readMore={fn()}
        cancel={fn()}
        retryCancel={fn()}
        cancelState={cancelState}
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
      outcome('applied', '0', 'fixture-subject-one'),
      outcome('pending', '1', 'fixture-subject-two'),
      outcome('reconciling', '2', 'fixture-subject-three'),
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
      outcome('applied', '0', 'fixture-subject-one'),
      outcome('conflict', '1', 'fixture-subject-two'),
      outcome('failed', '2', 'fixture-subject-three'),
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
    outcomes: [outcome('applied', '0', 'fixture-subject-one')],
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
      outcome('applied', String(index), `fixture-subject-${String(index + 1).padStart(2, '0')}`),
    ),
    next: 'native-cursor-fixture',
  },
});

export const UncertainCancellation = fixture({
  label: 'uncertain original cancellation',
  read: {
    state: 'available',
    operation: operation('applying'),
    outcomes: [
      outcome('applied', '0', 'fixture-subject-one'),
      outcome('pending', '1', 'fixture-subject-two'),
      outcome('reconciling', '2', 'fixture-subject-three'),
    ],
    next: null,
  },
  cancelState: 'uncertain',
});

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
            outcome('conflict', '1', '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb'),
            outcome('failed', '2', '0192f3a0-6c1e-7b2a-9d4e-00000000cccc'),
          ],
        }}
        readAgain={fn()}
        readMore={fn()}
      />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(operationId)).toBeVisible();
    const source = canvas.getByRole('link', { name: m.library_filtered_add_source({ id: sourceId }) });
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
