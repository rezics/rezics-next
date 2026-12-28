import { indexSections, type Section } from '@rezics/document/markdown-outline';
import { opening, sectionContext, sectionIndex, sectionTitle } from './proof-selection.ts';

export type Direction = 'up' | 'down';
export type Destination = { line: number; side: 'before' | 'after' };
export type MoveRequest = { line: number; direction?: Direction; destination?: Destination };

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
// Rotate two contiguous runs. One is the selected subtree, the other
// includes all siblings between it and the chosen gap, in source order.
function swap(source: string, sections: Section[], first: Section, second: Section, last: Section) {
  const bom = Number(source.startsWith('\uFEFF'));
  const from = Math.max(bom, first.from);
  const middle = second.from;
  const to = last.to;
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
  const right = sectionIndex(sections, second.line);
  const end = sectionIndex(sections, last.line) + last.descendants + 1;
  const valid =
    result.length === sections.length &&
    sections.every((old, i) => {
      let position = i;
      let expected = Math.max(bom, old.from);
      if (i >= left && i < right) {
        position += end - right;
        expected += to - cut;
      } else if (i >= right && i < end) {
        position -= right - left;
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
    count: last.lastLine - first.line + 1,
    insert: source.slice(first.from, from) + insert,
    middle: second.line,
    // CodeMirror counts CRLF as one position.
    offset: source.slice(cut, to).replaceAll('\r\n', '\n').length,
  };
}

function sibling(item: Section, other: Section) {
  return item !== other && item.level === other.level && item.parent === other.parent;
}

export type DestinationQuery = { query: string; start: number; size: number };

// Keep the full index and filtered sequence in the worker. Page changes only
// describe the requested rows. A new search still covers every eligible heading.
export function destinationSearch(source: string, line: number) {
  const sections = indexSections(source);
  const item = sections[sectionIndex(sections, line)];
  const peers = item?.line === line ? sections.filter((other) => sibling(item, other)) : [];
  let previous = '';
  let matches = peers;
  return ({ query, start, size }: DestinationQuery) => {
    const needle = query.trim().toLowerCase();
    if (needle !== previous) {
      previous = needle;
      matches = needle
        ? peers.filter(
            (peer) => peer.title.toLowerCase().includes(needle) || opening(source, peer).toLowerCase().includes(needle),
          )
        : peers;
    }
    const rows = matches.slice(start, start + size).map((peer) => describe(source, peer));
    return { query, start, total: matches.length, rows };
  };
}

export type DestinationPage = ReturnType<ReturnType<typeof destinationSearch>>;

export function planMove(source: string, { line, direction, destination }: MoveRequest) {
  if (new TextEncoder().encode(source).length > 16 * 1024 * 1024)
    return 'Shorten the draft to 16 MB before moving sections.';
  const sections = indexSections(source);
  const item = sections[sectionIndex(sections, line)];
  if (!item || item.line !== line) return 'Choose a heading outside a list or quote.';
  const up = previous(sections, item);
  const down = next(sections, item);
  const going = destination ? (destination.line < line ? 'up' : 'down') : (direction ?? (up ? 'up' : 'down'));
  const anchor = destination ? sections[sectionIndex(sections, destination.line)] : going === 'up' ? up : down;
  if (destination && (!anchor || anchor.line !== destination.line || !sibling(item, anchor)))
    return 'Choose a different heading at the same level under the same parent.';
  const side = destination?.side ?? (going === 'up' ? 'before' : 'after');
  const before = anchor && (side === 'after' ? anchor : previous(sections, anchor));
  const after = anchor && (side === 'before' ? anchor : next(sections, anchor));
  const unchanged = before === item || after === item;
  const propose = () => {
    if (!anchor)
      return !up && !down
        ? 'There are no other headings at this level under the same parent.'
        : 'This section can only move ' + (up ? 'up.' : 'down.');
    if (unchanged) return 'This section is already in that position.';
    if (going === 'up' && after) return swap(source, sections, after, item, item);
    if (going === 'down' && down && before) return swap(source, sections, item, down, before);
    return 'Choose a heading at the same level under the same parent.';
  };
  return {
    up: !!up,
    down: !!down,
    direction: going,
    parent: sectionContext(item),
    level: item.level,
    item: describe(source, item),
    before: before && before !== item ? describe(source, before) : undefined,
    after: after && after !== item ? describe(source, after) : undefined,
    proposal: propose(),
  };
}

export type MoveReview = ReturnType<typeof planMove>;
