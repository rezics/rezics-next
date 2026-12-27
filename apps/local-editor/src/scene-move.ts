import { indexSections, type Section } from './outline-index.ts';
import { opening, sectionContext, sectionIndex, sectionTitle } from './proof-selection.ts';

export type Direction = 'up' | 'down';
export type MoveRequest = { line: number; direction?: Direction };

function describe(source: string, item: Section) {
  return {
    title: sectionTitle(item) || 'Untitled heading',
    line: item.line,
    last: item.lastLine,
    children: item.descendants,
    opening: opening(source, item),
  };
}

function previous(sections: Section[], item: Section) {
  let before: Section | undefined = sections[sectionIndex(sections, item.line) - 1];
  while (before && before.level > item.level) before = before.parent;
  return before?.level === item.level && before.parent === item.parent ? before : undefined;
}

function next(sections: Section[], item: Section) {
  const after = sections[sectionIndex(sections, item.line) + item.descendants + 1];
  return after?.level === item.level && after.parent === item.parent ? after : undefined;
}

// Keep the BOM at the file start. If the last scene has no final newline,
// leave the preceding run of breaks between the scenes, in its original order.
function swap(source: string, sections: Section[], first: Section, second: Section) {
  const bom = Number(source.startsWith('\uFEFF'));
  const from = Math.max(bom, first.from);
  const middle = second.from;
  const to = second.to;
  let cut = middle;
  if (!/[\r\n]/.test(source[to - 1]!)) {
    while (cut > from && /[\r\n]/.test(source[cut - 1]!)) cut--;
  }
  const insert = source.slice(middle, to) + source.slice(cut, middle) + source.slice(from, cut);
  const text = source.slice(0, from) + insert + source.slice(to);
  if (text === source) return 'These sections have identical text.';

  // A setext heading can absorb a preceding paragraph. An unfinished fence
  // or HTML block can swallow its new neighbour. Check every heading, even
  // outside the pair, against the expected permutation of source offsets.
  const result = indexSections(text);
  const left = sectionIndex(sections, first.line);
  const right = left + first.descendants + 1;
  const end = right + second.descendants + 1;
  const valid =
    result.length === sections.length &&
    sections.every((old, i) => {
      let position = i;
      let expected = Math.max(bom, old.from);
      if (i >= left && i < right) {
        position += second.descendants + 1;
        expected += to - cut;
      } else if (i >= right && i < end) {
        position -= first.descendants + 1;
        expected -= middle - from;
      }
      const heading = result[position]!;
      return (
        Math.max(bom, heading.from) === expected &&
        old.title === heading.title &&
        old.level === heading.level &&
        old.descendants === heading.descendants
      );
    });
  if (!valid) return 'This order would change the headings. Check blank lines, code fences and HTML in Source.';
  return {
    line: first.line,
    start: first.from,
    end: to,
    count: second.lastLine - first.line + 1,
    insert: source.slice(first.from, from) + insert,
    middle: second.line,
    // CodeMirror counts CRLF as one position.
    offset: source.slice(cut, to).replaceAll('\r\n', '\n').length,
  };
}

export function planMove(source: string, { line, direction }: MoveRequest) {
  if (new TextEncoder().encode(source).length > 16 * 1024 * 1024)
    return 'Shorten the draft to 16 MB before moving sections.';
  const sections = indexSections(source);
  const item = sections[sectionIndex(sections, line)];
  if (!item || item.line !== line) return 'Choose a heading outside a list or quote.';
  const up = previous(sections, item);
  const down = next(sections, item);
  const going = direction ?? (up ? 'up' : 'down');
  const before = going === 'up' ? up && previous(sections, up) : down;
  const after = going === 'up' ? up : down && next(sections, down);
  const other = going === 'up' ? up : down;
  const proposal = other
    ? going === 'up'
      ? swap(source, sections, other, item)
      : swap(source, sections, item, other)
    : !up && !down
      ? 'Only adjacent sections of the same level under one parent can switch places.'
      : 'This section can only move ' + (up ? 'up.' : 'down.');
  return {
    up: !!up,
    down: !!down,
    direction: going,
    parent: sectionContext(item),
    level: item.level,
    item: describe(source, item),
    before: other && before && describe(source, before),
    after: other && after && describe(source, after),
    proposal,
  };
}

export type MoveReview = ReturnType<typeof planMove>;
