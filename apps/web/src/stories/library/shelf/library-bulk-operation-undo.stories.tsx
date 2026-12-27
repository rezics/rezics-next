import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, expect, userEvent, within } from 'storybook/test';
import { useState } from 'react';
import { PatternStory } from '../../page';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { BulkOperation } from '../../../library/bulk-operation-recovery-native';
import type { BulkUndoOutcome } from '../../../library/bulk-operation-undo-evidence';
import { BulkOperationUndoView } from '../../../library/bulk-operation-undo-view';
import type { UndoAttempt, UndoState } from '../../../library/bulk-operation-undo';
import type { LibraryRestoreResult, ReloadedLibraryEntry } from '../../../library/shelf/entries-read';

const meta = {
  title: 'Library/Entries/Bulk Operation Undo',
  id: 'pages-library-bulk-operation-undo',
  parameters: { layout: 'fullscreen', admitted: ['personal_library', 'library_entry.restore'] },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const operationId = '01b5b3de-6ad2-7fc8-a604-e058df922001';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa';
const fixtureCsrf = 'constructed-story-csrf';
// Keep the initial removal time fixed as the reader retries, changes page or revisits the evidence.
const removedAt = Date.now() - 3_600_000;
const atHour = (hours: number) => new Date(removedAt + hours * 3_600_000).toISOString();
const receipt = { deletionId: 'fixture-deletion-one', revision: 12, restoreUntil: atHour(720) };

function operation(action: BulkOperation['action'] = 'remove_from_library', targets = 1): BulkOperation {
  return {
    id: operationId,
    route: 1,
    action,
    state: null,
    collectionId: null,
    selectionKind: 'explicit',
    selectionSource: null,
    phase: 'completed',
    selectionComplete: true,
    occurrencesComplete: true,
    cancelRequested: false,
    counts: {
      scannedCandidates: targets,
      selectedSubjects: targets,
      scannedOccurrences: 0,
      capturedOccurrences: 0,
      targets,
      pending: 0,
      reconciling: 0,
      applied: targets,
      no_effect: 0,
      conflict: 0,
      denied: 0,
      failed: 0,
      cancelled: 0,
    },
    summary: null,
    admittedAt: atHour(-1),
    targetBoundAt: null,
    expiresAt: atHour(23),
    resultsExpireAt: atHour(47),
    finishedAt: atHour(0),
    reason: null,
  };
}

function outcome(ordinal: string, subjectId: string, deletion: BulkUndoOutcome['deletion'] = receipt): BulkUndoOutcome {
  return {
    ordinal,
    target: { family: 'subject' as const, id: subjectId },
    subjectId,
    memberId: null,
    resultingMemberId: null,
    state: 'applied',
    reason: null,
    deletion,
    memberDeletion: null,
  };
}

function readyState({
  action = 'remove_from_library',
  outcomes,
}: {
  action?: BulkOperation['action'];
  outcomes: BulkUndoOutcome[];
}): UndoState {
  return { read: 'ready', operation: operation(action, outcomes.length), page: { outcomes, next: null } };
}

function attempt(
  status: UndoAttempt['status'],
  result?: LibraryRestoreResult,
  target = { subjectId, ...receipt, idempotencyKey: '01b5b3de-6ad2-7fc8-a604-e058df922003' },
): UndoAttempt {
  return {
    status,
    command: {
      ...target,
      credential: 'constructed-original-credential',
    },
    headers: new Headers({ 'X-CSRF-Token': fixtureCsrf }),
    send: async () => ({ ok: false, reason: 'unavailable' }),
    ...(result ? { result } : {}),
  };
}

function fixture({
  label,
  state,
  attempts = new Map<string, UndoAttempt>(),
  authorized = true,
  writeAvailable = true,
}: {
  label: string;
  state?: UndoState;
  attempts?: ReadonlyMap<string, UndoAttempt>;
  authorized?: boolean;
  writeAvailable?: boolean;
}): Story {
  return {
    name: `Constructed fixture / ${label}`,
    parameters: {
      docs: { description: { story: 'Constructed UI fixture; not a native recording or passing interface evidence.' } },
    },
    render: () => (
      <BulkOperationUndoView
        href={`/${getLocale()}/library/operations/${operationId}/undo`}
        authorized={authorized}
        state={state}
        busy={false}
        writeAvailable={writeAvailable}
        csrfToken={fixtureCsrf}
        attempts={attempts}
        locale={getLocale()}
        onRead={fn()}
        onMore={fn()}
        onPrevious={fn()}
        onFirst={fn()}
        onRetryRead={fn()}
        onRestore={fn()}
      />
    ),
  };
}

const restoredEntry: ReloadedLibraryEntry = {
  subjectId,
  state: 'reading',
  revision: 13,
  createdAt: atHour(-42),
  updatedAt: atHour(0),
  subject: null,
};

const restored: LibraryRestoreResult = { ok: true, entry: restoredEntry };
const occupied: LibraryRestoreResult = { ok: false, reason: 'occupied' };
const stale: LibraryRestoreResult = { ok: false, reason: 'stale' };

export const OriginalRemovalReceipt = fixture({
  label: 'original removal receipt and restore deadline',
  state: readyState({ outcomes: [outcome('0', subjectId)] }),
});

const second = '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb';
const third = '0192f3a0-6c1e-7b2a-9d4e-00000000cccc';
const secondReceipt = { ...receipt, deletionId: 'fixture-deletion-two' };
const thirdReceipt = { ...receipt, deletionId: 'fixture-deletion-three' };

function PartialRestore({ interrupted = false }: { interrupted?: boolean }) {
  const [failedRead, setFailedRead] = useState(interrupted);
  const [attempts, setAttempts] = useState(() => {
    const named: ReloadedLibraryEntry = {
      ...restoredEntry,
      subject: {
        id: subjectId,
        type: 'book',
        types: ['book'],
        label: { value: 'Kokoro (2018)', language: 'en' },
        cover: null,
      },
    };
    return new Map<string, UndoAttempt>([
      ['0', attempt('finished', { ok: true, entry: named })],
      [
        '2',
        attempt('finished', stale, {
          subjectId: third,
          ...thirdReceipt,
          idempotencyKey: '01b5b3de-6ad2-7fc8-a604-e058df922005',
        }),
      ],
    ]);
  });
  const page = readyState({
    outcomes: [outcome('0', subjectId), outcome('1', second, secondReceipt), outcome('2', third, thirdReceipt)],
  });
  return (
    <BulkOperationUndoView
      href={`/${getLocale()}/library/operations/${operationId}/undo`}
      authorized
      writeAvailable
      busy={false}
      csrfToken={fixtureCsrf}
      attempts={attempts}
      locale={getLocale()}
      state={failedRead ? { ...page, read: 'unavailable', readRetry: true } : page}
      onRead={() => setFailedRead(false)}
      onFirst={() => setFailedRead(false)}
      onRetryRead={() => setFailedRead(false)}
      onMore={fn()}
      onPrevious={fn()}
      onRestore={(ordinal, retry) => {
        if (ordinal !== '1' || retry || failedRead || attempts.has(ordinal)) throw new Error('Unexpected restore');
        const saved = attempt(
          'finished',
          { ok: true, entry: { ...restoredEntry, subjectId: second } },
          {
            subjectId: second,
            ...secondReceipt,
            idempotencyKey: '01b5b3de-6ad2-7fc8-a604-e058df922004',
          },
        );
        setAttempts(new Map(attempts).set(ordinal, saved));
      }}
    />
  );
}

export const Restored: Story = {
  name: 'One restored, one available, one stale',
  globals: { viewport: { value: 'phone390' } },
  render: () => <PartialRestore />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByRole('listitem');
    await expect(within(rows[0]!).getByText(m.library_bulk_undo_restored())).toBeVisible();
    await expect(within(rows[0]!).getByText(m.library_bulk_undo_removal_applied())).not.toBeVisible();
    await expect(within(rows[1]!).getByRole('button', { name: m.editor_undo() })).toBeEnabled();
    await expect(within(rows[2]!).getByText(m.library_restore_stale())).toBeVisible();
    await expect(canvas.getByText(m.library_bulk_undo_restored_page()).nextElementSibling).toHaveTextContent('1');
    await expect(canvas.getByText(m.library_bulk_undo_available()).nextElementSibling).toHaveTextContent('1');
    await expect(canvas.getAllByRole('button', { name: m.editor_undo() })).toHaveLength(1);
  },
};

