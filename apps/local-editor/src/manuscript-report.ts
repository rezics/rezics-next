import { countDocumentText } from '@rezics/document';
import { indexSections } from '@rezics/document/markdown-outline';
import { placement, prepareProof, sectionContext, sectionTitle } from './proof-selection.ts';
import { rawBoundary } from './text-window.ts';

const pageSize = 200;
const escapeLiteral = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Include overlaps, even when a preferred name contains the old one. Compute only this page's context.
export function inspectLiterals(source: string, queries: string[], page: number, links = false) {
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    queries.length > 400 ||
    queries.some((query) => !query.trim() || /[\r\n]/.test(query) || query.length > 1024)
  )
    throw new Error('Choose a positive page and up to 400 non-empty single-line terms');
  const results = [];
  let skip = (page - 1) * pageSize;
  const patterns = queries.map((query) => new RegExp(escapeLiteral(query), 'giu'));
  if (links) patterns.push(/(?:https?:\/\/|www\.|mailto:|@|\/(?=[\p{L}\p{N}_%-]))[^\s<>"']*/giu);
  for (const [index, pattern] of patterns.entries()) {
    let line = 1;
    let start = 0;
    const endings = /\r\n?|\n/g;
    let next = endings.exec(source);
    for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
      const from = match.index;
      const to = pattern.lastIndex;
      if (index < queries.length) pattern.lastIndex = from + (source.codePointAt(from)! > 65535 ? 2 : 1);
      if (skip) {
        skip--;
        continue;
      }
      if (results.length === pageSize) return { results, nextPage: page + 1 };
      while (next && next.index < from) {
        line++;
        start = endings.lastIndex;
        next = endings.exec(source);
      }
      const left = rawBoundary(source, Math.max(start, from - 48));
      const right = rawBoundary(source, Math.min(next?.index ?? source.length, from + 1100, to + 48));
      results.push({
        query: queries[index] ?? null,
        line,
        column: from - start + 1,
        from,
        to,
        context: source.slice(left, right),
        clipped: right < to,
      });
    }
  }
  return { results, nextPage: null };
}

function estimate(text: string) {
  text = text.replace(/^\uFEFF/u, '');
  let withSpaces = 0;
  for (const character of text) if (character !== '\r' && character !== '\n') withSpaces++;
  const { characters, runs, needsSegmentation } = countDocumentText(text);
  return { withSpaces, withoutSpaces: characters, wordRuns: runs, needsSegmentation };
}

export function estimateRanges(source: string, ranges: string[]) {
  const endings = /\r\n?|\n/g;
  if (!ranges.length || ranges.length > 512) throw new Error('Choose 1–512 ranges');
  const selected = ranges
    .map((range) => {
      const bounds = /^([1-9]\d*)-([1-9]\d*)$/.exec(range);
      if (!bounds) throw new Error('Expected inclusive line ranges such as 2-5');
      return { first: Number(bounds[1]), last: Number(bounds[2]) };
    })
    .sort((a, b) => a.first - b.first);
  let line = 1;
  let offset = 0;
  let ended = false;
  function advance(target: number) {
    while (line < target) {
      if (ended) throw new Error('Range outside document');
      if (!endings.exec(source)) {
        ended = true;
        // The last line may have no terminator. Only its exclusive end lies past EOF.
        if (line === target - 1) {
          line++;
          offset = source.length;
          break;
        }
        throw new Error('Range outside document');
      }
      offset = endings.lastIndex;
      line++;
    }
    return offset;
  }
  const parts = selected.map(({ first, last }) => {
    if (first < line || last < first) throw new Error('Overlapping or invalid line range');
    const start = advance(first);
    return source.slice(start, advance(last + 1));
  });
  return { document: estimate(source), ranges: selected, selected: estimate(parts.join('\n')) };
}

export function inspectProof(
  source: string,
  lines: number[],
  required: Map<number, string[]>,
  omit: string[],
  page = 1,
) {
  const wanted = new Set(lines);
  if (
    !lines.length ||
    lines.length > 512 ||
    wanted.size !== lines.length ||
    [...required.keys()].some((line) => !wanted.has(line))
  )
    throw new Error('Check selected headings and required phrases');
  const sections = indexSections(source).filter((item) => wanted.has(item.line));
  if (sections.length !== lines.length || sections.some((item, i) => i && placement([sections[i - 1]!], item).overlap))
    throw new Error('Choose distinct non-overlapping headings by source line');
  const { parts } = prepareProof(source, sections);
  const proof = parts.join('');
  const warnings = inspectLiterals(proof, omit, page);
  return {
    document: estimate(source),
    selected: estimate(proof),
    omit,
    warnings,
    chapters: sections.map((item, i) => ({
      line: item.line,
      lastLine: item.lastLine,
      title: sectionTitle(item),
      parent: sectionContext(item),
      required: required.get(item.line) ?? [],
      missing: (required.get(item.line) ?? []).filter((text) => !parts[i]!.includes(text)),
      markdown: parts[i],
    })),
  };
}
