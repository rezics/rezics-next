import { lookupFixture } from '../../support/subject-lookup';
import { encyclopediaEntries } from '../../../kernel/fake/reference-showcase';
import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory, PatternStory } from '../../page';
import {
  ArchiveCollectionChooser,
  ArchiveOccurrenceChooser,
  ArchiveRecoveryReview,
} from '../../../library/archive-collection-recovery/review';
import {
  ArchiveRecoveryConflict,
  ArchiveRecoveryResults,
  ArchiveRecoveryUnknown,
} from '../../../library/archive-collection-recovery/results';
import { PrivateArchiveCollectionRecoveryPage } from '../../../library/archive-collection-recovery/page';
import { ArchiveCollectionRecoveryPortContext } from '../../../library/archive-collection-recovery/port';
import { ArchiveCollectionRecoveryUpload } from '../../../library/archive-collection-recovery/upload';
import type {
  RecoveryPort,
  RecoveryCollection,
  RecoveryCollectionsPage,
  RecoveryOccurrence,
  RecoveryOccurrencesPage,
  RecoveryOutcomesPage,
  RecoveryReview,
  RecoveryStatus,
} from '../../../library/archive-collection-recovery/contract';
import { makeReviewBody, type OccurrenceSelection } from '../../../library/archive-collection-recovery/selection';
import { RecoveryPresentationTypesContext } from '../../../library/archive-collection-recovery/presentation';
import { useState } from 'react';
import { advanceTrail, type PageTrail } from '../../../search/visited-pages';
import { ArchiveReceivingCollection } from '../../../library/archive-collection-recovery/receiving';
import type { ReceivingCollectionReadback } from '../../../library/archive-collection-recovery/readback';
import {
  commitReceivingRead,
  emptyReceivingReadWindow,
  receivingReadTarget,
  type ReceivingReadWindow,
} from '../../../library/archive-collection-recovery/receiving-window';

const idleReceivingActions = {
  onPage: () => undefined,
  onRetry: () => undefined,
};

const subject: EntityPickerSubject = {
  id: '00000000-0000-4000-8000-000000000026',
  title: 'Current canonical Subject',
  types: ['schema:Book'],
  typeLabel: 'Book',
  year: 2024,
  cover: null,
};
const collection: RecoveryCollection = {
  id: '00000000-0000-4000-8000-000000000022',
  title: 'Curated reading list',
  description: 'The archive description is shown before creating a private destination.',
  metadataValid: true,
  visibility: 'private',
  membershipKind: 'manual',
  builtinKind: null,
  presentationKind: 'collection',
  memberCount: 2,
  orderedCount: 2,
  eligible: true,
  membershipComplete: true,
  orderComplete: true,
  visibilityDisposition: 'private',
  unsupported: null,
};
const presentationEvidence = {
  presentationKind: 'collection',
  presentationDisposition: 'unsupported_current_meaning',
  presentationAdmissible: false,
  presentationReleaseDigest: 'a'.repeat(64),
};
const occurrenceRows: RecoveryOccurrence[] = [
  {
    sourceOccurrenceId: '00000000-0000-4000-8000-000000000024',
    sourceTarget: { family: 'subject', id: '00000000-0000-7000-8000-000000000023' },
    sourceSubjectId: '00000000-0000-7000-8000-000000000023',
    note: 'First occurrence note',
    notePresent: true,
    noteValid: true,
    noteState: 'value',
    orderKey: 'a0',
    orderPresent: true,
    orderState: 'supported',
  },
  {
    sourceOccurrenceId: '00000000-0000-4000-8000-000000000025',
    sourceTarget: { family: 'post', id: '00000000-0000-7000-8000-000000000027' },
    sourceSubjectId: null,
    note: 'Second occurrence note',
    notePresent: true,
    noteValid: true,
    noteState: 'value',
    orderKey: 'a1',
    orderPresent: true,
    orderState: 'supported',
  },
];
const selected: OccurrenceSelection = new Map(occurrenceRows.map((row) => [row.sourceOccurrenceId, row]));
const status: RecoveryStatus = {
  uploadId: '00000000-0000-4000-8000-000000000021',
  state: 'partial',
  createdAt: null,
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  manifest: null,
  coverage: [
    {
      section: 'collections',
      capture: 'present',
      treatment: 'requires-explicit-mapping',
      rows: 1,
      reason: 'supported',
    },
    { section: 'entries', capture: 'empty', treatment: 'retained-unsupported', rows: 0, reason: 'not captured' },
  ],
  sourceRecordCount: 4,
  selectedCollectionId: collection.id,
  selectedOccurrences: 2,
  cancelRequested: false,
  collectionId: '00000000-0000-4000-8000-000000000027',
  confirmation: null,
  fullRestoration: false,
  presentation: { state: 'unattempted', kind: null, source: null, releaseDigest: null, reason: null },
  pin: { state: 'unsupported', reason: null },
  sectionReasons: {},
};
const page: RecoveryCollectionsPage = {
  ...status,
  state: 'preview',
  collectionId: null,
  selectedCollectionId: null,
  selectedOccurrences: 0,
  next: 'native-next-cursor',
  collections: [collection],
};
const outcomes: RecoveryOutcomesPage = {
  ...status,
  next: null,
  collection: { id: status.collectionId!, visibility: 'private' },
  outcomes: [
    {
      sourceOccurrenceId: occurrenceRows[0]!.sourceOccurrenceId,
      sourceTarget: occurrenceRows[0]!.sourceTarget,
      target: { family: 'subject', id: subject.id },
      sourceSubjectId: occurrenceRows[0]!.sourceSubjectId,
      targetSubjectId: subject.id,
      nativeMemberId: '00000000-0000-4000-8000-000000000028',
      note: occurrenceRows[0]!.note,
      notePresent: true,
      noteValid: true,
      sourceNoteState: 'value',
      orderKey: occurrenceRows[0]!.orderKey,
      orderPresent: true,
      addState: 'applied',
      noteState: 'applied',
      orderState: 'applied',
      outcomeReason: null,
      outcome: 'applied',
    },
    {
      sourceOccurrenceId: occurrenceRows[1]!.sourceOccurrenceId,
      sourceTarget: occurrenceRows[1]!.sourceTarget,
      target: null,
      sourceSubjectId: occurrenceRows[1]!.sourceSubjectId,
      targetSubjectId: null,
      nativeMemberId: null,
      note: occurrenceRows[1]!.note,
      notePresent: true,
      noteValid: true,
      sourceNoteState: 'value',
      orderKey: occurrenceRows[1]!.orderKey,
      orderPresent: true,
      addState: 'unresolved',
      noteState: 'unsupported',
      orderState: 'unsupported',
      outcomeReason: 'resource_unavailable',
      outcome: 'partial',
    },
  ],
};

