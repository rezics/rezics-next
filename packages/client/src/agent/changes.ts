import { Value } from 'typebox/value';
import { AgentError, tool, type AgentContext } from './runtime.ts';
import { changesInput, checkpointFor, type ChangeScope, type ChangesInput } from './changes-checkpoint.ts';
import {
  collectionChanges,
  libraryChanges,
  progressChanges,
  subjectChanges,
  type ProgressHead,
} from './changes-history.ts';
import { knowledgeChanges, manuscriptChanges, memoChanges } from './changes-documents.ts';

export type { ChangeScope };
export { reads as changeReads };

const reads = {
  collection: ['collection.structure_history_list'],
  library: ['library_entry_state_history.list'],
  progress: ['progress_session.read', 'progress_session.changes'],
  subject: ['subject.list_revisions'],
  manuscript: ['manuscript.list_revisions'],
  knowledge: ['knowledge_document.history', 'knowledge_document.compare'],
  memo_reference: ['knowledge_memo.search'],
} as const satisfies Record<ChangeScope['kind'], readonly string[]>;

function observe(context: AgentContext, scope: ChangeScope, saved: unknown) {
  const client = context.kernel();
  switch (scope.kind) {
    case 'collection':
      return collectionChanges(client, scope.collectionId, saved);
    case 'library':
      return libraryChanges(client, scope.subjectId, saved);
    case 'progress':
      return progressChanges(client, scope.sessionId, saved);
    case 'subject':
      return subjectChanges(client, scope.subjectId, saved);
    case 'manuscript':
      return manuscriptChanges(client, scope.catalogueId, scope.documentId, saved);
    case 'knowledge':
      return knowledgeChanges(client, context.account(), scope.notebookId, scope.documentId, saved);
    case 'memo_reference':
      return memoChanges(client, context.account(), scope.sourceMemoId, scope.targetMemoId, saved);
  }
}

type Observation = Awaited<ReturnType<typeof observe>>;
export type ChangeCheck = {
  scope: ChangeScope;
  state: Observation['state'];
  coverage: Observation['coverage'];
  reason?: string;
  progressHead?: ProgressHead;
  items: Observation['items'][number][];
  checkpoint: string;
  end: boolean;
};

/** Shared by private workflows. A checkpoint supplies only a position within an independently selected scope. */
export async function readChanges(context: AgentContext, input: ChangesInput): Promise<ChangeCheck> {
  if (!Value.Check(changesInput, input))
    throw new AgentError('Choose one change scope and its own checkpoint.', {
      code: 'invalid_arguments',
      next: 'inspect_schema',
    });
  const scope = { ...input.scope };
  if (!reads[scope.kind].every((operation) => context.allows(operation)))
    throw new AgentError('The configured session cannot read this selection.', {
      code: 'tool_unavailable',
      next: 'check_access',
    });
  const checkpoint = checkpointFor(context, scope);
  const saved = await checkpoint.decode(input.checkpoint);
  const page = await observe(context, scope, saved);
  return {
    scope,
    state: page.state,
    coverage: page.coverage,
    ...('reason' in page && { reason: page.reason }),
    ...('progressHead' in page && { progressHead: page.progressHead }),
    items: [...page.items],
    checkpoint: await checkpoint.encode(page.position),
    end: page.end,
  };
}

/** Typed entry through the same enabled host and tool policies as CLI and MCP. */
export async function checkChanges(
  host: { call(name: string, input: unknown): Promise<unknown> },
  input: ChangesInput,
): Promise<ChangeCheck> {
  return (await host.call('changes_check', input)) as ChangeCheck;
}

export function changesTools(context: AgentContext) {
  return [
    tool(
      'changes_check',
      'Check one selected Library entry, session, curated list, Subject, Studio draft or Knowledge source. ' +
        'Omit checkpoint once for a baseline. After processing each page, reuse its checkpoint and scope until end. ' +
        'Review a changed head or gap before accepting the checkpoint. Head comparisons can miss intermediate edits.',
      changesInput,
      (input) => readChanges(context, input),
      {
        access: 'private',
        operations: Object.values(reads).flat(),
        anyOf: Object.values(reads).map(([first]) => first),
      },
    ),
  ];
}
