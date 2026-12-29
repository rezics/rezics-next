import type { VideoReference } from '@rezics/document/snapshot';
import * as v from 'valibot';
import { passageKey, validPin, videoSource } from './passage';
import { chaptersSchema, orderOf, type Chapter } from './chapters';
import { citationId, validOrigin } from './address';
import { authorsSchema, type Author } from './authors';
import {
  fitsSource,
  formatCsl,
  line,
  needsAuthors,
  renderBibliography,
  validLocation,
  type CitationLabels,
} from './render';
import type { Source } from './source';

export type { CitationLabels } from './render';
export type { Source } from './source';
export type { Author } from './authors';

export const maxCitations = 12;
const maxProjectBytes = 32768;
const id = v.pipe(v.string(), v.regex(citationId), v.toLowerCase());
const entry = v.strictObject({
  id,
  revision: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
  review: v.exactOptional(v.boolean()),
  video: v.exactOptional(v.custom<VideoReference>(validPin)),
  location: v.pipe(
    v.string(),
    v.check((value) => validLocation(value) && value === line(value)),
  ),
});
const schema = v.strictObject({
  format: v.literal('rezics-cite'),
  version: v.literal(1),
  numbered: v.boolean(),
  chapters: chaptersSchema,
  authors: v.exactOptional(v.pipe(v.array(v.strictObject({ id, names: authorsSchema })), v.maxLength(maxCitations))),
  citations: v.pipe(v.array(entry), v.minLength(1), v.maxLength(maxCitations)),
});
export type Coordinate = v.InferOutput<typeof entry>;
export type Row = Coordinate & { source?: Source; authors?: Author[] };
export type ReadSource = (id: string, signal: AbortSignal) => Promise<Source | null>;

export function projectFile(rows: readonly Row[], numbered: boolean, chapters?: Chapter[]) {
  if (rows.some(({ id, video }) => video !== undefined && (!validPin(video) || video.subjectId !== id)))
    throw new Error('Invalid video citation');
  const byId = new Map(rows.flatMap(({ id, authors }) => (authors ? [[id, authors] as const] : [])));
  return (
    JSON.stringify({
      format: 'rezics-cite',
      version: 1,
      numbered,
      ...(chapters && { chapters }),
      ...(byId.size && { authors: Array.from(byId, ([id, names]) => ({ id, names })) }),
      citations: rows.map(({ id, revision, location, video, review }) => ({
        id,
        revision,
        location,
        ...(video && { video }),
        ...(review ? { review: true } : {}),
      })),
    }) + '\n'
  );
}

function distinctLocations(rows: readonly Coordinate[]) {
  if (rows.some(({ id, video }) => video && video.subjectId !== id)) throw new Error('Mismatched video citation');
  const distinct = new Set(rows.map(passageKey));
  if (distinct.size !== rows.length) throw new Error('Duplicate citation');
}

export async function openProject(file: Uint8Array | { size: number; arrayBuffer(): Promise<ArrayBuffer> }) {
  if (!(file instanceof Uint8Array) && file.size > maxProjectBytes) throw new Error('Oversized citation file');
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > maxProjectBytes) throw new Error('Oversized citation file');
  const parsed = v.parse(schema, JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  distinctLocations(parsed.citations);
  orderOf(parsed.citations, parsed.chapters);
  const authors = new Map(parsed.authors?.map(({ id, names }) => [id, names]));
  if (
    authors.size !== (parsed.authors?.length ?? 0) ||
    [...authors.keys()].some((id) => !parsed.citations.some((row) => row.id === id))
  )
    throw new Error('Invalid author source');
  return {
    ...parsed,
    citations: parsed.citations.map((row) => {
      const names = authors.get(row.id);
      return names ? { ...row, authors: names } : row;
    }),
  };
}

export function refreshRow(row: Row, source: Source | null): Row {
  const { source: previous, ...coordinate } = row;
  if (!source || source.id !== row.id || (row.video && !videoSource(source.subjectType)))
    return { ...coordinate, review: true };
  const review =
    !!row.review ||
    source.revision !== row.revision ||
    (!!row.authors && !needsAuthors(source)) ||
    (!!previous && JSON.stringify(previous) !== JSON.stringify(source));
  return { ...coordinate, source, review };
}

function localPath(path: string) {
  return /^\/[^/\\]/.test(path) && !/[\t\r\n]/.test(path);
}