const meta = {
  title: 'Library/Collections/Archive Collection Recovery',
  id: 'pages-library-archive-collection-recovery',
  component: ArchiveCollectionRecoveryUpload,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story, context) =>
      context.id.endsWith('--upload') ? (
        <Story />
      ) : (
        <PatternStory visitor="Signed In" path="/library/recover-collections">
          <Story />
        </PatternStory>
      ),
  ],
  args: {
    busy: false,
    locked: false,
    isCurrent: () => true,
    originalName: null,
    completed: null,
    onUpload: async () => undefined,
    onUseOriginal: async () => undefined,
    onUseCompleted: async () => undefined,
  },
} satisfies Meta<typeof ArchiveCollectionRecoveryUpload>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Upload: Story = {
  render: () => <PageStory visitor="Signed In" path="/library/recover-collections" />,
};

export const PreparingArchive: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const file = new File(['{}'], 'library.json', { type: 'application/json' });
    Object.defineProperty(file, 'arrayBuffer', { value: () => new Promise<ArrayBuffer>(() => undefined) });
    await userEvent.upload(canvas.getByLabelText(m.library_archive_recovery_file()), file);
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_recovery_upload_action() }));
    await expect(await canvas.findByRole('status')).toHaveTextContent(m.library_archive_recovery_preparing());
  },
};

export const ArchiveReadFailed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const file = new File(['{}'], 'library.json', { type: 'application/json' });
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => {
        throw new Error('File read failed');
      },
    });
    await userEvent.upload(canvas.getByLabelText(m.library_archive_recovery_file()), file);
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_recovery_upload_action() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_archive_recovery_upload_read_failed());
    await expect(canvas.getByLabelText(m.library_archive_recovery_file())).toBeEnabled();
    await expect(canvas.getByRole('button', { name: m.library_archive_recovery_upload_action() })).toBeEnabled();
  },
};

const readPresentationTypes = async () => [
  { id: 'schema:Book', label: 'Book' },
  { id: 'schema:Movie', label: 'Film — an alternative current presentation choice' },
];
const sealedType = { kind: 'schema:Book', source: 'archived' as const, releaseDigest: 'a'.repeat(64) };

