import type { CaptureServices } from './services';
import { savedText, type Highlight } from './highlights';
import { clipPageSize, type ClipCursor, type ResearchSet, type SavedClip } from './saved';

export type Scope = 'all' | 'text' | 'notes';
export type Search = { phrase: string; scope: Scope; set?: ResearchSet };
type Field = { body?: true; label: string; text: string; highlight?: Highlight };
export type Hit = Field & { start: number; end: number };
export type Match = Pick<SavedClip, 'id' | 'revision' | 'mode' | 'title' | 'url' | 'captured'> & {
  count: number;
  label: string;
  before: string;
  words: string;
  after: string;
  position?: number;
};

export function sample({ text, start, end }: Pick<Hit, 'text' | 'start' | 'end'>) {
  return {
    before: (start > 48 ? '…' : '') + text.slice(Math.max(0, start - 48), start).replace(/^[\uDC00-\uDFFF]/, ''),
    words: text.slice(start, end),
    after: text.slice(end, end + 60).replace(/[\uD800-\uDBFF]$/, '') + (end + 60 < text.length ? '…' : ''),
  };
}

// The index from a Unicode regexp refers to the original string even when changing
// case would change its length. Only literal input is accepted.
function pattern(phrase: string) {
  const term = phrase.trim();
  if (!term || term.length > 4096) throw Error('Enter a phrase up to 4,096 characters long.');
  return new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
}

function fields(item: SavedClip, scope: Scope) {
  const values: Field[] = [];
  if (scope !== 'notes') values.push({ body: true, label: 'Saved text', text: savedText(item) });
  if (scope !== 'text') {
    if (item.note) values.push({ label: 'Clip annotation', text: item.note });
    for (const highlight of item.highlights ?? []) {
      if (highlight.note) values.push({ label: 'Highlight note', text: highlight.note, highlight });
    }
  }
  return values;
}

// Count every occurrence but retain only one excerpt per matching copy in the results.
export async function findCopies(
  port: Pick<CaptureServices, 'scanClips' | 'readSelection'>,
  search: Search,
  after: ClipCursor | undefined,
  signal: AbortSignal,
) {
  const regex = pattern(search.phrase);
  const matches: Match[] = [];
  const missing: number[] = [];
  function visit(item: SavedClip, position?: number) {
    let first: Hit | undefined;
    let count = 0;
    for (const field of fields(item, search.scope)) {
      for (const hit of field.text.matchAll(regex)) {
        first ??= { ...field, start: hit.index, end: hit.index + hit[0].length };
        count++;
      }
    }
    if (first) {
      const { id, title, captured, url, revision, mode } = item;
      matches.push({ id, title, captured, url, revision, mode, count, label: first.label, ...sample(first), position });
    }
    return matches.length > clipPageSize;
  }
  signal.throwIfAborted();
  if (search.set) {
    const clips = await port.readSelection(search.set);
    for (const [index, id] of search.set.ids.entries()) {
      signal.throwIfAborted();
      const clip = clips.get(id);
      if (clip) visit(clip, index + 1);
      else missing.push(index + 1);
    }
  } else await port.scanClips(after, false, signal, visit);
  signal.throwIfAborted();
  const last = matches[clipPageSize - 1];
  const next: ClipCursor | undefined =
    !search.set && last && matches.length > clipPageSize ? [last.captured, last.id] : undefined;
  return { matches: next ? matches.slice(0, clipPageSize) : matches, next, missing };
}

// Only the open snapshot needs offsets. Store number pairs instead of allocating
// a preview and a copy of the source for every word in a dense document.
export async function openMatch(port: Pick<CaptureServices, 'readSelection' | 'getClip'>, search: Search, row: Match) {
  const item = search.set ? (await port.readSelection(search.set, row.id)).get(row.id) : await port.getClip(row.id);
  if (
    !item ||
    item.id !== row.id ||
    item.mode !== row.mode ||
    item.captured !== row.captured ||
    item.url !== row.url ||
    item.title !== row.title ||
    item.revision !== row.revision
  )
    throw Error('This copy changed. Retry the search before opening it.');
  const copy = indexMatch(item, search, row);
  if (copy.row.count !== row.count) throw Error('This copy changed. Retry the search before opening it.');
  return copy;
}

// Body hits always come first. Edits to notes may change the total but cannot
// move the body occurrence that opened the editor.
export function indexMatch(item: SavedClip, search: Search, row: Match) {
  const regex = pattern(search.phrase);
  const groups = fields(item, search.scope).map((field) => {
    const offsets: number[] = [];
    for (const hit of field.text.matchAll(regex)) offsets.push(hit.index, hit.index + hit[0].length);
    return { field, offsets };
  });
  const count = groups.reduce((sum, g) => sum + g.offsets.length / 2, 0);
  function at(index: number): Hit {
    for (const { field, offsets } of groups) {
      if (index < offsets.length / 2) return { ...field, start: offsets[index * 2]!, end: offsets[index * 2 + 1]! };
      index -= offsets.length / 2;
    }
    throw Error('Choose a current occurrence.');
  }
  return { item, row: { ...row, revision: item.revision, count }, at };
}