/** One pass per export or opened file. Different locations on a single record share a fresh read. */
export async function checkRows(rows: readonly Row[], read: ReadSource, signal: AbortSignal, chapters?: Chapter[]) {
  if (rows.length > maxCitations) throw new Error('Oversized bibliography');
  const used = new Set(orderOf(rows, chapters));
  const fresh = await readSources(
    rows.filter((_, index) => used.has(index)).map((row) => row.id),
    read,
    signal,
  );
  return rows.map((row) => (fresh.has(row.id) ? refreshRow(row, fresh.get(row.id) ?? null) : row));
}

export async function readSources(ids: readonly string[], read: ReadSource, signal: AbortSignal) {
  if (ids.length > maxCitations) throw new Error('Oversized bibliography');
  const pending = Array.from(new Set(ids));
  const fresh = new Map<string, Source | null>();
  async function next() {
    while (pending.length) {
      signal.throwIfAborted();
      const id = pending.shift()!;
      try {
        const source = await read(id, signal);
        const current =
          source &&
          source.id === id &&
          Number.isSafeInteger(source.revision) &&
          source.revision > 0 &&
          localPath(source.path) &&
          localPath(source.sourcesHref) &&
          fitsSource(source);
        fresh.set(id, current ? source : null);
      } catch {
        fresh.set(id, null);
      }
      signal.throwIfAborted();
    }
  }
  await Promise.all([next(), next()]);
  return fresh;
}

export type CiteSelection = { numbered: boolean; citations: readonly Row[]; chapters?: Chapter[] };
export type CiteHost = {
  origin: string;
  read: ReadSource;
  signal?: AbortSignal;
  labels?: CitationLabels;
};

const selectedRow = v.strictObject({
  ...entry.entries,
  authors: v.exactOptional(authorsSchema),
  // A previous disclosure is comparison input only. A fresh read supplies every exported field.
  source: v.exactOptional(v.custom<Source>((value) => !!value && typeof value === 'object' && fitsSource(value))),
});

const selectionSchema = v.strictObject({
  numbered: v.boolean(),
  chapters: chaptersSchema,
  citations: v.array(selectedRow),
});

function selectedBibliography(selection: CiteSelection) {
  const count = selection.citations.length;
  if (!count || count > maxCitations) throw new Error('Invalid selection');
  const { numbered, citations: rows, chapters } = v.parse(selectionSchema, selection);
  orderOf(rows, chapters);
  distinctLocations(rows);
  const authors = new Map<string, string | undefined>();
  for (const row of rows) {
    const names = JSON.stringify(row.authors);
    if (authors.has(row.id) && authors.get(row.id) !== names) throw new Error('Conflicting author lists');
    authors.set(row.id, names);
  }
  return { numbered, citations: structuredClone(rows), ...(chapters && { chapters }) };
}

const english: CitationLabels = {
  authors: 'Authors supplied by the reader',
  location: 'Location supplied by the reader',
  revision: (revision) => `Revision ${revision}`,
  sources: 'Sources',
};

/** The host grants just this selection and binds a current public reader. No file, tab or account lookup. */
export async function prepareCiteExport(input: Uint8Array | CiteSelection, host: CiteHost) {
  const { origin, read, signal = new AbortController().signal, labels = english } = host;
  if (signal.aborted) return { state: 'cancelled' } as const;
  if (!validOrigin(origin)) return { state: 'invalid-origin' } as const;
  let selected: CiteSelection;
  try {
    selected = input instanceof Uint8Array ? await openProject(input) : selectedBibliography(input);
  } catch {
    return { state: 'invalid-selection' } as const;
  }

  try {
    const { numbered, chapters } = selected;
    const order = orderOf(selected.citations, chapters);
    const citations = await checkRows(selected.citations, read, signal, chapters);
    signal.throwIfAborted();
    const result = {
      selection: { numbered, citations, ...(chapters && { chapters }) },
      project: projectFile(citations, numbered, chapters),
    };
    const issues = citations.flatMap((row, index) => {
      if (!row.review || !order.includes(index)) return [];
      const reason = !row.source
        ? 'missing'
        : row.authors && !needsAuthors(row.source)
          ? 'author-conflict'
          : selected.citations[index]!.review
            ? 'pending'
            : 'changed';
      return [{ position: index + 1, id: row.id, reason } as const];
    });
    if (issues.length) return { state: 'review', ...result, issues } as const;
    const bibliography = renderBibliography(
      order.map((index) => citations[index]!),
      labels,
      origin,
      numbered,
    );
    if (!bibliography) return { state: 'unavailable' } as const;
    return { state: 'ready', ...result, bibliography, csl: formatCsl(bibliography.sources, origin) } as const;
  } catch {
    return signal.aborted ? ({ state: 'cancelled' } as const) : ({ state: 'unavailable' } as const);
  }
}