function ReviewStory({
  initial = 'sealed',
  available = false,
  selection = selected,
  memberCount = collection.memberCount,
  choices = new Map([[occurrenceRows[0]!.sourceSubjectId!, subject]]),
}: {
  initial?: 'edit' | 'preview' | 'sealed';
  available?: boolean;
  selection?: OccurrenceSelection;
  memberCount?: number;
  choices?: Map<string, EntityPickerSubject>;
}) {
  const [kind, setKind] = useState<string | null>(available && initial === 'sealed' ? sealedType.kind : null);
  const [targets, setTargets] = useState(choices);
  function result(preview: boolean): RecoveryReview {
    const body = makeReviewBody({
      collectionId: collection.id,
      selected: selection,
      targets: new Map([...targets].map(([source, work]) => [source, work.id])),
      presentationKind: kind,
    });
    const mappings: RecoveryReview['mappings'] = preview
      ? []
      : body.mappings.map((item) => ({
          ...item,
          currentSubjectId: item.targetSubjectId,
          state: item.targetSubjectId ? 'mapped' : 'unresolved',
        }));
    const summary = {
      completeOrder: !preview,
      completeMembership: !preview && selection.size === memberCount,
      selectedOccurrences: selection.size,
      mappings,
    };
    return {
      ...status,
      ...summary,
      state: preview ? 'preview' : 'reviewed',
      collectionId: null,
      review: preview
        ? null
        : {
            ...summary,
            reviewId: '00000000-0000-4000-8000-000000000034',
            digest: 'b'.repeat(64),
            epoch: 1,
            presentation: !kind
              ? { kind: null, source: 'mixed', releaseDigest: null }
              : available && kind === sealedType.kind
                ? sealedType
                : { kind, source: 'alternative', releaseDigest: sealedType.releaseDigest },
            unavailableOccurrenceIds: [occurrenceRows[1]!.sourceOccurrenceId],
          },
      pin: { state: 'unsupported', reason: null, reviewedRevision: null },
    };
  }
  const [review, setReview] = useState(() => (initial === 'edit' ? null : result(initial === 'preview')));
  return (
    <RecoveryPresentationTypesContext.Provider value={readPresentationTypes}>
      <div className="mx-auto max-w-4xl p-4">
        <ArchiveRecoveryReview
          collection={{
            ...collection,
            memberCount,
            orderedCount: memberCount,
            presentationKind: available ? sealedType.kind : collection.presentationKind,
          }}
          selected={selection}
          targets={targets}
          presentationKind={kind}
          presentationEvidence={
            available
              ? {
                  ...presentationEvidence,
                  presentationKind: sealedType.kind,
                  presentationDisposition: 'available_explicit_choice',
                  presentationAdmissible: true,
                }
              : presentationEvidence
          }
          review={review}
          busy={false}
          onEdit={() => setReview(null)}
          onTarget={(source, target) => {
            const next = new Map(targets);
            if (target) next.set(source, target);
            else next.delete(source);
            setTargets(next);
          }}
          onPresentationKind={setKind}
          onSubmit={() => setReview(result(false))}
          onApply={() => {
            if (!review?.review) throw new Error('Missing native review');
          }}
        />
      </div>
    </RecoveryPresentationTypesContext.Provider>
  );
}

export const Review: Story = {
  name: 'Populated review · sealed mixed presentation',
  render: () => <ReviewStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const apply = canvas.getByRole('button', { name: m.library_archive_recovery_apply_action({ count: 2 }) });
    await expect(apply).toBeEnabled();
    await expect(canvas.getByText(m.library_archive_recovery_destination_private())).toBeVisible();
    await expect(canvas.getByText(m.library_archive_recovery_presentation_source_mixed())).toBeVisible();
    await expect(canvas.getByText(occurrenceRows[0]!.note!)).toBeVisible();
    await expect(canvas.getByText(occurrenceRows[1]!.note!)).toBeVisible();
    const exact = await openResourceDetails(canvasElement, m.library_archive_progress_exact());
    await expect(exact.getByRole('heading', { name: m.library_archive_progress_exact() })).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};

export const UnsealedReview: Story = {
  render: () => <ReviewStory initial="preview" choices={new Map()} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.rw_portability_preview_only())).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: m.library_archive_recovery_apply_action({ count: 2 }) }),
    ).toBeNull();
    await expect(canvas.getByRole('button', { name: m.library_archive_recovery_review_action() })).toBeEnabled();
  },
};

