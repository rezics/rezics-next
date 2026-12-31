import { isShelfStatusFile, shelfStatusFileLimit, type ShelfStatusFile } from '@rezics/operations/agent-handoff';
import { Type as t } from 'typebox';
import { changed, readEntry } from './library-entry-record.ts';
import { invalid, vocabulary } from './library-requests.ts';
import { closed, id, tool, type AgentContext, type AgentTool } from './runtime.ts';

export function libraryStatusProposalTools(context: AgentContext): AgentTool[] {
  return [
    tool(
      'library_status_proposal',
      'Suggest one exact status for up to 16 existing entries on one Library page. Reads each entry and retains its identity and version. Return the private file unchanged for the owner to review in Web. Never put it in a link. No preview, confirmation or write is performed.',
      t.Object(
        {
          subjectIds: t.Array(id, { minItems: 1, maxItems: shelfStatusFileLimit, uniqueItems: true }),
          state: vocabulary,
        },
        closed,
      ),
      async ({ subjectIds, state }) => {
        const accountId = context.account();
        const targets: ShelfStatusFile['targets'] = [];
        for (const subjectId of subjectIds) {
          const { incarnationId, revision } = await readEntry(context, subjectId);
          if (!incarnationId) changed();
          targets.push({ subjectId, incarnationId, revision });
        }
        const file = { format: 'rezics.shelf-status/1', accountId, targets, state };
        if (!isShelfStatusFile(file)) invalid('Check the status ID and select distinct entries.');
        return {
          file,
          review:
            'Save the contents of "file" as private JSON. In Library, select the entries on this page and choose Review selection, then Suggest a status. Open the file, check the proposed entries and audience, preview and confirm separately.',
        };
      },
      { access: 'private', operations: ['library_entry.get'] },
    ),
  ];
}