export const InterruptedRead: Story = {
  name: 'Reload results without repeating the restore',
  render: () => <PartialRestore interrupted />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.rwshelfoperation_read_retry())).toBeVisible();
    await expect(canvas.getByText(m.library_bulk_undo_restored())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.editor_undo() })).toBeDisabled();
  },
};

export const OccupiedConflict = fixture({
  label: 'occupied conflict',
  state: readyState({ outcomes: [outcome('0', subjectId)] }),
  attempts: new Map([['0', attempt('finished', occupied)]]),
});

export const StaleAndExpiredReceipt = fixture({
  label: 'stale and expired receipt',
  state: readyState({
    outcomes: [
      outcome('0', '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb', { ...receipt, restoreUntil: '2000-01-01T00:00:00.000Z' }),
      outcome('1', subjectId),
    ],
  }),
  attempts: new Map([['1', attempt('finished', stale)]]),
});

// The reader stayed on this page past the results cutoff. Both original receipts are still current.
const earlierReceipt = { ...receipt, restoreUntil: atHour(720 - 48) };
export const UncertainSameCommandRetry: Story = {
  ...fixture({
    label: 'retry the submitted restore after results expire',
    state: {
      read: 'ready',
      operation: {
        ...operation('remove_from_library', 2),
        admittedAt: atHour(-49),
        expiresAt: atHour(-25),
        finishedAt: atHour(-48),
        resultsExpireAt: atHour(-1),
      },
      page: {
        outcomes: [
          outcome('0', subjectId, earlierReceipt),
          outcome('1', second, { ...secondReceipt, restoreUntil: earlierReceipt.restoreUntil }),
        ],
        next: null,
      },
    },
    attempts: new Map([
      [
        '0',
        attempt('uncertain', undefined, {
          subjectId,
          ...earlierReceipt,
          idempotencyKey: '01b5b3de-6ad2-7fc8-a604-e058df922003',
        }),
      ],
    ]),
  }),
  globals: { viewport: { value: 'phone390' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: m.library_entry_restore_retry_action() })).toBeEnabled();
    await expect(canvas.getByText(m.library_bulk_undo_results_ended())).toBeVisible();
    await expect(canvas.getByText(m.library_bulk_undo_available()).nextElementSibling).toHaveTextContent('0');
    await expect(canvas.queryByRole('button', { name: m.editor_undo() })).toBeNull();
  },
};