const sourceA = '00000000-0000-7000-8000-000000000019';
const sourceB = occurrenceRows[0]!.sourceSubjectId!;
const first = { ...occurrenceRows[0]!, note: 'Compare the opening narration.' };
const third: RecoveryOccurrence = {
  ...first,
  sourceOccurrenceId: '00000000-0000-4000-8000-000000000031',
  sourceTarget: { family: 'subject', id: sourceA },
  sourceSubjectId: sourceA,
  orderKey: 'a2',
  note: 'Reread the second book before the discussion.',
};
const fourth = {
  ...first,
  sourceOccurrenceId: '00000000-0000-4000-8000-000000000032',
  orderKey: 'a3',
  note: 'Listen to the music over the end credits.',
};

export const RepeatedNotes: Story = {
  name: 'Change one match for two notes around a Post and another book',
  beforeEach: () => lookupFixture(),
  render: () => (
    <ReviewStory
      memberCount={7}
      selection={new Map([third, fourth, occurrenceRows[1]!, first].map((row) => [row.sourceOccurrenceId, row]))}
      choices={
        new Map([
          [sourceA, { ...subject, title: 'Dune Messiah', year: 1969 }],
          [sourceB, { ...subject, id: encyclopediaEntries.novel.id, title: 'Dune', year: 1965 }],
        ])
      }
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const entry = (note: string) => canvas.getByText(note).closest('li')!;
    await expect(entry(first.note)).toHaveTextContent('1965');
    await expect(entry(fourth.note)).toHaveTextContent('1965');
    await userEvent.click(
      within(entry(fourth.note)).getByRole('button', { name: new RegExp(m.library_archive_recovery_mapping_edit()) }),
    );
    const searches = canvas.getAllByRole('combobox');
    await expect(searches).toHaveLength(2);
    await expect(searches[0]).toHaveFocus();
    await expect(
      canvas.queryByRole('button', { name: m.library_archive_recovery_apply_action({ count: 4 }) }),
    ).toBeNull();
    await userEvent.type(searches[0]!, 'Dune');
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: /Dune.*1984/ }));
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_recovery_review_action() }));
    await expect(entry(first.note)).toHaveTextContent('1984');
    await expect(entry(fourth.note)).toHaveTextContent('1984');
    await expect(entry(third.note!)).toHaveTextContent('Dune Messiah');
    await expect(entry(occurrenceRows[1]!.note!)).toHaveTextContent(m.library_subject_unavailable());
    await expect(
      canvas.getByRole('button', { name: m.library_archive_recovery_apply_action({ count: 4 }) }),
    ).toBeEnabled();
  },
};

export const StaleReviewConflict: Story = {
  render: () => (
    <div className="mx-auto max-w-4xl p-4">
      <ArchiveRecoveryConflict busy={false} onRefresh={() => undefined} />
    </div>
  ),
};

export const PartialResult: Story = {
  name: 'Partial member result · presentation unattempted',
  render: () => (
    <div className="mx-auto max-w-4xl p-4">
      <ArchiveRecoveryResults
        status={status}
        targets={new Map([[occurrenceRows[0]!.sourceSubjectId!, subject]])}
        sourceTitle={collection.title}
        page={outcomes}
        receiving={null}
        busy={false}
        onRead={() => undefined}
        onPage={() => undefined}
        receivingWindow={emptyReceivingReadWindow()}
        receivingBusy={false}
        receivingActions={idleReceivingActions}
      />
    </div>
  ),
};

export const UnsupportedCollectionsRemainVisible: Story = {
  render: () => (
    <div className="mx-auto max-w-4xl p-4">
      <ArchiveCollectionChooser
        page={{
          ...page,
          collections: [
            { ...collection, id: '00000000-0000-4000-8000-000000000029', eligible: false, unsupported: 'dynamic' },
          ],
        }}
        busy={false}
        onChoose={() => undefined}
        onPage={() => undefined}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: m.library_archive_recovery_choose_collection() })).toBeDisabled();
    await expect(canvas.getByText(collection.title!)).toBeVisible();
    const empty = canvas.getByText(m.library_archive_recovery_coverage_empty());
    await expect(empty).not.toBeVisible();
    await userEvent.click(canvas.getByText(m.library_archive_recovery_coverage_title()));
    await expect(empty).toBeVisible();
    await expect(canvas.getByText(m.library_archive_recovery_coverage_requires_mapping({ rows: 1 }))).toBeVisible();
  },
};

