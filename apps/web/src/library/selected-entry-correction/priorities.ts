import type { AgentHandoff, AgentHandoffProposal } from '@rezics/operations/agent-handoff';
import type { ShelfLabelTarget } from '../shelf/shelf-label-selection';
import { invalidCell } from '../shelf/inventory/csv';
import { correctionInput, correctionIssues, initialDraft, type CorrectionDraft } from './contract';

type Context = Extract<AgentHandoff['context'], { kind: 'library' }>;
type Proposal = Extract<AgentHandoffProposal, { kind: 'library' }>;
export type PriorityDraft = CorrectionDraft & { number: number };
export const priorityLimit = 16;

function excerpt(value: string, limit: number) {
  const plain = value.replace(/[\p{Cc}\u2028-\u202e\u2066-\u2069]+/gu, ' ').trim();
  const characters = Array.from(plain);
  return characters.length > limit ? characters.slice(0, limit - 1).join('') + '…' : plain;
}

export function canShareTarget({ entry, inventory }: ShelfLabelTarget) {
  return !!(
    entry.incarnationId &&
    inventory &&
    inventory.subjectId === entry.subjectId &&
    !invalidCell(inventory.title) &&
    !invalidCell(inventory.edition) &&
    excerpt(inventory.title, 256)
  );
}

/** Numbers are local to this checked subset, independent of cursor, sort, display order or title collisions. */
export function priorityContext(targets: readonly ShelfLabelTarget[], drafts: readonly PriorityDraft[]): Context {
  return {
    kind: 'library',
    items: targets.map(({ entry, inventory }, index) => {
      const number = index + 1;
      const draft = drafts.find((row) => row.number === number);
      const edition = excerpt(inventory!.edition, 128);
      return {
        number,
        title: excerpt(inventory!.title, 256),
        revision: entry.revision,
        ...(edition && { edition }),
        ...(draft?.priority === 'set' && { draftPriority: Number(draft.priorityValue) }),
      };
    }),
  };
}

/** Another round revises proposed priorities. Omitted rows and selected note edits stay with the reader. */
export function stagePriorities(previous: readonly PriorityDraft[], proposal: Proposal): PriorityDraft[] {
  const drafts = new Map(previous.map((draft) => [draft.number, draft]));
  for (const { number, priority, note } of proposal.edits) {
    const before = drafts.get(number);
    drafts.set(number, {
      ...(before ?? initialDraft()),
      number,
      priority: before?.priority ?? 'set',
      priorityValue: String(priority),
      noteValue: before?.note === 'set' ? before.noteValue : (note ?? before?.noteValue ?? ''),
    });
  }
  return [...drafts.values()].sort((a, b) => a.number - b.number);
}

export function priorityChanges(targets: readonly ShelfLabelTarget[], drafts: readonly PriorityDraft[]) {
  const included = drafts.filter((draft) => draft.priority === 'set' || draft.note === 'set');
  if (
    !included.length ||
    targets.length > priorityLimit ||
    new Set(included.map((row) => row.number)).size !== included.length
  )
    return;
  const items = [];
  const selected = [];
  for (const draft of included) {
    const target = targets[draft.number - 1];
    const issues = correctionIssues(draft);
    if (!target || !target.entry.incarnationId || issues.note || issues.priority) return;
    const { subjectId, revision, incarnationId } = target.entry;
    selected.push(target);
    items.push(...correctionInput([{ subjectId, incarnationId, currentRevision: revision }], draft));
  }
  return { selected, items };
}
