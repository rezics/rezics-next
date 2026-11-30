import type { Node } from '@tiptap/pm/model';

export type BlockMarkdownDialect = 'commonmark' | 'scripts';

type ScriptMark = 'superscript' | 'subscript';

export function scriptDelimiter(mark: string): string {
  if (mark === 'superscript') return '^';
  if (mark === 'subscript') return '~';
  return '';
}

const sourceTokens = /\\[!-/:-@[-`{-~]|\^+|~+/gu;
// Use punctuation so CommonMark's emphasis rules see the same delimiter boundaries.
const markerPairs = ['‸⁁', '⁋⁎', '⸸⸙'];

type LiteralRange = { start: number; end: number };

function replaceScriptDelimiters(
  source: string,
  literals: Iterable<LiteralRange>,
  replacement: (marker: string) => string,
): string {
  const protectedChars = new Uint8Array(source.length);
  for (const { start, end } of literals) protectedChars.fill(1, start, end);
  return source.replace(sourceTokens, (token, offset: number) =>
    token.length === 1 && !protectedChars[offset] ? replacement(token) : token,
  );
}

export function maskScriptDelimiters(
  source: string,
  text: string,
  literals: Iterable<LiteralRange>,
): { source: string; markers: string } | null {
  if (!/[~^]/u.test(source)) return null;
  const markers = markerPairs.find((pair) => Array.from(pair).every((marker) => !text.includes(marker)));
  const masked = replaceScriptDelimiters(source, literals, (marker) => {
    if (!markers) throw new Error('No unused punctuation for identifying Markdown script delimiters');
    return markers[marker === '^' ? 0 : 1]!;
  });
  return markers && masked !== source ? { source: masked, markers } : null;
}

export function restoreScriptDelimiters(text: string, markers: string): string {
  return text.replaceAll(markers[0]!, '^').replaceAll(markers[1]!, '~');
}

/** Interpret only source delimiters that survived as text. Inline code is an explicit boundary. */
export function applyScriptMarks(nodes: Node[], markers: string): Node[] {
  const text = nodes
    .map((node) => (node.marks.some((mark) => mark.type.name === 'code') ? '\n'.repeat(node.nodeSize) : node.text))
    .join('');
  const spans = text.matchAll(new RegExp(`([${markers}])(?=\\S)[^${markers}\\n]+(?<=\\S)\\1`, 'gu'));
  let span = spans.next().value;
  let offset = 0;
  const output: Node[] = [];
  for (const node of nodes) {
    const schema = node.type.schema;
    const raw = node.text!;
    const from = offset;
    const end = from + raw.length;
    const append = (until: number, script?: ScriptMark) => {
      const value = restoreScriptDelimiters(raw.slice(offset - from, until - from), markers);
      if (value)
        output.push(schema.text(value, script ? schema.marks[script]!.create().addToSet(node.marks) : node.marks));
      offset = until;
    };
    while (span && span.index! < end) {
      const start = span.index!;
      const close = start + span[0].length - 1;
      if (offset <= start) {
        append(start);
        offset++;
      }
      append(Math.min(end, close), span[1] === markers[0] ? 'superscript' : 'subscript');
      if (end <= close) break;
      offset++;
      span = spans.next().value;
    }
    append(end);
  }
  return output;
}
