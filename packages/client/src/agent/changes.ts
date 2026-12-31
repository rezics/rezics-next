import { Value } from 'typebox/value';
import { AgentError, tool, type AgentContext } from './runtime.ts';
import { changesInput, checkpointFor, type ChangeScope, type ChangesInput } from './changes-checkpoint.ts';
import {
  collectionChanges,
  libraryChanges,
  progressChanges,
  subjectChanges,
  type ProgressHead,
  type SubjectHead,
} from './changes-history.ts';
import { knowledgeChanges, manuscriptChanges, memoChanges } from './changes-documents.ts';
import { completionChanges } from './changes-completions.ts';
import { publicationChanges, publicationScope, type PublicationHead } from './changes-publication.ts';
import { relatedBookChanges } from './subject-related-changes.ts';

export type { ChangeScope };

const reads = {
  collection: ['collection.structure_history_list'],
  library: ['library_entry_state_history.list'],
  progress: ['progress_session.read', 'progress_session.changes'],
  completions: ['library_completion.list'],
  subject: ['subject.list_revisions'],
  related_books: ['subject.get', 'subject.links', 'subject.relations'],
  publication: ['hosted_catalogue.get', 'hosted_catalogue.resolve_metadata'],
  manuscript: ['manuscript.list_revisions'],
  knowledge: ['knowledge_document.history', 'knowledge_document.compare'],
  memo_reference: ['knowledge_memo.search'],
} as const satisfies Record<ChangeScope['kind'], readonly string[]>;

export function changeReads(scope: ChangeScope): readonly string[] {
  if (scope.kind === 'publication' && !scope.chapter) return [reads.publication[0]];
  return reads[scope.kind];
}

function observe(context: AgentContext, scope: ChangeScope, saved: unknown) {
  const client = context.kernel();
  switch (scope.kind) {
    case 'collection':
      return collectionChanges(client, scope.collectionId, saved);
    case 'library':
      return libraryChanges(client, scope.subjectId, saved);
    case 'progress':
      return progressChanges(client, scope.sessionId, saved);
    case 'completions':
      return completionChanges(client, saved);
    case 'subject':
      return subjectChanges(client, scope.subjectId, saved);
    case 'related_books':
      return relatedBookChanges(client, scope, saved);
    case 'publication':
      return publicationChanges(client, scope, saved);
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
  unavailable?: number;
  replay?: string;
  progressHead?: ProgressHead;
  subjectHead?: SubjectHead;
  publicationHead?: PublicationHead;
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
  const scope = input.scope.kind === 'publication' ? publicationScope(input.scope) : { ...input.scope };
  if (!changeReads(scope).every(context.allows))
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
    ...('unavailable' in page && { unavailable: page.unavailable }),
    ...('replay' in page && page.replay && { replay: await checkpoint.encode(page.replay) }),
    ...('progressHead' in page && { progressHead: page.progressHead }),
    ...('subjectHead' in page && { subjectHead: page.subjectHead }),
    ...('publicationHead' in page && { publicationHead: page.publicationHead }),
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
      'Check a Library entry, session, account-wide completions, list, Subject, related Books, published Book, Studio draft or Knowledge source. ' +
        'Completions show retained statuses and finished sessions. Recheck with replay and flag unavailable rows. ' +
        'Use subjectHead.afterRevision for the earlier Subject boundary. Related links cannot establish release dates. ' +
        'A published Book head change alone cannot establish a new chapter. ' +
        'Omit checkpoint for a baseline. Process each page, even empty ones, then reuse its checkpoint and scope until end. ' +
        'Review changed heads or gaps before accepting. Heads can miss edits.',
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
