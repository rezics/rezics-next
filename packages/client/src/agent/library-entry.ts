import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { requireGrant } from './collection-common.ts';
import { annotationTools } from './library-entry-annotations.ts';
import { entryHistoryTools } from './library-entry-history.ts';
import {
  audience,
  changed,
  entryRecord,
  incarnationId,
  readEntry,
  reviewed,
  validEntry,
  view,
} from './library-entry-record.ts';
import { confirmed, invalid, readBack, revision, uncertain, vocabulary } from './library-requests.ts';
import { shelfTools } from './library-shelf-summary.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext, type AgentTool } from './runtime.ts';
import { requireReview, reviewSha256 } from './subject-review.ts';

const write = 'library_entry.put';
const values = { state: vocabulary, audience };
const target = { incarnationId, revision };
const change = t.Union([
  t.Object({ kind: t.Literal('create'), state: vocabulary, audience: t.Optional(audience) }, closed),
  t.Object(
    { kind: t.Literal('edit'), ...target, state: t.Optional(vocabulary), audience: t.Optional(audience) },
    { ...closed, minProperties: 4 },
  ),
]);
const review = t.Object(
  {
    subjectId: id,
    before: t.Union([t.Null(), t.Object({ ...target, state: t.String({ minLength: 1 }), audience }, closed)]),
    after: t.Object(values, closed),
  },
  closed,
);

async function stateBefore(context: AgentContext, subjectId: string, selection: Static<typeof change>) {
  if (selection.kind === 'create') {
    try {
      await readEntry(context, subjectId);
    } catch (error) {
      // A concealed entry and a missing one can both answer 404. Creation stays conditional at the native writer.
      if (
        error instanceof AgentError &&
        error.cause?.kind === 'problem' &&
        error.cause.problem.code === 'not_found' &&
        error.cause.status === 404
      )
        return null;
      throw error;
    }
    invalid('An entry already exists. Review its audience, incarnation and revision before editing.');
  }
  const { incarnationId, revision, state, audience } = await readEntry(context, subjectId);
  if (incarnationId === undefined || incarnationId !== selection.incarnationId || revision !== selection.revision)
    changed();
  return { incarnationId, revision, state, audience };
}

function sameStatus({ before, after }: Static<typeof review>) {
  return before !== null && before.state === after.state && before.audience === after.audience;
}

function publicChange({ before, after }: Static<typeof review>) {
  return before?.audience === 'public' || after.audience === 'public';
}

export function libraryEntryTools(context: AgentContext): AgentTool[] {
  return [
    ...shelfTools(context),
    tool(
      'library_entry_get',
      'Read one exact personal Library status and its audience. FULL requests the readable Subject label. Keep the Subject ID, incarnationId and revision together. A missing or redirected entry cannot authorize an edit.',
      t.Object({ subjectId: id, view }, closed),
      async ({ subjectId, view }) => ({ libraryEntry: await readEntry(context, subjectId, view) }),
      { access: 'private', operations: ['library_entry.get'] },
    ),
    tool(
      'library_entry_preview',
      'Review one status or audience change without writing. Create only if absent, private by default. For edits preserve the reviewed incarnationId and revision. Supply the exact profile state ID. Omitted fields stay unchanged. Show any public effect and possible automatic follow before approval.',
      t.Object({ subjectId: id, change }, closed),
      async ({ subjectId, change }) => {
        const before = await stateBefore(context, subjectId, change);
        const state = change.state ?? before?.state;
        if (!state || !Value.Check(vocabulary, state)) invalid('Choose an exact state ID supported by this Subject.');
        const after: Static<typeof review>['after'] = {
          state,
          audience: change.audience ?? before?.audience ?? 'private',
        };
        const selection = { subjectId, before, after };
        if (sameStatus(selection)) return { subjectId, unchanged: true, before, command: null };
        return {
          createOnly: before === null,
          requiresPublish: publicChange(selection),
          mayFollow: state === 'in_progress' && state !== before?.state,
          command: reviewed(context, write, selection),
        };
      },
      { access: 'private', operations: ['library_entry.get'] },
    ),
    tool(
      'library_entry_put',
      'After approval pass the exact command from library_entry_preview and confirmed:true. Any current or proposed public status needs publish access and publicChangeConfirmed:true. Moving to in_progress can start a Follow. Keep the same key, digest and review after a lost reply. Check verification before another change.',
      t.Object({ ...confirmed, review, reviewSha256, publicChangeConfirmed: t.Optional(t.Literal(true)) }, closed),
      async ({ key, review, reviewSha256, publicChangeConfirmed }) => {
        requireReview(context, write, { key, review }, reviewSha256);
        if (sameStatus(review)) invalid('This review has no status or audience change.');
        const { subjectId, before, after } = review;
        if (publicChange(review)) {
          requireGrant(context, 'publish');
          if (!publicChangeConfirmed) invalid('Confirm the exact public audience change.');
        } else if (before) {
          // Recheck the live audience because the review digest alone cannot authorize a public edit.
          // Native receipt lookup precedes CAS. Keep superseded guards intact for exact replay.
          const live = await readEntry(context, subjectId);
          if (live.incarnationId === undefined) changed();
          if (
            live.incarnationId === before.incarnationId &&
            (live.revision < before.revision ||
              (live.revision === before.revision && (live.state !== before.state || live.audience !== before.audience)))
          )
            changed();
        }
        const response = await context
          .kernel()
          .libraryEntries({ subjectId })
          .put(
            {
              ...after,
              exactSubject: true,
              ...(before && { revision: before.revision }),
              ...(before?.incarnationId && { incarnationId: before.incarnationId }),
            },
            command(key),
          );
        const { libraryEntry } = result(response);
        if (
          response.status !== (before ? 200 : 201) ||
          !validEntry(libraryEntry, subjectId) ||
          !libraryEntry.incarnationId ||
          (before?.incarnationId && libraryEntry.incarnationId !== before.incarnationId) ||
          libraryEntry.revision !== (before?.revision ?? 0) + 1 ||
          libraryEntry.state !== after.state ||
          libraryEntry.audience !== after.audience
        )
          uncertain();
        const receipt = entryRecord(libraryEntry);
        return readBack(
          receipt,
          () => readEntry(context, subjectId),
          (current) =>
            current.incarnationId === receipt.incarnationId &&
            current.revision === receipt.revision &&
            current.state === receipt.state &&
            current.audience === receipt.audience,
        );
      },
      { access: 'draft', operations: ['library_entry.get', write] },
      'replace',
    ),
    ...annotationTools(context),
    ...entryHistoryTools(context),
  ];
}
