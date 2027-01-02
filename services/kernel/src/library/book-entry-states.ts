import { t } from 'elysia';
import type { Static } from 'typebox';
import { ProblemError } from '../http/problem-error.ts';
import { memoizedValue } from '../memoized.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { routeOf } from '../route/route.ts';
import { readSubjectSummaryObservation, type SummaryReaderDependencies } from '../semantic/summaries.ts';
import { requireEntryReviewer } from './entry-review-admission.ts';
import { libraryStoredVocabularySchema } from './profile-schemas.ts';
import type { ViewerPersonalActionsReader } from './viewer-personal-actions.ts';

const closed = { additionalProperties: false } as const;
const subjectId = t.String({ format: 'uuid' });
// One generic and one typed Access reference per Subject fit a single 100-reference visit.
const maximum = 50;
export const bookEntryStatesRequest = t.Object(
  {
    subjectIds: t.Array(subjectId, { minItems: 1, maxItems: maximum, uniqueItems: true }),
  },
  closed,
);

export function bookEntryStatesResponse() {
  return memoizedValue(bookEntryStatesResponse, () => {
    const row = t.Object(
      {
        subjectId,
        type: t.Union([t.Literal('schema:Book'), t.Literal('bf:Instance'), t.Literal('schema:VideoGame')]),
        entry: t.Union([
          t.Object({ state: t.Literal('absent') }, closed),
          t.Object({ state: t.Literal('present'), entryState: libraryStoredVocabularySchema }, closed),
        ]),
      },
      closed,
    );
    return t.Object({ rows: t.Array(row, { maxItems: maximum }) }, closed);
  });
}

function resultType(type?: string): type is 'schema:Book' | 'bf:Instance' | 'schema:VideoGame' {
  return type === 'schema:Book' || type === 'bf:Instance' || type === 'schema:VideoGame';
}

/** Only disclose the choice the caller could open on this exact Work or Edition. */
export async function readBookEntryStates(
  deps: SummaryReaderDependencies & { viewerPersonalActions?: ViewerPersonalActionsReader },
  { subjectIds }: Static<typeof bookEntryStatesRequest>,
): Promise<Static<ReturnType<typeof bookEntryStatesResponse>>> {
  const actor = requireEntryReviewer(deps.actor);
  if (!deps.viewerPersonalActions) throw new ProblemError('dependency_unavailable');
  if (subjectIds.some((id) => routeOf(id) === null)) throw new ProblemError('invalid_request');
  const subjects = await readSubjectSummaryObservation(deps, subjectIds, { exactSubjectCurrentness: true });
  const inputs = subjectIds.flatMap((id, index) => {
    const subject = subjects.summaries.get(id);
    if (!subject?.creativeWork || subject.id !== id || !resultType(subject.type)) return [];
    return [{ rowKey: String(index), subjectId: id, resourceType: subject.type }];
  });
  if (!inputs.length) return { rows: [] };
  const facts = await deps.viewerPersonalActions(actor, inputs, STANDARD_QUESTION_ID, deps.deadline);
  if (facts.state !== 'current' || !(await subjects.current())) throw new ProblemError('dependency_unavailable');
  const rows: Static<ReturnType<typeof bookEntryStatesResponse>>['rows'] = [];
  for (const [index, { subjectId, rowKey, entry, actions }] of facts.rows.entries()) {
    const input = inputs[index];
    const type = input?.resourceType;
    if (
      !input ||
      input.subjectId !== subjectId ||
      input.rowKey !== rowKey ||
      !resultType(type) ||
      actions.state !== 'current' ||
      !actions.allowed.some(
        ({ action, operations }) => action === 'library_entry:update' && operations.includes('library_entry.put'),
      )
    )
      continue;
    if (entry.state === 'absent') rows.push({ subjectId, type, entry: { state: 'absent' } });
    else if (entry.state === 'present' && entry.entryState)
      rows.push({ subjectId, type, entry: { state: 'present', entryState: entry.entryState } });
  }
  return { rows };
}
