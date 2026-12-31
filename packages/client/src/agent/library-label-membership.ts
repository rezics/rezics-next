import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import {
  assignmentList,
  deletionRevision,
  identity,
  label,
  labelList,
  requireLabel,
  selected,
  selectionBounds,
} from './library-label-record.ts';
import { confirmed, readBack, revision, uncertain, unexpected } from './library-requests.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext, type AgentTool } from './runtime.ts';

const membership = t.Object({ ...identity.properties, labelId: id, subjectId: id }, closed);
const addressed = t.Object({ ...confirmed, labelId: id, ...selected.properties }, closed);
const proposal = t.Object(
  {
    action: t.Enum(['assign', 'unassign']),
    label,
    subjectIds: t.Array(id, { ...selectionBounds, uniqueItems: true }),
  },
  closed,
);

async function assignments(context: AgentContext, subjectId: string) {
  // There are at most 32 reserved slots, including hidden parents. A full raw page has a cursor.
  const query = { subjectId, limit: 33, view: 'BASIC' as const };
  const response = await context.kernel().libraryLabelAssignments.get({ query });
  const { assignments, next } = result(response);
  if (
    response.status !== 200 ||
    !Array.isArray(assignments) ||
    assignments.length > 32 ||
    next !== null ||
    assignments.some((row) => !Value.Check(membership, row) || row.subjectId !== subjectId) ||
    new Set(assignments.map((row) => row.labelId)).size !== assignments.length
  )
    unexpected();
  return assignments;
}

async function suggest(context: AgentContext, { action, label, subjectIds }: Static<typeof proposal>) {
  await requireLabel(context, label);
  const rules: { tool: string; exact: Record<string, unknown> }[] = [];
  const skipped: { subjectId: string; reason: string }[] = [];
  for (const subjectId of subjectIds) {
    let rows;
    try {
      rows = await assignments(context, subjectId);
    } catch (error) {
      if (!(error instanceof AgentError) || error.cause?.kind !== 'problem' || error.cause.problem.code !== 'not_found')
        throw error;
      skipped.push({ subjectId, reason: 'unavailable' });
      continue;
    }
    const current = rows.find((row) => row.labelId === label.id);
    if (action === 'assign') {
      if (current || rows.length === 32) {
        skipped.push({ subjectId, reason: current ? 'already_assigned' : 'capacity_limited' });
        continue;
      }
      rules.push({
        tool: 'library_label_assign',
        exact: { label, subjectId, canonicalSubjectConfirmed: true, key: crypto.randomUUID(), confirmed: true },
      });
    } else {
      if (!current || !Value.Check(revision, current.revision)) {
        skipped.push({ subjectId, reason: current ? 'revision_exhausted' : 'not_assigned' });
        continue;
      }
      rules.push({
        tool: 'library_label_unassign',
        exact: {
          labelId: label.id,
          subjectId,
          assignmentId: current.id,
          revision: current.revision,
          key: crypto.randomUUID(),
          confirmed: true,
        },
      });
    }
  }
  await requireLabel(context, label);
  return { label, action, skipped, proposal: rules.length ? { rules } : null };
}

function verify(context: AgentContext, labelId: string, subjectId: string, assignment: Static<typeof identity>) {
  // Native assign follows catalogue merges. A minimal receipt cannot attest to the stored Subject ID.
  return readBack(
    { labelId, requestedSubjectId: subjectId, assignment },
    async () => (await assignments(context, subjectId)).find((row) => row.labelId === labelId) ?? null,
    (current) => current?.id === assignment.id && current.revision === assignment.revision,
  );
}

export function membershipTools(context: AgentContext): AgentTool[] {
  const endpoint = (labelId: string) => context.kernel().libraryLabels({ id: labelId });
  return [
    tool(
      'library_label_proposal',
      'Suggest assigning or detaching one live label for 1–16 chosen Subject IDs. Use its full library_labels row. Check skipped Subjects. Keep only wanted exact rules for separate trusted review. This reads private assignments without changing them.',
      proposal,
      (input) => suggest(context, input),
      { access: 'private', operations: [labelList, assignmentList] },
    ),
    tool(
      'library_label_assign',
      'Confirm one private label and Subject, including assignment to its current canonical Subject after a merge. Use the full library_labels row. The writer targets the label ID even if renamed during dispatch. Check verification before another change.',
      t.Object({ ...confirmed, label, subjectId: id, canonicalSubjectConfirmed: t.Literal(true) }, closed),
      async ({ label, subjectId, key }) => {
        const labelId = label.id;
        await requireLabel(context, label);
        const response = await endpoint(labelId).$assign.post({ subjectId }, command(key));
        const { assignment } = result(response);
        if (response.status !== 200 || !Value.Check(identity, assignment)) uncertain();
        return verify(context, labelId, subjectId, assignment);
      },
      { access: 'draft', operations: [labelList, 'library_label.assign', assignmentList] },
    ),
    tool(
      'library_label_unassign',
      'Confirm detaching this one assignment at its own ID and revision. Keep the label, reading status and other assignments. Save the receipt for a time-limited Undo.',
      addressed,
      async ({ labelId, key, confirmed: _, ...expected }) => {
        const response = await endpoint(labelId).$unassign.post(expected, command(key));
        if (result(response).deleted !== true || response.status !== 200) uncertain();
        const revision = deletionRevision(
          response.response.headers,
          'Library-Label-Assignment-Revision',
          expected.revision,
        );
        return { receipt: { labelId, ...expected, revision } };
      },
      { access: 'discard', operations: ['library_label.unassign'] },
    ),
    tool(
      'library_label_assignment_restore',
      'Confirm restoring one detached assignment using its original removal receipt or a moved item’s undo fields and a new key. This leaves the destination intact. Stop on expired, stale or full.',
      addressed,
      async ({ labelId, key, confirmed: _, ...expected }) => {
        const response = await endpoint(labelId).$restoreAssignment.post(expected, command(key));
        const { assignment } = result(response);
        if (
          response.status !== 200 ||
          !Value.Check(identity, assignment) ||
          assignment.id !== expected.assignmentId ||
          assignment.revision !== expected.revision + 1
        )
          uncertain();
        return verify(context, labelId, expected.subjectId, assignment);
      },
      { access: 'draft', operations: ['library_label.assignment_restore', assignmentList] },
    ),
  ];
}