const sparse: RecoveryOccurrencesPage = {
  ...status,
  state: 'preview',
  collectionId: null,
  collection: { ...collection, ...presentationEvidence },
  occurrences: [],
  next: 'native-sparse-next',
};
function SparseOccurrencePages() {
  const addresses = [undefined, 'A', 'B', 'C', 'D', 'E', 'F', sparse.next!];
  const [trail, setTrail] = useState<PageTrail>({ page: 7, prior: addresses.slice(0, 6) });
  const position = trail.page!;
  const current = addresses[position - 1];
  return (
    <div className="mx-auto max-w-4xl p-4">
      <ArchiveOccurrenceChooser
        page={{ ...sparse, next: addresses[position] ?? null }}
        selected={new Map()}
        busy={false}
        window={{ current: current ?? null, trail, revision: position }}
        onToggle={() => undefined}
        onTogglePage={() => undefined}
        onReview={() => undefined}
        onPage={(target, move) => setTrail(advanceTrail(trail, current, target, move))}
        onCollections={() => undefined}
      />
    </div>
  );
}
export const SparseContinuation: Story = {
  render: () => <SparseOccurrencePages />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.public_read_sparse())).toBeVisible();
    await expect(canvas.getByText('8', { selector: 'nav button' })).toBeEnabled();
    await expect(canvas.getByRole('button', { name: m.library_archive_recovery_open_review() })).toBeDisabled();
  },
};
export const UnknownApplicationRecovery: Story = {
  render: () => (
    <div className="mx-auto max-w-4xl p-4">
      <ArchiveRecoveryUnknown busy={false} onRetry={() => undefined} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(m.library_archive_recovery_uncertain());
    await expect(canvas.getByRole('button', { name: m.library_archive_recovery_retry_original() })).toBeEnabled();
    await expect(canvas.queryByRole('link', { name: m.library_archive_recovery_open_collection() })).toBeNull();
  },
};
const completed: RecoveryOutcomesPage = {
  ...outcomes,
  state: 'complete',
  presentation: { state: 'mixed', kind: null, source: 'mixed', releaseDigest: null, reason: null },
  outcomes: outcomes.outcomes.map((item, index) => ({
    ...item,
    target: item.target ?? item.sourceTarget,
    addState: 'applied',
    noteState: 'applied',
    orderState: 'applied',
    nativeMemberId: `00000000-0000-4000-8000-00000000003${index}`,
    outcome: 'applied',
    outcomeReason: null,
  })),
};
export const CompletedResult: Story = {
  name: 'Completed member result · mixed presentation and current readback',
  render: () => (
    <div className="mx-auto max-w-4xl p-4">
      <ArchiveRecoveryResults
        status={completed}
        page={completed}
        targets={new Map([[occurrenceRows[0]!.sourceSubjectId!, subject]])}
        sourceTitle={collection.title}
        busy={false}
        receiving={{
          id: status.collectionId!,
          title: 'Recovered private reading list',
          visibility: 'private',
          presentationKind: null,
          presentationKindSource: 'mixed',
          memberCount: 2,
          members: completed.outcomes.map((item) => ({
            id: item.nativeMemberId!,
            subjectId: item.targetSubjectId,
            resourceTitle: item.targetSubjectId ? subject.title : 'A reader’s reply',
            note: item.note,
            addedAt: '2026-11-14T00:00:00.000Z',
          })),
          next: null,
        }}
        onRead={() => undefined}
        onPage={() => undefined}
        receivingWindow={{
          ...emptyReceivingReadWindow(),
          displayed: { collectionId: status.collectionId!, cursor: null },
          revision: 1,
        }}
        receivingBusy={false}
        receivingActions={idleReceivingActions}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: m.library_archive_recovery_complete_title() })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'Recovered private reading list' })).toBeVisible();
    await expect(canvas.getByText(m.library_archive_recovery_presentation_mixed())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.library_archive_recovery_open_collection() })).toHaveAttribute(
      'href',
      expect.stringContaining(status.collectionId!),
    );
    const exact = await openResourceDetails(canvasElement, m.library_archive_entry_current());
    await expect(exact.getByText(/Second occurrence note/)).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};

export const ExplicitPresentationChoice: Story = {
  name: 'Available archived Type · explicit current choice required',
  render: () => <ReviewStory initial="edit" available />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const mixed = await canvas.findByRole('radio', { name: new RegExp(m.library_collection_mixed_label()) });
    await expect(mixed).toBeChecked();
    const book = await canvas.findByRole('radio', { name: 'Book' });
    await expect(book).not.toBeChecked();
    await userEvent.click(book);
    await expect(book).toBeChecked();
    await userEvent.click(mixed);
    await expect(mixed).toBeChecked();
  },
};

export const UnsupportedArchivedPresentation: Story = {
  name: 'Unsupported archived meaning · mixed or another current Type',
  render: () => <ReviewStory initial="edit" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.library_archive_recovery_presentation_archived_unsupported())).toBeVisible();
    await expect(await canvas.findByRole('radio', { name: /Film/ })).toBeEnabled();
    await expect(canvas.getByRole('radio', { name: new RegExp(m.library_collection_mixed_label()) })).toBeChecked();
  },
};

