import {
  documentVersion,
  normalizeDocument,
  withDocumentIds,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { readWithin } from '../kernel/read-deadline';
import type { MemoSummary } from './memo';
import type { MemoOperations } from './memo-workspace';
import type { TaskInstruction, taskPage } from './memo-unchecked';

export type TaskPage = Exclude<ReturnType<typeof taskPage>, string>;
export type Check = { row: MemoSummary; page: TaskPage; task: TaskInstruction };

export function readTaskSource(operations: MemoOperations, memoId: string, signal?: AbortSignal) {
  return readWithin(
    (signal) => operations.read({ kind: 'read', memoId, resolveLinks: false }, signal),
    signal,
    20_000,
  ).catch(() => ({ state: 'unavailable' as const }));
}

// Text is literal, including Markdown punctuation. A pasted list is one independently editable memo.
export function newChecklist(lines: string[]) {
  const content = lines.map((text) => ({
    type: 'taskItem',
    attrs: { checked: false },
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  }));
  return normalizeDocument({
    version: documentVersion,
    profile: 'text',
    doc: withDocumentIds({ type: 'doc', content: [{ type: 'taskList', content }] }),
  });
}

// Preserve the original JSON, including marks, links, nested children, block IDs and absent attributes.
export function changeCheck(body: DocumentSnapshot, task: TaskInstruction) {
  if (!task.id) return;
  let found = false;
  function visit(node: DocumentNode): DocumentNode {
    if (node.type === 'taskItem' && node.attrs?.id === task.id) {
      if ((node.attrs.checked === true) !== task.checked) return node;
      found = true;
      return { ...node, attrs: { ...node.attrs, checked: !task.checked } };
    }
    if (!node.content) return node;
    const content = node.content.map(visit);
    return content.some((child, i) => child !== node.content![i]) ? { ...node, content } : node;
  }
  const doc = visit(body.doc);
  if (found) return { ...body, doc };
}
