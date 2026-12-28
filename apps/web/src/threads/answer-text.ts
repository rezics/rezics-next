import { documentTextOutsideSpoilers, type DocumentSnapshot } from '@rezics/document';
import type { AnswerChange } from './answer-change';

export function answerText(body: DocumentSnapshot, position: number) {
  const node = body.doc.content?.[position - 1];
  if (!node || node.type === 'footnoteDefinition' || node.attrs?.conceal) return '';
  // A single-line literal cannot match across an omitted span.
  return documentTextOutsideSpoilers({ ...body, doc: { type: 'doc', content: [node] } }).join('\n');
}

type Pair = AnswerChange['changes'][number];
export type Hit = { pair: Pair; side: 0 | 1; start: number; end: number };

export function searchablePairs(result: AnswerChange, body: DocumentSnapshot) {
  const pairs = new Map<number, Pair>();
  const added: Pair[] = [];
  for (const pair of result.changes) {
    if (pair.left) pairs.set(pair.left.position, pair);
    else added.push(pair);
  }
  for (const { left, right } of result.shared) {
    const block = answerText(body, left);
    if (block)
      pairs.set(left, { left: { position: left, block }, right: { position: right, block }, reordered: false });
  }
  const ordered: Pair[] = [];
  for (let i = 1; i <= (body.doc.content?.length ?? 0); i++) {
    const pair = pairs.get(i);
    if (pair) ordered.push(pair);
  }
  return ordered.concat(added);
}

export const queryLimit = 128;

// Count without retaining a result per character. Only explicit submissions scan both documents.
export function findAnswerText(pairs: Pair[], query: string, ordinal: number) {
  let count = 0;
  let hit: Hit | undefined;
  if (query.trim() && query.length <= queryLimit && !/[\r\n]/u.test(query)) {
    const literal = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
    for (const pair of pairs) {
      for (const side of [0, 1] as const) {
        const text = side === 0 ? pair.left?.block : pair.right?.block;
        if (!text) continue;
        for (let match = literal.exec(text); match; match = literal.exec(text)) {
          if (count++ === ordinal) hit = { pair, side, start: match.index, end: literal.lastIndex };
        }
      }
    }
  }
  return { count, hit, ordinal };
}