export const SealedTypeReview: Story = {
  name: 'Explicit archived Type · sealed review and release digest',
  render: () => <ReviewStory available />,
};

function PresentationResultStory({ stale }: { stale: boolean }) {
  const result: RecoveryOutcomesPage = {
    ...completed,
    ...(stale ? { state: 'reviewed', collectionId: null, collection: null, outcomes: [] } : {}),
    presentation: {
      ...sealedType,
      state: stale ? 'unsupported_or_stale' : 'adopted',
      reason: stale ? 'release_changed' : null,
    },
  };
  return (
    <div className="mx-auto max-w-4xl p-4">
      <ArchiveRecoveryResults
        status={result}
        page={result}
        receiving={null}
        busy={false}
        sourceTitle={collection.title}
        targets={new Map([[occurrenceRows[0]!.sourceSubjectId!, subject]])}
        onRead={() => undefined}
        onPage={() => undefined}
        receivingWindow={emptyReceivingReadWindow()}
        receivingBusy={false}
        receivingActions={idleReceivingActions}
      />
    </div>
  );
}

export const AdoptedPresentation: Story = {
  name: 'Adopted presentation · independent of completed members',
  render: () => <PresentationResultStory stale={false} />,
};

export const StalePresentation: Story = {
  name: 'Unsupported or stale presentation · new review required',
  render: () => <PresentationResultStory stale />,
};

const receivingFirst: ReceivingCollectionReadback = {
  id: status.collectionId!,
  title: 'Current receiving Collection',
  visibility: 'private',
  presentationKind: null,
  presentationKindSource: 'mixed',
  memberCount: 237,
  members: [
    { id: 'native-member-a', subjectId: subject.id, note: 'Current first-page note', addedAt: '2026-11-14T00:00:00Z' },
  ],
  next: '',
};
const receivingSparse: ReceivingCollectionReadback = {
  ...receivingFirst,
  members: [],
  next: 'native/third+opaque==',
};
const receivingLast: ReceivingCollectionReadback = {
  ...receivingFirst,
  members: [
    { id: 'native-member-c', subjectId: subject.id, note: 'Current last-page note', addedAt: '2026-11-14T00:00:02Z' },
  ],
  next: null,
};

type ReceivingStoryState = 'first' | 'sparse' | 'failed' | 'denied' | 'empty' | 'unavailable';

function ReceivingCollectionStory({ initial }: { initial: ReceivingStoryState }) {
  const firstWindow: ReceivingReadWindow = {
    ...emptyReceivingReadWindow(),
    displayed: { collectionId: receivingFirst.id, cursor: null },
    revision: 1,
  };
  const [window, setWindow] = useState<ReceivingReadWindow>(() => {
    if (initial === 'unavailable') {
      return {
        ...emptyReceivingReadWindow(),
        requested: { collectionId: receivingFirst.id, cursor: null, direction: 'first' },
        failure: 'unavailable',
      };
    }
    if (initial === 'sparse') {
      return commitReceivingRead(firstWindow, {
        collectionId: receivingFirst.id,
        cursor: receivingFirst.next,
        direction: 'next',
      });
    }
    if (initial === 'failed' || initial === 'denied') {
      return {
        ...firstWindow,
        requested: { collectionId: receivingFirst.id, cursor: receivingFirst.next, direction: 'next' },
        failure: initial === 'denied' ? 'denied' : 'unavailable',
      };
    }
    return firstWindow;
  });
  const [page, setPage] = useState<ReceivingCollectionReadback | null>(() => {
    if (initial === 'unavailable') return null;
    if (initial === 'sparse') return receivingSparse;
    if (initial === 'empty') return { ...receivingFirst, members: [], next: null, memberCount: 0 };
    return receivingFirst;
  });
  function read(direction: 'first' | 'next' | 'previous' | 'retry', cursor?: string) {
    const target = receivingReadTarget(window, receivingFirst.id, direction, cursor);
    if (!target) return;
    const page =
      target.cursor === null ? receivingFirst : target.cursor === receivingFirst.next ? receivingSparse : receivingLast;
    setPage(page);
    setWindow(commitReceivingRead(window, target));
  }
  return (
    <div className="mx-auto max-w-4xl p-4">
      <ArchiveReceivingCollection
        page={page}
        window={window}
        busy={false}
        targets={new Map([[subject.id, subject]])}
        onPage={(cursor, move) => read(move, cursor)}
        onRetry={() => read('retry')}
      />
    </div>
  );
}

