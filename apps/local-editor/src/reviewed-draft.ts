import type { ManuscriptChange } from './manuscript-changes.ts';

export type Choice = 'mine' | 'disk' | 'both';
export type Revision = { line: number; count: number; insert: string };
export type Decision = { from: number; to: number; choice: Choice };
export type ReviewedDraft = { text: string; revisions: Revision[]; decisions: Decision[] };

// Every range belongs to the same pair of snapshots. Never search for the
// chosen words in a partially merged draft (identical lines can be adjacent).
export function reviewedDraft(
  edits: string,
  external: string,
  changes: ManuscriptChange[],
  choices: Map<number, Choice>,
): ReviewedDraft {
  const revisions: Revision[] = [];
  const decisions: Decision[] = [];
  const pieces: string[] = [];
  let length = 0;
  const separator = edits.match(/\r\n?|\n/)?.[0] ?? '\n';
  let offset = 0;
  function append(value: string) {
    if (!value) return;
    // Keep two separate breaks when a new boundary joins a bare CR to LF.
    if (pieces.at(-1)?.endsWith('\r') && value.startsWith('\n')) value = '\r' + value;
    pieces.push(value);
    length += value.length;
  }
  for (const [index, { edits: left, external: right }] of changes.entries()) {
    const choice = choices.get(index);
    if (!choice) throw new Error('Review every change first');
    append(edits.slice(offset, left.from));
    const from = length;
    if (choice !== 'disk') append(edits.slice(left.from, left.to));
    if (choice !== 'mine') {
      const both = choice === 'both';
      const join = both && !/[\r\n]/.test(edits[left.to - 1]!) ? separator : '';
      const insert = join + external.slice(right.from, right.to);
      append(insert);
      revisions.push({ line: left.line + (both ? left.count : 0), count: both ? 0 : left.count, insert });
    }
    decisions.push({ from, to: length, choice });
    offset = left.to;
  }
  append(edits.slice(offset));
  return { text: pieces.join(''), revisions, decisions };
}