export const RetainedAttemptOnAnotherPage = fixture({
  label: 'uncertain restore after paging',
  state: {
    read: 'ready',
    operation: operation('remove_from_library', 2),
    previous: true,
    page: { outcomes: [outcome('1', '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb', null)], next: null },
  },
  attempts: new Map([['0', attempt('uncertain')]]),
});

export const WrongOperationAction = fixture({
  label: 'wrong operation action',
  state: readyState({ action: 'set_status', outcomes: [outcome('0', subjectId)] }),
});

export const ReadUnavailableRetry = fixture({
  label: 'read unavailable and retry',
  state: { read: 'unavailable', readRetry: true },
});

export const RetiredWriteAdmission = fixture({
  label: 'retired write admission',
  state: readyState({ outcomes: [outcome('0', subjectId)] }),
  attempts: new Map([['0', attempt('uncertain')]]),
  writeAvailable: false,
});

function RestoreJourney() {
  const [attempts, setAttempts] = useState(new Map<string, UndoAttempt>());
  const [laterPage, setLaterPage] = useState(false);
  const state: UndoState = {
    read: 'ready',
    operation: operation('remove_from_library', 4),
    previous: laterPage,
    page: laterPage
      ? { outcomes: [outcome('3', '0192f3a0-6c1e-7b2a-9d4e-00000000dddd', null)], next: null }
      : {
          outcomes: [
            outcome('0', subjectId),
            outcome('1', '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb', null),
            outcome('2', '0192f3a0-6c1e-7b2a-9d4e-00000000cccc', { ...receipt, restoreUntil: '2020-10-25T02:00:00Z' }),
          ],
          next: 'fixture-next-page',
        },
  };
  const path = `/library/operations/${operationId}/undo`;
  return (
    <PatternStory path={path} visitor="Signed In">
      <BulkOperationUndoView
        href={`/${getLocale()}${path}`}
        authorized
        state={state}
        busy={false}
        writeAvailable
        csrfToken={fixtureCsrf}
        attempts={attempts}
        locale={getLocale()}
        onRead={fn()}
        onMore={() => setLaterPage(true)}
        onPrevious={() => setLaterPage(false)}
        onFirst={() => setLaterPage(false)}
        onRetryRead={fn()}
        onRestore={(ordinal, retry) => {
          const previous = attempts.get(ordinal);
          if (ordinal !== '0' || Boolean(previous) !== Boolean(retry)) throw new Error('Unexpected restore');
          const current: UndoAttempt = previous
            ? { ...previous, status: 'finished', result: restored }
            : attempt('uncertain');
          setAttempts(new Map([[ordinal, current]]));
        }}
      />
    </PatternStory>
  );
}

export const ReviewAndRetry: Story = {
  render: () => <RestoreJourney />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const undo = await canvas.findByRole('button', { name: m.editor_undo() });
    await expect(canvas.getByText(m.library_bulk_undo_expired())).toBeVisible();
    await expect(canvas.getByText(m.rw_portability_undo_unavailable())).toBeVisible();
    await userEvent.click(undo);
    await expect(await canvas.findByText(m.library_bulk_undo_uncertain())).toBeVisible();
    await expect(canvas.getByText(m.library_entry_restore_original_deadline())).toBeVisible();
    await expect(canvas.queryByText(m.library_removed())).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.editor_undo() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.bulk_operation_more() }));
    await expect(canvas.queryByRole('link', { name: m.library_bulk_recovery_heading() })).toBeNull();
    const jump = m.rwshelfoperation_restore_jump({ ordinal: m.library_archive_present_item({ number: 1 }) });
    await userEvent.click(canvas.getByRole('button', { name: jump }));
    await expect(
      canvas.getByRole('heading', {
        name: m.library_archive_present_item({ number: 1 }),
      }),
    ).toHaveFocus();
    await userEvent.click(await canvas.findByRole('button', { name: m.library_entry_restore_retry_action() }));
    await expect(await canvas.findByText(m.library_bulk_undo_restored())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: jump })).toBeNull();
    await expect(canvas.queryByText(m.library_bulk_undo_restored_page())).toBeNull();
    await expect(canvas.getByRole('link', { name: m.library_bulk_recovery_heading() })).toHaveAttribute(
      'href',
      expect.stringContaining(`/library/operations/${operationId}`),
    );
  },
};