export const ReceivingCollectionPages: Story = {
  name: 'Receiving Collection · three observed pages',
  render: () => <ReceivingCollectionStory initial="first" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = (number: number) => canvas.getByText(String(number), { selector: 'nav button' });
    await userEvent.click(page(2));
    await expect(canvas.getByText(m.public_read_sparse())).toBeVisible();
    await userEvent.click(page(3));
    await expect(canvas.getByText('Current last-page note')).toBeVisible();
    await expect(canvas.queryByText('4', { selector: 'nav button' })).toBeNull();
    await userEvent.click(page(2));
    await expect(canvas.getByText(m.public_read_sparse())).toBeVisible();
    await userEvent.click(page(1));
    await expect(canvas.getByText('Current first-page note')).toBeVisible();
    await expect(canvas.getByText('1', { selector: 'nav [aria-current="page"]' })).toBeVisible();
  },
};

export const ReceivingCollectionFailedPage: Story = {
  name: 'Receiving Collection · failed request and displayed page stay distinct',
  render: () => <ReceivingCollectionStory initial="failed" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Current first-page note')).toBeVisible();
    await expect(canvas.getByText(m.library_archive_recovery_receiving_previous_displayed())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_recovery_receiving_retry() }));
    await expect(canvas.getByText(m.public_read_sparse())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.library_archive_recovery_receiving_retry() })).toBeNull();
  },
};

export const ReceivingCollectionSparsePage: Story = {
  name: 'Receiving Collection · empty page with native continuation',
  render: () => <ReceivingCollectionStory initial="sparse" />,
};

export const ReceivingCollectionEmptyPage: Story = {
  name: 'Receiving Collection · empty page without continuation',
  render: () => <ReceivingCollectionStory initial="empty" />,
};

export const ReceivingCollectionDenied: Story = {
  name: 'Receiving Collection · native denial hides the former page',
  render: () => <ReceivingCollectionStory initial="denied" />,
};

export const ReceivingCollectionUnavailable: Story = {
  name: 'Receiving Collection · first request unavailable with exact retry',
  render: () => <ReceivingCollectionStory initial="unavailable" />,
};

function ExpiredCollectionVisit() {
  const [{ port, visit }] = useState(() => {
    const controller = new AbortController();
    const visit = {
      subject: subject.id,
      csrfToken: 'fixture',
      controller,
      current: () => !controller.signal.aborted,
      retire: () => controller.abort(),
    };
    const unavailable = async () => ({ kind: 'unavailable' as const });
    let first = true;
    const port: RecoveryPort = {
      upload: async () => {
        const expired = first;
        first = false;
        return { kind: 'ok', value: expired ? { ...page, expiresAt: '2000-01-01T00:00:00Z' } : page };
      },
      collections: async () => ({ kind: 'ok', value: { ...page, next: null } }),
      status: unavailable,
      occurrences: unavailable,
      review: unavailable,
      apply: unavailable,
      cancel: unavailable,
      outcomes: unavailable,
      receivingCollection: unavailable,
    };
    return { port, visit };
  });
  return (
    <ArchiveCollectionRecoveryPortContext.Provider value={port}>
      <PrivateArchiveCollectionRecoveryPage visit={visit} />
    </ArchiveCollectionRecoveryPortContext.Provider>
  );
}

export const ExpiredRestart: Story = {
  render: () => <ExpiredCollectionVisit />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const file = new File(['{}'], 'reading-list-private-2026.json', { type: 'application/json' });
    await userEvent.upload(await canvas.findByLabelText(m.library_archive_recovery_file()), file);
    await userEvent.click(canvas.getByRole('button', { name: m.library_archive_recovery_upload_action() }));
    await expect(await canvas.findByText(m.library_archive_recovery_expired_help())).toBeVisible();
  },
};

