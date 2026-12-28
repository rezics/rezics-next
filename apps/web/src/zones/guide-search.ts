import { graphemes, graphemePrefix, readingBoundary } from '../threads/prose-prefix';
import { pageText } from '../features/pages/shared';
import type { ZonePublic } from './appearance';
import type { ReceivedZonePage } from './receive';
import { validZoneFocus, zoneRouteHref } from './visit';
import { continueZonePageRequest } from './zone-read';
import { zoneHeadline, zonePathLabel } from './zone-title';

type Text = { text: string; lang?: string | undefined };
export type Passage = {
  route: string;
  href: string;
  page: Text;
  inferredTitle: boolean;
  heading?: Text;
  paragraphs: Text[];
};

export function guidePage(page: ReceivedZonePage) {
  return (
    !Object.keys(page.reads).length &&
    page.document.content.every(
      ({ type, props }) =>
        type === 'Heading' ||
        type === 'Text' ||
        (type === 'Section' && Array.isArray(props.children) && !props.children.length),
    )
  );
}

// Keep only the displayed translation. Only nodes in the reader's section index can start a deep link.
function passages(page: ReceivedZonePage, locale: string, route: string) {
  const title = zoneHeadline(page.document, locale);
  const common = { route, inferredTitle: !title, page: title ?? { text: zonePathLabel(route, locale) } };
  let current: Passage = { ...common, href: zoneRouteHref(locale, page.zone.id, route), paragraphs: [] };
  const entries = [current];
  for (const [index, { type, props }] of page.document.content.entries()) {
    if (!index && title) continue;
    const text = pageText(type === 'Section' ? props.title : props.text, locale);
    if (!text.text.trim()) continue;
    if ((type === 'Section' || (type === 'Heading' && props.level === 2)) && validZoneFocus(props.id)) {
      current = {
        ...common,
        heading: text,
        href: zoneRouteHref(locale, page.zone.id, route, undefined, undefined, props.id),
        paragraphs: [],
      };
      entries.push(current);
    } else current.paragraphs.push(text);
  }
  return entries;
}

export type GuideScan = {
  state: 'reading' | 'stopped' | 'changed' | 'done';
  checked: number;
  skipped: string[];
  entries: Passage[];
};

export async function readGuide(
  zone: ZonePublic,
  locale: string,
  signal: AbortSignal,
  publish: (scan: GuideScan) => void,
) {
  const entries: Passage[] = [];
  const skipped: string[] = [];
  let checked = 0;
  for (const { route } of zone.navigation) {
    if (signal.aborted) return;
    publish({ state: 'reading', checked, skipped: [], entries: [] });
    const result = await continueZonePageRequest({
      data: { id: zone.id, target: { route }, locale, credentialMode: 'anonymous' },
      signal,
    }).catch(() => undefined);
    if (signal.aborted) return;
    checked++;
    if (result?.kind !== 'page') {
      skipped.push(route);
      continue;
    }
    const page = result.page;
    const head = page.zone;
    if (
      head.id !== zone.id ||
      head.revision !== zone.revision ||
      head.visibility !== zone.visibility ||
      page.template.key !== route ||
      page.alias !== undefined ||
      head.navigation.length !== zone.navigation.length ||
      head.navigation.some((item, index) => item.route !== zone.navigation[index]?.route)
    ) {
      publish({ state: 'changed', checked, skipped: [], entries: [] });
      return;
    }
    if (guidePage(page)) entries.push(...passages(page, locale, route));
    else skipped.push(route);
  }
  publish({ state: 'done', checked, skipped, entries });
}

type Location = 'path' | 'page' | 'heading' | number;
type Block = Text & { location: Location; folded: string; first: number };
export type GuideMatch = { entry: Passage; blocks: Block[]; count: number; needle: string };

function compact(text: string) {
  return text.normalize().replace(/\s+/gu, ' ').trim();
}

// Keep one seek point per matching block, even for a one-letter query in a dense paragraph.
export function guideMatches(entries: Passage[], query: string, locale: string) {
  const needle = compact(query).toLocaleLowerCase(locale);
  const matches: GuideMatch[] = [];
  for (const entry of entries) {
    const result: GuideMatch = { entry, needle, count: 0, blocks: [] };
    if (needle) {
      function include(part: Text, location: Location) {
        const text = compact(part.text);
        const folded = text.toLocaleLowerCase(locale);
        let offset = folded.indexOf(needle);
        if (offset < 0) return;
        result.blocks.push({ text, lang: part.lang, folded, location, first: result.count });
        while (offset >= 0) {
          result.count++;
          offset = folded.indexOf(needle, offset + needle.length);
        }
      }
      if (entry.heading) include(entry.heading, 'heading');
      else {
        include({ text: '/' + entry.route }, 'path');
        // A generated page label can be a second rendering of the same path.
        if (!entry.inferredTitle || !result.count) include(entry.page, 'page');
      }
      entry.paragraphs.forEach((part, i) => include(part, i + 1));
      if (!result.count) continue;
    }
    matches.push(result);
  }
  return matches;
}

function range(block: Block, needle: string, position: number, locale: string) {
  const { text, folded, first } = block;
  let start = folded.indexOf(needle);
  for (let n = first; n < position; n++) start = folded.indexOf(needle, start + needle.length);
  const end = start + needle.length;
  const segments = graphemes.segment(text);
  if (text.length === folded.length) {
    const last = segments.containing(end - 1)!;
    return [segments.containing(start)!.index, last.index + last.segment.length] as const;
  }
  // Lowercasing can expand a character (İ). Recover both edges in displayed graphemes.
  let offset = 0;
  let left = 0;
  for (const { index, segment } of segments) {
    if (offset <= start) left = index;
    offset += segment.toLocaleLowerCase(locale).length;
    if (offset >= end) return [left, index + segment.length] as const;
  }
  return [left, text.length] as const;
}

function markedLabel(block: Block, needle: string, position: number, locale: string) {
  const [start, end] = range(block, needle, position, locale);
  const { text } = block;
  return { before: text.slice(0, start), hit: text.slice(start, end), after: text.slice(end) };
}

export function guideExcerpt(result: GuideMatch, position: number, locale: string) {
  const block = result.blocks.findLast((item) => item.first <= position);
  if (!block || typeof block.location === 'string') {
    const sample = result.entry.paragraphs[0];
    const text = compact(sample?.text ?? '');
    const preview = graphemePrefix(text, readingBoundary(text, 172));
    return {
      block,
      lang: sample?.lang,
      lead: preview + (text.length > preview.length ? '…' : ''),
      ...(block ? markedLabel(block, result.needle, position, locale) : undefined),
    };
  }
  const { text, lang } = block;
  const [start, end] = range(block, result.needle, position, locale);
  let left = Math.max(0, start - 62);
  if (left) {
    const space = text.slice(left, Math.min(left + 12, start)).indexOf(' ');
    if (space >= 0) left += space + 1;
    const cluster = graphemes.segment(text).containing(left)!;
    if (cluster.index < left) left = cluster.index + cluster.segment.length;
  }
  const tail = text.slice(end);
  const right = graphemePrefix(tail, readingBoundary(tail, 98));
  return {
    block,
    lang,
    lead: undefined,
    before: (left ? '…' : '') + text.slice(left, start),
    hit: text.slice(start, end),
    after: right + (right.length < tail.length ? '…' : ''),
  };
}
