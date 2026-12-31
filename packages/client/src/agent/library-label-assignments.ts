import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { entrySubject, incarnationId, view } from './library-entry-record.ts';
import { assignmentList, headRevision } from './library-label-record.ts';
import { checkPage, invalid, page, revision, unexpected } from './library-requests.ts';
import { closed, id, result, tool, type AgentContext } from './runtime.ts';

export function labelAssignmentTool(context: AgentContext) {
  return tool(
    'library_label_assignments',
    'Page private assignments by one Subject or label. FULL by Subject adds label names. BASIC by label returns exact Subject IDs even without a status. FULL by label needs additional entry and progress access. Continue with next and the same selection.',
    t.Object({ subjectId: t.Optional(id), labelId: t.Optional(id), view, ...page }, closed),
    async ({ subjectId, labelId, view = 'BASIC', limit = 6, ...rest }) => {
      if (!!subjectId === !!labelId) invalid('Choose exactly one Subject ID or label ID.');
      if (
        labelId &&
        view === 'FULL' &&
        (!context.canUseAction(assignmentList, 'library_entry:list') ||
          !context.canUseAction(assignmentList, 'progress_session:list'))
      )
        invalid('This connection can page BASIC Subject IDs by label and FULL label names by Subject.');
      const query = { ...rest, limit, view, ...(subjectId && { subjectId }), ...(labelId && { labelId }) };
      const response = result(await context.kernel().libraryLabelAssignments.get({ query }));
      const { assignments, next } = response;
      checkPage(assignments, next, query);
      const parent = view === 'FULL' && labelId && 'label' in response ? response.label : undefined;
      if (
        view === 'FULL' &&
        labelId &&
        (parent?.id !== labelId || !Value.Check(headRevision, parent.revision) || typeof parent.name !== 'string')
      )
        unexpected();
      return {
        ...(parent && { label: { id: parent.id, name: parent.name, revision: parent.revision } }),
        assignments: assignments.map((row) => {
          if (
            !Value.Check(id, row.id) ||
            !Value.Check(id, row.labelId) ||
            !Value.Check(id, row.subjectId) ||
            !Value.Check(headRevision, row.revision) ||
            (subjectId && row.subjectId !== subjectId) ||
            (labelId && row.labelId !== labelId)
          )
            unexpected();
          const record = { id: row.id, labelId: row.labelId, subjectId: row.subjectId, revision: row.revision };
          if (view === 'BASIC') return record;
          if (subjectId) {
            if (!('label' in row) || typeof row.label?.name !== 'string') unexpected();
            return { ...record, label: { name: row.label.name } };
          }
          // A status tile has no audience. Keep assignment and status revisions separate.
          if (!('libraryEntry' in row)) unexpected();
          const entry = row.libraryEntry;
          if (
            entry !== null &&
            (entry?.subjectId !== row.subjectId ||
              !Value.Check(revision, entry.revision) ||
              !Value.Check(incarnationId, entry.incarnationId) ||
              typeof entry.state !== 'string')
          )
            unexpected();
          return {
            ...record,
            subject: entrySubject(row.subjectId, row.subject),
            libraryEntry: entry && {
              subjectId: entry.subjectId,
              incarnationId: entry.incarnationId,
              revision: entry.revision,
              state: entry.state,
            },
          };
        }),
        next,
      };
    },
    { access: 'private', operations: [assignmentList] },
  );
}