function BatchVisit() {
  const [{ port, visit }] = useState(() => {
    const controller = new AbortController();
    const visit = {
      subject: subject.id,
      csrfToken: 'fixture',
      controller,
      current: () => !controller.signal.aborted,
      retire: () => controller.abort(),
    };
    const notes = [
      'The footbridge',
      'Winter crossings',
      'A ferry ticket',
      'Low tide',
      'Maps and distances',
      'The upper reaches',
      'A train at dusk',
      'A bend in the river',
      'The estuary',
      'Home',
    ];
    const rows = notes.map((note, index) => ({
      ...occurrenceRows[1]!,
      note,
      orderKey: 'a' + index,
      sourceOccurrenceId: '00000000-0000-4000-8000-00000000004' + index,
    }));
    const source = {
      ...collection,
      title: 'The journey home',
      memberCount: rows.length,
      orderedCount: rows.length,
      description: null,
    };
    const confirmation = { reviewId: '00000000-0000-4000-8000-000000000034', digest: 'b'.repeat(64) };
    const summary = { completeMembership: true, completeOrder: true, selectedOccurrences: rows.length, mappings: [] };
    const reviewed: RecoveryReview = {
      ...status,
      ...summary,
      state: 'reviewed',
      collectionId: null,
      confirmation,
      pin: { state: 'none', reason: null, reviewedRevision: null },
      review: {
        ...confirmation,
        ...summary,
        epoch: 1,
        presentation: { kind: null, source: 'mixed', releaseDigest: null },
        unavailableOccurrenceIds: [],
      },
    };
    const checkpoint = { collectionId: status.collectionId!, revision: 25, remaining: 6 };
    const done: RecoveryOutcomesPage = {
      ...completed,
      ...summary,
      confirmation,
      pin: { state: 'none', reason: null },
      outcomes: rows.map((row, i) => ({
        ...completed.outcomes[1]!,
        ...row,
        orderState: 'applied',
        noteState: 'applied',
        nativeMemberId: '00000000-0000-4000-8000-00000000005' + i,
      })),
    };
    let sent = 0;
    const unavailable = async () => ({ kind: 'unavailable' as const });
    const port: RecoveryPort = {
      upload: async () => ({ kind: 'ok', value: page }),
      collections: async () => ({ kind: 'ok', value: { ...page, next: null, collections: [source] } }),
      occurrences: async () => ({
        kind: 'ok',
        value: {
          ...status,
          state: 'preview',
          collectionId: null,
          selectedOccurrences: 0,
          next: null,
          collection: { ...source, ...presentationEvidence },
          occurrences: rows,
        },
      }),
      review: async (command) =>
        command.body.selectedOccurrenceIds.length === rows.length
          ? { kind: 'ok', value: reviewed }
          : { kind: 'invalid' },
      apply: async ({ body }) => {
        if (body.reviewId !== confirmation.reviewId || body.digest !== confirmation.digest) return { kind: 'conflict' };
        if (++sent === 1 && !body.checkpoint)
          return {
            kind: 'ok',
            value: {
              ...status,
              ...summary,
              pin: done.pin,
              presentation: done.presentation,
              confirmation,
              state: 'applying',
              checkpoint,
            },
          };
        if (
          sent === 2 &&
          body.checkpoint?.revision === 25 &&
          body.checkpoint.remaining === 6 &&
          body.checkpoint.collectionId === checkpoint.collectionId
        )
          return { kind: 'ok', value: done };
        return { kind: 'conflict' };
      },
      outcomes: async () => ({ kind: 'ok', value: done }),
      receivingCollection: async () => ({
        kind: 'ok',
        value: {
          id: status.collectionId!,
          title: 'The journey home',
          visibility: 'private',
          presentationKind: null,
          presentationKindSource: 'mixed',
          memberCount: rows.length,
          next: null,
          members: rows.map((row, i) => ({
            id: done.outcomes[i]!.nativeMemberId!,
            subjectId: null,
            resourceTitle: row.note,
            note: row.note,
            addedAt: '2026-11-14T00:00:00.000Z',
          })),
        },
      }),
      status: unavailable,
      cancel: unavailable,
    };
    return { port, visit };
  });
  return (
    <RecoveryPresentationTypesContext.Provider value={readPresentationTypes}>
      <ArchiveCollectionRecoveryPortContext.Provider value={port}>
        <PrivateArchiveCollectionRecoveryPage visit={visit} />
      </ArchiveCollectionRecoveryPortContext.Provider>
    </RecoveryPresentationTypesContext.Provider>
  );
}

export const TenStories: Story = {
  name: 'Recover ten selected posts across two batches',
  render: () => <BatchVisit />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const click = async (name: string) => userEvent.click(await canvas.findByRole('button', { name }));
    await userEvent.upload(
      await canvas.findByLabelText(m.library_archive_recovery_file()),
      new File(['{}'], 'journey.json', { type: 'application/json' }),
    );
    await click(m.library_archive_recovery_upload_action());
    await click(m.library_archive_recovery_choose_collection());
    await click(m.library_archive_recovery_select_page());
    await click(m.library_archive_recovery_open_review());
    await click(m.library_archive_recovery_review_action());
    await expect(
      await canvas.findByRole('button', { name: m.library_archive_recovery_apply_action({ count: 10 }) }),
    ).toBeEnabled();
  },
};
