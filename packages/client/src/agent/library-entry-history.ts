import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { changed, incarnationId } from './library-entry-record.ts';
import { entryRestoreTools, selectedChange } from './library-entry-restore.ts';
import { checkPage, page, revision, unexpected } from './library-requests.ts';
import { closed, id, result, tool, type AgentContext } from './runtime.ts';

const stored = t.String({ minLength: 1 });
const pin = t.Object(
  {
    provenance: t.Literal('profile'),
    releaseDigest: t.String({ pattern: '^sha256:[0-9a-f]{64}$' }),
    acceptingType: stored,
    profileId: stored,
  },
  closed,
);
const change = t.Object(
  {
    revision,
    priorRevision: t.Union([revision, t.Null()]),
    beforeState: t.Union([stored, t.Null()]),
    beforeProfilePin: t.Union([pin, t.Null()]),
    afterState: stored,
    afterProfilePin: pin,
    commandId: id,
    commandKind: t.Enum(['library.entry.put', 'library.entry.state.restore']),
    changedAt: stored,
  },
  closed,
);

function checkChange(row: unknown, through: number) {
  if (
    !Value.Check(change, row) ||
    row.revision > through ||
    row.priorRevision !== (row.revision === 1 ? null : row.revision - 1) ||
    (row.priorRevision === null) !== (row.beforeState === null) ||
    !Number.isFinite(Date.parse(row.changedAt))
  )
    unexpected();
}

export function entryHistoryTools(context: AgentContext) {
  async function readChange({ subjectId, incarnationId, changeRevision, commandId }: Static<typeof selectedChange>) {
    const { change, current, availability } = result(
      await context.kernel().libraryEntries({ subjectId })['state-history']({ changeRevision }).get(),
    );
    // The route addresses a revision number. A new incarnation can reuse that number.
    if (
      current?.incarnationId !== incarnationId ||
      change?.commandId !== commandId ||
      change.revision !== changeRevision
    )
      changed();
    if (
      !Value.Check(revision, current.revision) ||
      !Value.Check(stored, current.state) ||
      !['available', 'no_prior_state', 'state_unavailable'].includes(availability) ||
      (change.beforeState === null) !== (availability === 'no_prior_state')
    )
      unexpected();
    checkChange(change, current.revision);
    return {
      subjectId,
      change,
      current: { incarnationId, revision: current.revision, state: current.state },
      availability,
    };
  }

  return [
    tool(
      'library_entry_history',
      'Read retained status and profile changes for the current entry, newest first. Follow next with the same limit. Coverage can be partial or unknown. Audience-only and personal field edits are outside this history. Keep incarnationId and each change’s revision and commandId.',
      t.Object({ subjectId: id, ...page }, closed),
      async ({ subjectId, limit = 6, cursor }) => {
        const query = { limit, ...(cursor && { cursor }) };
        const {
          incarnationId: slot,
          currentRevision,
          changes,
          coverage,
          next,
        } = result(await context.kernel().libraryEntries({ subjectId })['state-history'].get({ query }));
        checkPage(changes, next, query);
        if (
          !Value.Check(incarnationId, slot) ||
          !Value.Check(revision, currentRevision) ||
          !['complete', 'partial', 'unknown'].includes(coverage) ||
          (!slot && (changes.length || next || coverage !== 'unknown'))
        )
          unexpected();
        // A revision can advance without a state transition. Never fill gaps with guessed states.
        let through = currentRevision;
        for (const row of changes) {
          checkChange(row, through);
          through = row.revision - 1;
        }
        return { subjectId, incarnationId: slot, currentRevision, changes, coverage, next };
      },
      { access: 'private', operations: ['library_entry_state_history.list'] },
    ),
    tool(
      'library_entry_history_review',
      'Inspect one retained change from library_entry_history and compare it with the current status. Use changeRevision and commandId from the same incarnation. Availability concerns the prior state under the current profile. This read grants no restore authority.',
      selectedChange,
      readChange,
      { access: 'private', operations: ['library_entry_state_history.review'] },
    ),
    ...entryRestoreTools(context, readChange),
  ];
}
