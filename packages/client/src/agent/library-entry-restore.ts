import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { requireGrant } from './collection-common.ts';
import { audience, changed, entryRecord, readEntry, reviewed, validEntry, type Entries } from './library-entry-record.ts';
import { confirmed, invalid, readBack, revision, uncertain, unexpected, vocabulary } from './library-requests.ts';
import { closed, command, id, result, tool, type AgentContext } from './runtime.ts';
import { requireReview, reviewSha256 } from './subject-review.ts';

const reads = ['library_entry.get', 'library_entry_state_history.review'];
const write = 'library_entry_state_history.restore';
export const selectedChange = t.Object(
  { subjectId: id, incarnationId: id, changeRevision: revision, commandId: id },
  closed,
);
const target = t.Object({ ...selectedChange.properties, currentRevision: revision }, closed);
const review = t.Object(
  {
    ...target.properties,
    before: t.Object({ state: t.String({ minLength: 1 }), audience }, closed),
    after: t.Object({ state: vocabulary, audience }, closed),
  },
  closed,
);
type ReadChange = (
  selection: Static<typeof selectedChange>,
) => Promise<Entries[':subjectId']['state-history'][':changeRevision']['get']['response'][200]>;

export function entryRestoreTools(context: AgentContext, readChange: ReadChange) {
  // History identifies the original transition. Only the live entry discloses today's audience.
  async function priorState(selection: Static<typeof target>, live: Awaited<ReturnType<typeof readEntry>>) {
    if (live.incarnationId !== selection.incarnationId || live.revision !== selection.currentRevision) changed();
    const { change, current, availability } = await readChange(selection);
    if (current.revision !== live.revision || current.state !== live.state) changed();
    if (availability !== 'available') return { reason: availability } as const;
    if (!Value.Check(vocabulary, change.beforeState)) unexpected();
    if (change.beforeState === live.state) return { reason: 'unchanged' } as const;
    return { state: change.beforeState };
  }

  return [
    tool(
      'library_entry_restore_preview',
      'Preview restoring the state before one retained change. Use the same Subject, incarnationId, changeRevision and commandId as library_entry_history_review and its current.revision as currentRevision. Check the current audience. No command is issued for a missing prior state, unavailable state or unchanged status.',
      target,
      async (selection) => {
        const live = await readEntry(context, selection.subjectId);
        const prior = await priorState(selection, live);
        const before = { state: live.state, audience: live.audience };
        if ('reason' in prior) return { before, reason: prior.reason, command: null };
        const after = { state: prior.state, audience: live.audience };
        return {
          requiresPublish: live.audience === 'public',
          mayFollow: false,
          command: reviewed(context, write, { ...selection, before, after }),
        };
      },
      { access: 'private', operations: reads },
    ),
    tool(
      'library_entry_restore',
      'After approval pass the exact command from library_entry_restore_preview with confirmed:true. A public status needs publish access and publicChangeConfirmed:true. Restore keeps the audience and never changes a Follow. Retry a lost reply only with the identical approved input. Check verification separately.',
      t.Object({ ...confirmed, review, reviewSha256, publicChangeConfirmed: t.Optional(t.Literal(true)) }, closed),
      async ({ key, review, reviewSha256, publicChangeConfirmed }) => {
        requireReview(context, write, { key, review }, reviewSha256);
        const { subjectId, incarnationId, currentRevision, changeRevision, before, after } = review;
        if (
          changeRevision < 2 ||
          changeRevision > currentRevision ||
          before.state === after.state ||
          before.audience !== after.audience
        )
          invalid('Review a retained status change with the current audience.');
        if (before.audience === 'public') {
          requireGrant(context, 'publish');
          if (!publicChangeConfirmed) invalid('Confirm restoring this status in public.');
        }

        const live = await readEntry(context, subjectId);
        if (live.incarnationId === undefined || (live.incarnationId === incarnationId && live.revision < currentRevision))
          changed();
        if (live.incarnationId === incarnationId && live.revision === currentRevision) {
          if (live.state !== before.state || live.audience !== before.audience) changed();
          const prior = await priorState(review, live);
          if ('reason' in prior || prior.state !== after.state) changed();
        }
        // A newer revision or replacement can hide the selected change. Native receipt lookup
        // precedes both checks. Only the original guards are safe to send, even on replay.
        const response = await context
          .kernel()
          .libraryEntries({ subjectId })
          ['state-history']({ changeRevision })
          .$restore.post({ incarnationId, currentRevision }, command(key));
        const { libraryEntry } = result(response);
        if (
          response.status !== 200 ||
          !validEntry(libraryEntry, subjectId) ||
          libraryEntry.incarnationId !== incarnationId ||
          libraryEntry.revision !== currentRevision + 1 ||
          libraryEntry.state !== after.state ||
          libraryEntry.audience !== before.audience
        )
          uncertain();
        const receipt = entryRecord(libraryEntry);
        return readBack(
          receipt,
          () => readEntry(context, subjectId),
          (current) =>
            current.incarnationId === incarnationId &&
            current.revision === receipt.revision &&
            current.state === receipt.state &&
            current.audience === receipt.audience,
        );
      },
      { access: 'draft', operations: [...reads, write] },
      'replace',
    ),
  ];
}
